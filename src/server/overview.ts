import type { BoardwrightConfig } from "../config.js";

const OVERVIEW_CSS = `
html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: #1a1a1f; font-family: ui-rounded, -apple-system, 'SF Pro Rounded', system-ui, sans-serif; color: #e5e5e5; }
#viewport { position: fixed; inset: 0; overflow: hidden; cursor: grab; }
#viewport.dragging { cursor: grabbing; }
#world { position: absolute; top: 0; left: 0; transform-origin: 0 0; will-change: transform; }
.board-frame { position: absolute; box-shadow: 0 24px 72px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.06); background: #fff; }
.board-frame iframe { display: block; border: 0; background: transparent; }
.board-label { position: absolute; left: 0; font-size: 64px; font-weight: 700; letter-spacing: -0.8px; color: #e5e5e5; pointer-events: none; }
.board-label .dim { color: #888; font-weight: 400; margin-left: 18px; font-size: 44px; }
#hud { position: fixed; top: 12px; left: 12px; background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); padding: 8px 12px; border-radius: 10px; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #fff; pointer-events: none; z-index: 10; }
#controls { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; background: rgba(0,0,0,0.65); backdrop-filter: blur(8px); padding: 8px; border-radius: 12px; z-index: 10; }
#controls button { background: transparent; color: #fff; border: 1px solid rgba(255,255,255,0.15); padding: 6px 12px; border-radius: 8px; cursor: pointer; font-family: inherit; font-size: 13px; }
#controls button:hover { background: rgba(255,255,255,0.08); }
#empty { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 18px; color: #888; }
`;

