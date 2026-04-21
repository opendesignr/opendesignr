export function buildOverviewBootScript(initialBoardsJson: string): string {
  return String.raw`
  (function () {
    var viewport = document.getElementById('viewport');
    var world = document.getElementById('world');
    var hud = document.getElementById('hud');

    var GAP = 240;
    var LABEL_HEIGHT = 120;

    var currentBoards = __BOARDWRIGHT_INITIAL_BOARDS__;
    var total = { w: 0, h: 0 };
    var frameMap = {};  // name → { frame, label, iframe }
    var tx = 0, ty = 0, scale = 1;
    var fitPending = true;   // true until the first successful fit()

    function layoutTotals(boards) {
      if (boards.length === 0) return { w: 0, h: 0 };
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
      // Once the embedded board is ready, refresh the leftrail Layers pane
      // so its tree reflects the live DOM. Needed because contentDocument
      // is not walkable until after the iframe's load fires.
      iframe.addEventListener('load', function () {
        try { if (window.__bwRenderLayers) window.__bwRenderLayers(); } catch (_) {}
      });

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
      document.body.classList.toggle('bw-empty', boards.length === 0);
      // Notify external listeners (leftrail, topbar count) so they can sync
      // without having to poll. Set by the inline script near the bottom of
      // the HTML, so the existence-check keeps this IIFE independent.
      try { if (window.__bwOnBoardsChange) window.__bwOnBoardsChange(boards); } catch (_) {}
      apply();
    }

    function apply() {
      world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      if (hud) hud.textContent = Math.round(scale * 100) + '% · ' + currentBoards.length + ' board' +
        (currentBoards.length === 1 ? '' : 's') + ' · ' + total.w + '×' + total.h;
      // Floating zoom pill value (bottom-right). Optional element — guard.
      var zv = document.getElementById('bw-zoom-val');
      if (zv) zv.textContent = Math.round(scale * 100) + '%';
      // Drafting-grid: dots are pinned to world coordinates, so they pan with
      // content and grow with zoom. Below 0.15× they'd tile into noise, so
      // fade out entirely.
      var minor = 24 * scale;
      var major = 120 * scale;
      viewport.style.backgroundSize =
        major + 'px ' + major + 'px, ' + minor + 'px ' + minor + 'px';
      viewport.style.backgroundPosition =
        tx + 'px ' + ty + 'px, ' + tx + 'px ' + ty + 'px';
      viewport.classList.toggle('no-grid', scale < 0.15);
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

    // Click-drag pan. Iframes default to pointer-events:none so the drag
    // lands on .board-frame (or world). We defer pan-start until the pointer
    // moves past a small threshold — short clicks on .board-frame still fire
    // their dblclick handler (open single-board view).
    var dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    var pendingPan = null;  // { x, y, ptrId, stx, sty } between pointerdown and threshold cross
    viewport.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      // Don't hijack drags on Boardwright UI chrome.
      if (e.target && e.target.closest && e.target.closest(
        '#panel, #panel-tab, #controls, #hud, #bw-gizmo, .bw-handle, .bw-rot-handle, [data-bw-overlay], #bw-topbar, #bw-leftrail, #bw-leftrail-peek, #bw-zoom-pill'
      )) return;
      pendingPan = { x: e.clientX, y: e.clientY, ptrId: e.pointerId, stx: tx, sty: ty };
    });
    viewport.addEventListener('pointermove', function (e) {
      if (pendingPan && e.pointerId === pendingPan.ptrId && !dragging) {
        var ddx = e.clientX - pendingPan.x;
        var ddy = e.clientY - pendingPan.y;
        if (ddx * ddx + ddy * ddy > 9) {
          dragging = true;
          sx = pendingPan.x; sy = pendingPan.y;
          stx = pendingPan.stx; sty = pendingPan.sty;
          viewport.classList.add('dragging');
          try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
        }
      }
      if (!dragging) return;
      tx = stx + (e.clientX - sx);
      ty = sty + (e.clientY - sy);
      apply();
    });
    viewport.addEventListener('pointerup', function (e) {
      pendingPan = null;
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove('dragging');
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
    });
    viewport.addEventListener('pointercancel', function (e) {
      pendingPan = null;
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove('dragging');
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
    });

    document.getElementById('btn-fit').addEventListener('click', fit);
    document.getElementById('btn-reset').addEventListener('click', reset);
    document.getElementById('btn-in').addEventListener('click', function () { scale = Math.min(4, scale * 1.2); apply(); });
    document.getElementById('btn-out').addEventListener('click', function () { scale = Math.max(0.05, scale / 1.2); apply(); });

  `.replace('__BOARDWRIGHT_INITIAL_BOARDS__', initialBoardsJson);
}
