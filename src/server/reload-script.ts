// Browser-side soft reload runtime served at /__boardwright/reload.js.

export const RELOAD_SCRIPT = `
(function () {
  var debounce = null;
  var busy = false;

  function isUserScript(src) {
    if (!src) return false;
    if (src.indexOf('http://') === 0) return false;
    if (src.indexOf('https://') === 0) return false;
    if (src.indexOf('//') === 0) return false;
    if (src.indexOf('/__boardwright/') === 0) return false;
    return true;  // tokens.js, components/*.jsx, boards/*.jsx
  }

  async function softReload() {
    if (busy) return;
    busy = true;
    try {
      var oldRoot = document.getElementById('root');
      if (!oldRoot) { window.location.reload(); return; }

      // Replace #root with a fresh clone — drops any React fibers the old
      // createRoot() attached to the container. React will GC internally.
      var newRoot = oldRoot.cloneNode(false);
      oldRoot.parentNode.replaceChild(newRoot, oldRoot);

      // Collect scripts in declaration order so we re-run them in the same
      // order the initial page load did.
      var scripts = [];
      var all = document.getElementsByTagName('script');
      for (var i = 0; i < all.length; i++) {
        var src = all[i].getAttribute('src');
        if (isUserScript(src)) scripts.push(all[i]);
      }

      for (var j = 0; j < scripts.length; j++) {
        var s = scripts[j];
        var src2 = s.getAttribute('src');
        var isJsx = s.type === 'text/bw-jsx' || s.type === 'text/babel';
        var resp = await fetch(src2 + '?t=' + Date.now(), { cache: 'no-store' });
        if (!resp.ok) throw new Error('fetch ' + src2 + ' → ' + resp.status);
        var code = await resp.text();
        if (isJsx && window.__bw && window.__bw.transform) {
          try {
            code = window.__bw.transform(code, src2);
          } catch (transformErr) {
            console.warn('[boardwright] bw transform failed for ' + src2, transformErr);
            throw transformErr;
          }
        } else if (isJsx && window.Babel) {
          // Fallback when bw-runtime hasn't loaded (shouldn't happen, but
          // don't crash soft-reload on a race).
          try {
            code = window.Babel.transform(code, { presets: ['react'] }).code;
          } catch (transformErr) {
            console.warn('[boardwright] babel transform failed for ' + src2, transformErr);
            throw transformErr;
          }
        }
        // Execute via a fresh <script> element. Wrap in an IIFE so top-level
        // const/let declarations (e.g. \`const Box = ...\` in primitives.jsx)
        // don't collide with the global-scope ones created on first page load.
        // Window assignments (window.Box = Box) still propagate out — those
        // are how boards consume components across scripts.
        var scriptEl = document.createElement('script');
        scriptEl.textContent = '(function(){\\n' + code + '\\n})();';
        scriptEl.setAttribute('data-bw-src', src2);
        try {
          document.body.appendChild(scriptEl);
        } catch (evalErr) {
          console.warn('[boardwright] eval failed for ' + src2, evalErr);
          throw evalErr;
        } finally {
          if (scriptEl.parentNode) scriptEl.parentNode.removeChild(scriptEl);
        }
      }
      console.log('[boardwright] soft-reload ok (' + scripts.length + ' scripts)');

      // Fire a custom event so other in-page listeners (future extensions)
      // can observe soft reloads without polling.
      window.dispatchEvent(new CustomEvent('boardwright:softreload'));
    } catch (e) {
      console.warn('[boardwright] soft-reload failed, doing full reload:', e);
      window.location.reload();
    } finally {
      busy = false;
    }
  }

  function schedule() {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(softReload, 60);
  }

  function boardName() {
    try {
      var m = document.querySelector('meta[name="boardwright:board"]');
      return m ? m.getAttribute('content') || '' : '';
    } catch (_) { return ''; }
  }

  function postControlsUp() {
    try {
      window.parent.postMessage({
        __bw: 1,
        kind: 'controls',
        board: boardName(),
        declaration: window.BOARD_CONTROLS || null,
        values: window.BOARD_PARAMS || {},
      }, '*');
    } catch (_) {}
  }

  var isEmbedded = window.top !== window;
  if (isEmbedded) {
    // After the board mounts (or remounts), re-announce controls to the parent.
    window.addEventListener('boardwright:softreload', function () {
      setTimeout(postControlsUp, 10);
    });
    // Embedded in the overview — the parent holds the single EventSource
    // and forwards events via postMessage. Avoid opening our own SSE here
    // because HTTP/1.1 caps 6 concurrent connections per origin, and every
    // extra SSE (one per iframe) eats a slot until new requests queue.
    window.addEventListener('message', function (ev) {
      var d = ev && ev.data;
      if (!d || typeof d !== 'object' || d.__bw !== 1) return;
      if (d.kind === 'reload') schedule();
      else if (d.kind === 'full-reload') {
        console.log('[boardwright] full reload (forwarded from parent)');
        window.location.reload();
      } else if (d.kind === 'get-controls') {
        postControlsUp();
      } else if (d.kind === 'set-params') {
        // Merge new values into BOARD_PARAMS, mirror into URL for debugging,
        // then soft-reload so the board re-reads them on next eval.
        var cur = window.BOARD_PARAMS || {};
        var next = Object.assign({}, cur, d.values || {});
        window.BOARD_PARAMS = next;
        try {
          var u = new URL(location.href);
          for (var k in d.values) {
            var v = d.values[k];
            if (v === null || v === undefined || v === '') u.searchParams.delete(k);
            else u.searchParams.set(k, String(v));
          }
          history.replaceState(null, '', u.toString());
        } catch (_) {}
        schedule();
      }
    });
    // Initial announce once DOM + board script have a chance to run.
    setTimeout(postControlsUp, 200);
    return;
  }
  function myFrameKey() {
    try {
      var bm = document.querySelector('meta[name="boardwright:board"]');
      if (bm && bm.getAttribute('content')) return 'board:' + bm.getAttribute('content');
      var vm = document.querySelector('meta[name="boardwright:video"]');
      if (vm && vm.getAttribute('content')) return 'video:' + vm.getAttribute('content');
    } catch (_) {}
    return '';
  }
  try {
    var es = new EventSource('/__boardwright/events');
    es.addEventListener('reload', function (ev) {
      // Scoped reload: if the server tells us which board/video actually
      // changed and this page is viewing a different one, stay put. Falls
      // through to unconditional reload on missing/malformed scope.
      try {
        var data = ev && ev.data ? JSON.parse(ev.data) : null;
        if (data && data.scope === 'keys' && Array.isArray(data.keys)) {
          var mine = myFrameKey();
          if (mine && data.keys.indexOf(mine) === -1) return;
        }
      } catch (_) {}
      schedule();
    });
    es.addEventListener('full-reload', function () {
      console.log('[boardwright] full reload (config / canvas changed)');
      window.location.reload();
    });
    es.addEventListener('asset-refresh', function () {
      if (window.__bwAssets && typeof window.__bwAssets.refresh === 'function') {
        window.__bwAssets.refresh();
      }
    });
    es.onerror = function () { /* auto-reconnect by EventSource */ };
  } catch (e) { console.warn('[boardwright] live-reload unavailable', e); }
})();
`;