export function renderOverviewHtml(cfg: BoardwrightConfig): string {
  const boards = cfg.boards;

  if (boards.length === 0) {
    return `<!doctype html><html><head><meta charset="utf-8"><title>Boardwright</title><style>${OVERVIEW_CSS}</style></head><body><div id="empty">No boards configured. Add one to <code style="margin-left:6px">boardwright.config.js</code>.</div></body></html>`;
  }

  // All layout + DOM mutation happens client-side so that live reloads
  // (new board added, renamed, removed) reconcile in place without a full
  // page reload — the chat drawer and comment pins keep their state.
  const initialBoards = JSON.stringify(
    boards.map((b) => ({ name: b.name, width: b.width, height: b.height })),
  );

  const script = `
  (function () {
    var viewport = document.getElementById('viewport');
    var world = document.getElementById('world');
    var hud = document.getElementById('hud');

    var GAP = 240;
    var LABEL_HEIGHT = 120;

    var currentBoards = ${initialBoards};
    var total = { w: 0, h: 0 };
    var frameMap = {};  // name → { frame, label, iframe }
    var tx = 0, ty = 0, scale = 1;
    var fitPending = true;   // true until the first successful fit()

    function layoutTotals(boards) {
      var x = 0;
      var maxH = 0;
      for (var i = 0; i < boards.length; i++) {
        x += boards[i].width + GAP;
        if (boards[i].height > maxH) maxH = boards[i].height;
      }
      return { w: x - GAP, h: maxH };
    }

    function escapeText(s) {
      var d = document.createElement('div');
      d.textContent = s;
      return d.innerHTML;
    }

    function buildFrame(b) {
      var label = document.createElement('div');
      label.className = 'board-label';
      label.setAttribute('data-board-name', b.name);
      var nameSpan = document.createElement('span');
      nameSpan.textContent = b.name;
      var dim = document.createElement('span');
      dim.className = 'dim';
      dim.textContent = b.width + '×' + b.height;
      label.appendChild(nameSpan);
      label.appendChild(dim);

      var frame = document.createElement('div');
      frame.className = 'board-frame';
      frame.setAttribute('data-board-name', b.name);

      var iframe = document.createElement('iframe');
      iframe.src = '/?board=' + encodeURIComponent(b.name) + '&_embed=1';
      iframe.width = String(b.width);
      iframe.height = String(b.height);
      iframe.loading = 'eager';
      frame.appendChild(iframe);

      frame.addEventListener('dblclick', function () {
        window.location.href = '/?board=' + encodeURIComponent(b.name);
      });

      return { frame: frame, label: label, iframe: iframe };
    }

    function positionEntry(entry, b, x) {
      entry.frame.style.left = x + 'px';
      entry.frame.style.top = '0px';
      entry.frame.style.width = b.width + 'px';
      entry.frame.style.height = b.height + 'px';
      entry.iframe.width = String(b.width);
      entry.iframe.height = String(b.height);
      entry.label.style.left = x + 'px';
      entry.label.style.top = (0 - LABEL_HEIGHT) + 'px';
      entry.label.style.width = b.width + 'px';
    }

    function render(boards) {
      var nextNames = {};
      var x = 0;
      for (var i = 0; i < boards.length; i++) {
        var b = boards[i];
        nextNames[b.name] = true;
        var entry = frameMap[b.name];
        if (!entry) {
          entry = buildFrame(b);
          world.appendChild(entry.label);
          world.appendChild(entry.frame);
          frameMap[b.name] = entry;
        } else if (entry.iframe.width !== String(b.width) || entry.iframe.height !== String(b.height)) {
          // Dimensions changed for an existing board — reload iframe to apply.
          try { entry.iframe.src = entry.iframe.src; } catch (_) {}
        }
        positionEntry(entry, b, x);
        x += b.width + GAP;
      }
      // Remove frames for boards that no longer exist.
      for (var name in frameMap) {
        if (!nextNames[name]) {
          try { frameMap[name].frame.remove(); } catch (_) {}
          try { frameMap[name].label.remove(); } catch (_) {}
          delete frameMap[name];
        }
      }
      total = layoutTotals(boards);
      world.style.width = total.w + 'px';
      world.style.height = total.h + 'px';
      currentBoards = boards;
      apply();
    }

    function apply() {
      world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      if (hud) hud.textContent = Math.round(scale * 100) + '% · ' + currentBoards.length + ' board' +
        (currentBoards.length === 1 ? '' : 's') + ' · ' + total.w + '×' + total.h;
    }
    function fit() {
      if (total.w === 0 || total.h === 0) return;
      var vw = window.innerWidth;
      var vh = window.innerHeight;
      var pad = 120;
      var s = Math.min((vw - pad * 2) / total.w, (vh - pad * 2) / total.h);
      scale = Math.min(s, 1);
      tx = (vw - total.w * scale) / 2;
      ty = (vh - total.h * scale) / 2;
      fitPending = false;
      apply();
    }
    function reset() { fitPending = true; fit(); }

    render(currentBoards);
    fit();
    window.addEventListener('resize', fit);

    // Wheel zoom (trackpad pinch = ctrl/meta key). Scroll otherwise = pan.
    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        var rect = viewport.getBoundingClientRect();
        var cx = e.clientX - rect.left;
        var cy = e.clientY - rect.top;
        var prev = scale;
        var factor = Math.exp(-e.deltaY * 0.01);
        scale = Math.max(0.05, Math.min(4, scale * factor));
        tx = cx - ((cx - tx) * (scale / prev));
        ty = cy - ((cy - ty) * (scale / prev));
      } else {
        tx -= e.deltaX;
        ty -= e.deltaY;
      }
      apply();
    }, { passive: false });

    // Click-drag pan.
    var dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    viewport.addEventListener('pointerdown', function (e) {
      if (e.target && (e.target.tagName === 'IFRAME' || (e.target.closest && e.target.closest('.board-frame')))) return;
      dragging = true;
      viewport.classList.add('dragging');
      viewport.setPointerCapture(e.pointerId);
      sx = e.clientX; sy = e.clientY; stx = tx; sty = ty;
    });
    viewport.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      tx = stx + (e.clientX - sx);
      ty = sty + (e.clientY - sy);
      apply();
    });
    viewport.addEventListener('pointerup', function (e) {
      dragging = false;
      viewport.classList.remove('dragging');
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
    });

    document.getElementById('btn-fit').addEventListener('click', fit);
    document.getElementById('btn-reset').addEventListener('click', reset);
    document.getElementById('btn-in').addEventListener('click', function () { scale = Math.min(4, scale * 1.2); apply(); });
    document.getElementById('btn-out').addEventListener('click', function () { scale = Math.max(0.05, scale / 1.2); apply(); });

    // Live reload events from the dev server — the overview is the SINGLE
    // EventSource holder, so iframes don't each eat an HTTP/1.1 connection
    // slot (browsers cap 6 per origin; one SSE per iframe would starve every
    // other fetch). Iframes listen for postMessage from us.
    //   reload        — JSX/token file changed; forward to iframes for soft reload.
    //   boards-updated — config changed; reconcile frames in place.
    //   full-reload   — canvas.html changed; whole overview reloads.
    function postToIframes(kind) {
      for (var name in frameMap) {
        try {
          var w = frameMap[name].iframe.contentWindow;
          if (w) w.postMessage({ __bw: 1, kind: kind }, '*');
        } catch (_) {}
      }
    }
    try {
      var es = new EventSource('/__boardwright/events');
      es.addEventListener('reload', function () { postToIframes('reload'); });
      es.addEventListener('boards-updated', async function () {
        try {
          var resp = await fetch('/__boardwright/boards.json', { cache: 'no-store' });
          var payload = await resp.json();
          if (payload && Array.isArray(payload.boards)) render(payload.boards);
          // After reconcile, iframes for already-mounted boards keep their
          // content — kick them so renamed/edited boards refresh.
          postToIframes('reload');
        } catch (err) {
          console.warn('[boardwright] boards-updated failed, doing full reload:', err);
          window.location.reload();
        }
      });
      es.addEventListener('full-reload', function () {
        console.log('[boardwright] full reload (canvas.html changed)');
        window.location.reload();
      });
      es.onerror = function () {};
    } catch (_) {}
  })();
  `;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Boardwright · Overview</title>
    <style>${OVERVIEW_CSS}</style>
  </head>
  <body>
    <div id="viewport">
      <div id="world"></div>
    </div>
    <div id="hud">loading…</div>
    <div id="controls">
      <button id="btn-out" title="Zoom out">−</button>
      <button id="btn-in" title="Zoom in">+</button>
      <button id="btn-fit" title="Fit all">Fit</button>
      <button id="btn-reset" title="Reset">Reset</button>
    </div>
    <script>${script}</script>
    <script src="/__boardwright/chat-ui.js"></script>
  </body>
</html>`;
}
