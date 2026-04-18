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

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderOverviewHtml(cfg: BoardwrightConfig): string {
  const boards = cfg.boards;

  if (boards.length === 0) {
    return `<!doctype html><html><head><meta charset="utf-8"><title>Boardwright</title><style>${OVERVIEW_CSS}</style></head><body><div id="empty">No boards configured. Add one to <code style="margin-left:6px">boardwright.config.js</code>.</div></body></html>`;
  }

  // Lay out boards horizontally with gap. Labels sit above each frame.
  const GAP = 240;
  const LABEL_HEIGHT = 120;
  let x = 0;
  const placements = boards.map((b) => {
    const p = {
      board: b,
      x,
      y: 0,
      w: b.width,
      h: b.height,
    };
    x += b.width + GAP;
    return p;
  });
  const totalWidth = x - GAP;
  const totalHeight = Math.max(...boards.map((b) => b.height));

  const frames = placements
    .map(
      (p) => `
        <div class="board-label" style="left:${p.x}px; top:${p.y - LABEL_HEIGHT}px; width:${p.w}px;">
          ${escapeHtml(p.board.name)}<span class="dim">${p.w}×${p.h}</span>
        </div>
        <div class="board-frame" style="left:${p.x}px; top:${p.y}px; width:${p.w}px; height:${p.h}px;">
          <iframe src="/?board=${encodeURIComponent(p.board.name)}&_embed=1" width="${p.w}" height="${p.h}" loading="eager"></iframe>
        </div>
      `,
    )
    .join("");

  const script = `
  (function () {
    const viewport = document.getElementById('viewport');
    const world = document.getElementById('world');
    const hud = document.getElementById('hud');
    const total = { w: ${totalWidth}, h: ${totalHeight} };

    let tx = 0, ty = 0, scale = 1;
    function apply() {
      world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      if (hud) hud.textContent = Math.round(scale * 100) + '% · ' + ${boards.length} + ' boards · ' + total.w + '×' + total.h;
    }
    function fit() {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pad = 120;
      const s = Math.min((vw - pad * 2) / total.w, (vh - pad * 2) / total.h);
      scale = Math.min(s, 1);
      tx = (vw - total.w * scale) / 2;
      ty = (vh - total.h * scale) / 2;
      apply();
    }
    function reset() { fit(); }

    fit();
    window.addEventListener('resize', fit);

    // Wheel zoom (trackpad pinch = ctrlKey). Also supports scroll panning.
    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        // Pinch/zoom
        const rect = viewport.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        const prev = scale;
        const factor = Math.exp(-e.deltaY * 0.01);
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
    let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    viewport.addEventListener('pointerdown', function (e) {
      // Ignore drags that start on an iframe (it would steal the pointer).
      if (e.target && (e.target.tagName === 'IFRAME' || e.target.closest('.board-frame'))) return;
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

    // Double-click a frame → open that board solo.
    document.querySelectorAll('.board-frame').forEach(function (frame, i) {
      frame.addEventListener('dblclick', function () {
        const name = ${JSON.stringify(boards.map((b) => b.name))}[i];
        window.location.href = '/?board=' + encodeURIComponent(name);
      });
    });

    // Controls.
    document.getElementById('btn-fit').addEventListener('click', fit);
    document.getElementById('btn-reset').addEventListener('click', reset);
    document.getElementById('btn-in').addEventListener('click', function () { scale = Math.min(4, scale * 1.2); apply(); });
    document.getElementById('btn-out').addEventListener('click', function () { scale = Math.max(0.05, scale / 1.2); apply(); });

    // Live reload for the overview ITSELF. Soft-reload 'reload' events are
    // handled inside each iframe by its own reload.js — we don't reload the
    // whole overview (that would destroy the chat drawer and all iframes).
    // Only 'full-reload' events (config/canvas changes) reload the overview.
    try {
      const es = new EventSource('/__boardwright/events');
      es.addEventListener('full-reload', function () { window.location.reload(); });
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
      <div id="world" style="width:${totalWidth}px; height:${totalHeight}px;">
        ${frames}
      </div>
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
