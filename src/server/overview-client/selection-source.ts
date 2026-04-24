export const OVERVIEW_SELECTION_SOURCE_SCRIPT = String.raw`
    // After save, we try to re-pick the same element so selection survives
    // the soft-reload (Figma-like persistence).

    // Find the DOM element for a saved element-identity (loc, with optional
    // callerLoc disambiguation for helper/shared components). When multiple
    // DOM nodes share the loc stamp (a .map() or a helper called twice),
    // callerLoc picks the specific instance by walking fiber ancestors for
    // a function-component whose memoizedProps data-bw-loc matches.
    function tryRepickByLoc(board, loc, callerLoc) {
      if (!loc || !board) return false;
      var entry = frameMap[board];
      if (!entry) return false;
      var doc;
      try { doc = entry.iframe.contentDocument; } catch (_) { return false; }
      if (!doc || !doc.body) return false;
      var matches;
      try {
        matches = doc.querySelectorAll('[data-bw-loc="' + String(loc).replace(/"/g, '\\"') + '"]');
      } catch (_) { return false; }
      if (!matches || matches.length === 0) return false;
      var target = null;
      if (matches.length === 1 || !callerLoc) {
        target = matches[0];
      } else {
        for (var i = 0; i < matches.length && !target; i++) {
          var el = matches[i];
          var fiberKey = null;
          try {
            var ks = Object.keys(el);
            for (var j = 0; j < ks.length; j++) {
              var kk = ks[j];
              if (kk.indexOf('__reactFiber$') === 0 || kk.indexOf('__reactInternalInstance$') === 0) { fiberKey = kk; break; }
            }
          } catch (_) {}
          if (!fiberKey) continue;
          var fiber = el[fiberKey];
          var steps = 0;
          while (fiber && steps < 64) {
            steps++;
            var props = fiber.memoizedProps || fiber.pendingProps;
            var stamp = props && typeof props === 'object' ? props['data-bw-loc'] : null;
            if (stamp === callerLoc) { target = el; break; }
            fiber = fiber.return;
          }
        }
        if (!target) target = matches[0];
      }
      var win = entry.iframe.contentWindow;
      var info = null;
      try { if (win && win.__bwTweak && typeof win.__bwTweak.extract === 'function') info = win.__bwTweak.extract(target); } catch (_) {}
      if (!info) {
        var meta = doc.querySelector('meta[name="boardwright:board"]');
        var bW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
        var bH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
        info = {
          board: board,
          boardSize: { w: bW, h: bH },
          tag: target.tagName.toLowerCase(),
          id: target.id || null,
          classes: [],
          text: '',
          rect: { x: 0, y: 0, w: 0, h: 0 },
          styles: {},
          html: '',
          loc: loc,
          callerLoc: callerLoc || null,
        };
      }
      onElementPicked({ element: target, info: info });
      return true;
    }

    function tryRepickByText(board, text) {
      if (!text || !board) return false;
      var entry = frameMap[board];
      if (!entry) return false;
      var doc;
      try { doc = entry.iframe.contentDocument; } catch (_) { return false; }
      if (!doc || !doc.body) return false;
      var needle = text.trim().replace(/\s+/g, ' ');
      // Depth-first scan for an element whose own direct text matches.
      function directText(node) {
        var s = '';
        for (var i = 0; i < node.childNodes.length; i++) {
          var n = node.childNodes[i];
          if (n.nodeType === 3) s += n.textContent;
        }
        return s.replace(/\s+/g, ' ').trim();
      }
      var stack = [doc.body];
      while (stack.length) {
        var node = stack.shift();
        if (node.nodeType === 1 && directText(node) === needle) {
          // Simulate the select-mode pick result shape expected by
          // onElementPicked. Reuse chat-ui's extractElementInfo is not
          // exported — rebuild the minimal info shape locally.
          var meta = doc.querySelector('meta[name="boardwright:board"]');
          var bW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
          var bH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
          onElementPicked({
            element: node,
            info: {
              board: board,
              boardSize: { w: bW, h: bH },
              tag: node.tagName.toLowerCase(),
              id: node.id || null,
              classes: [],
              text: needle,
              rect: { x: 0, y: 0, w: 0, h: 0 },
              styles: {},
              html: '',
            },
          });
          return true;
        }
        for (var j = 0; j < node.childNodes.length; j++) stack.push(node.childNodes[j]);
      }
      return false;
    }

    // Transient status toast at the top-center (mirrors panel Save status).
    // Optional opts.actionLabel + opts.onAction render an inline button that
    // keeps the toast visible for ~5s (used by Undo on save, Redo on revert).
    var toastEl = null, toastTimer = 0;
    function showToast(msg, tone, opts) {
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.style.cssText =
          'position:fixed;top:60px;left:50%;transform:translateX(-50%);z-index:30;' +
          'padding:8px 14px;border-radius:var(--bw-r-full);font-size:12px;font-weight:600;' +
          'letter-spacing:0.3px;box-shadow:var(--bw-sh-lg);font-family:var(--bw-font-sans);' +
          'display:flex;align-items:center;gap:10px;' +
          'pointer-events:none;opacity:0;transition:opacity 180ms ease;';
        document.body.appendChild(toastEl);
      }
      toastEl.style.background = tone === 'err' ? 'var(--bw-danger)' : tone === 'ok' ? 'var(--bw-success)' : 'var(--bw-bg-0)';
      toastEl.style.color = tone === 'ok' || tone === 'err' ? '#fff' : 'var(--bw-fg)';
      toastEl.style.border = tone === 'ok' || tone === 'err' ? '0' : '1px solid var(--bw-line)';
      toastEl.replaceChildren();
      var label = document.createElement('span');
      label.textContent = msg;
      toastEl.appendChild(label);
      var hasAction = opts && typeof opts.actionLabel === 'string' && opts.actionLabel && typeof opts.onAction === 'function';
      if (hasAction) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = opts.actionLabel;
        btn.style.cssText = 'padding:2px 10px;border-radius:var(--bw-r-full);' +
          'background:rgba(255,255,255,0.18);color:inherit;border:0;font:inherit;' +
          'cursor:pointer;pointer-events:auto;';
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          try { opts.onAction(); } finally {
            if (toastTimer) { clearTimeout(toastTimer); toastTimer = 0; }
            if (toastEl) toastEl.style.opacity = '0';
          }
        });
        toastEl.appendChild(btn);
        toastEl.style.pointerEvents = 'auto';
      } else {
        toastEl.style.pointerEvents = 'none';
      }
      toastEl.style.opacity = '1';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        if (toastEl) toastEl.style.opacity = '0';
      }, hasAction ? 5000 : 1400);
    }
    window.__bwShowToast = showToast;

    // In-memory clipboard for copy/paste (Cmd+C / Cmd+V). Stores raw JSX
    // snippet fetched from the server so paste can round-trip into any board.
    var clipboardSnippet = '';

    async function runSourceOp(op, extra) {
      if (!tweakTarget) { showToast('No element picked', 'err'); return null; }
      var t = tweakTarget;
      // Route through the same hint builder as style saves: when instance
      // override is on, source ops (delete/duplicate/wrap) operate on the
      // Component JSX at the board call-site, not inside the component
      // definition — otherwise "Delete" would remove the whole Card body
      // and break every instance on every board.
      var _saveHint = buildSaveHint(t);
      var hintText = _saveHint.text;
      var hintLoc = _saveHint.loc;
      try {
        var resp = await fetch('/__boardwright/source-op', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            board: t.info.board,
            op: op,
            hint: { text: hintText, loc: hintLoc },
          }, extra || {})),
        });
        var body = await resp.json();
        return body;
      } catch (e) {
        showToast('Network error: ' + (e && e.message || e), 'err');
        return null;
      }
    }

    function zoomAt(vx, vy, factor) {
      var prev = scale;
      scale = Math.max(0.05, Math.min(4, scale * factor));
      tx = vx - ((vx - tx) * (scale / prev));
      ty = vy - ((vy - ty) * (scale / prev));
      apply();
    }
`;
