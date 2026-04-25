export function buildOverviewBootScript(
  initialBoardsJson: string,
  initialVideosJson: string = "[]",
): string {
  return String.raw`
  (function () {
    var viewport = document.getElementById('viewport');
    var world = document.getElementById('world');
    var hud = document.getElementById('hud');

    var GAP = 240;
    var ROW_GAP = 480;
    var LABEL_HEIGHT = 120;

    var currentBoards = __BOARDWRIGHT_INITIAL_BOARDS__;
    var currentVideos = __BOARDWRIGHT_INITIAL_VIDEOS__;
    var total = { w: 0, h: 0 };
    var frameMap = {};  // "board:name" | "video:name" → { frame, label, iframe, kind }
    var tx = 0, ty = 0, scale = 1;
    var fitPending = true;   // true until the first successful fit()
    var activeTool = 'move';
    var temporaryHand = false;

    function effectiveTool() {
      return temporaryHand ? 'hand' : activeTool;
    }
    function syncToolState() {
      var tool = effectiveTool();
      document.body.classList.toggle('bw-tool-move', tool === 'move');
      document.body.classList.toggle('bw-tool-hand', tool === 'hand');
      if (viewport) {
        viewport.classList.toggle('is-hand-tool', tool === 'hand');
      }
      var tools = document.querySelectorAll('.bw-tool[data-tool]');
      for (var i = 0; i < tools.length; i++) {
        var name = tools[i].getAttribute('data-tool');
        tools[i].classList.toggle('is-active', name === tool || (tool === 'hand' && name === 'hand'));
      }
      if (window.__bwTweak && window.__bwOnElementPicked) {
        if (tool === 'move' && window.__bwTweak.enterCanvasSelect) window.__bwTweak.enterCanvasSelect(window.__bwOnElementPicked);
        else if (window.__bwTweak.exitCanvasSelect) window.__bwTweak.exitCanvasSelect();
      }
    }
    window.__bwSetTool = function (tool) {
      if (tool !== 'move' && tool !== 'hand' && tool !== 'comment') return;
      activeTool = tool === 'comment' ? 'move' : tool;
      syncToolState();
    };
    window.__bwGetTool = function () { return activeTool; };
    window.__bwSetTemporaryHand = function (on) {
      temporaryHand = !!on;
      syncToolState();
    };

    function layoutTotals(boards, videos) {
      videos = videos || [];
      var w = 0;
      var boardRowH = 0, videoRowH = 0;
      if (boards.length > 0) {
        var bx = 0;
        for (var i = 0; i < boards.length; i++) {
          bx += boards[i].width + GAP;
          if (boards[i].height > boardRowH) boardRowH = boards[i].height;
        }
        if (bx - GAP > w) w = bx - GAP;
      }
      if (videos.length > 0) {
        var vx = 0;
        for (var j = 0; j < videos.length; j++) {
          vx += videos[j].width + GAP;
          if (videos[j].height > videoRowH) videoRowH = videos[j].height;
        }
        if (vx - GAP > w) w = vx - GAP;
      }
      var h = boardRowH;
      if (videos.length > 0) {
        h = (boards.length > 0 ? boardRowH + ROW_GAP : 0) + videoRowH;
      }
      return { w: w, h: h, boardRowH: boardRowH };
    }

    function escapeText(s) {
      var d = document.createElement('div');
      d.textContent = s;
      return d.innerHTML;
    }

    function buildFrame(item) {
      var kind = item.kind || 'board';
      var attr = kind === 'video' ? 'data-video-name' : 'data-board-name';
      var urlParam = kind === 'video' ? 'video' : 'board';

      var label = document.createElement('div');
      label.className = 'board-label';
      label.setAttribute(attr, item.name);
      var nameSpan = document.createElement('span');
      nameSpan.textContent = (kind === 'video' ? '▶ ' : '') + item.name;
      var dim = document.createElement('span');
      dim.className = 'dim';
      dim.textContent = kind === 'video'
        ? (item.width + '×' + item.height + ' · ' + item.duration + 's')
        : (item.width + '×' + item.height);
      label.appendChild(nameSpan);
      label.appendChild(dim);

      var frame = document.createElement('div');
      frame.className = 'board-frame';
      frame.setAttribute(attr, item.name);

      var iframe = document.createElement('iframe');
      iframe.src = '/?' + urlParam + '=' + encodeURIComponent(item.name) + '&_embed=1';
      iframe.width = String(item.width);
      iframe.height = String(item.height);
      iframe.loading = 'eager';
      frame.appendChild(iframe);
      iframe.addEventListener('load', function () {
        try { if (window.__bwLayersRefresh) window.__bwLayersRefresh(); } catch (_) {}
        try { if (window.__bwTweak && window.__bwTweak.refreshCanvasSelect) window.__bwTweak.refreshCanvasSelect(); } catch (_) {}
      });

      frame.addEventListener('dblclick', function () {
        window.location.href = '/?' + urlParam + '=' + encodeURIComponent(item.name);
      });

      return { frame: frame, label: label, iframe: iframe, kind: kind };
    }

    function positionEntry(entry, item, x, y) {
      entry.frame.style.left = x + 'px';
      entry.frame.style.top = y + 'px';
      entry.frame.style.width = item.width + 'px';
      entry.frame.style.height = item.height + 'px';
      entry.iframe.width = String(item.width);
      entry.iframe.height = String(item.height);
      entry.label.style.left = x + 'px';
      entry.label.style.top = (y - LABEL_HEIGHT) + 'px';
      entry.label.style.width = item.width + 'px';
    }

    function render(boards, videos) {
      videos = videos || [];
      var nextKeys = {};
      var x = 0;
      for (var i = 0; i < boards.length; i++) {
        var b = boards[i];
        var bKey = 'board:' + b.name;
        nextKeys[bKey] = true;
        var entry = frameMap[bKey];
        if (!entry) {
          entry = buildFrame({ name: b.name, width: b.width, height: b.height, kind: 'board' });
          world.appendChild(entry.label);
          world.appendChild(entry.frame);
          frameMap[bKey] = entry;
        } else if (entry.iframe.width !== String(b.width) || entry.iframe.height !== String(b.height)) {
          try { entry.iframe.src = entry.iframe.src; } catch (_) {}
        }
        positionEntry(entry, b, x, 0);
        x += b.width + GAP;
      }
      // Videos on a second row, offset by the tallest board plus ROW_GAP.
      var totals = layoutTotals(boards, videos);
      var videoY = boards.length > 0 ? totals.boardRowH + ROW_GAP : 0;
      var vx = 0;
      for (var k = 0; k < videos.length; k++) {
        var v = videos[k];
        var vKey = 'video:' + v.name;
        nextKeys[vKey] = true;
        var ventry = frameMap[vKey];
        if (!ventry) {
          ventry = buildFrame({ name: v.name, width: v.width, height: v.height, kind: 'video' });
          world.appendChild(ventry.label);
          world.appendChild(ventry.frame);
          frameMap[vKey] = ventry;
        } else if (ventry.iframe.width !== String(v.width) || ventry.iframe.height !== String(v.height)) {
          try { ventry.iframe.src = ventry.iframe.src; } catch (_) {}
        }
        positionEntry(ventry, v, vx, videoY);
        vx += v.width + GAP;
      }
      // Remove frames for items that no longer exist.
      for (var key in frameMap) {
        if (!nextKeys[key]) {
          try { frameMap[key].frame.remove(); } catch (_) {}
          try { frameMap[key].label.remove(); } catch (_) {}
          delete frameMap[key];
        }
      }
      total = totals;
      world.style.width = total.w + 'px';
      world.style.height = total.h + 'px';
      currentBoards = boards;
      currentVideos = videos;
      document.body.classList.toggle('bw-empty', boards.length === 0 && videos.length === 0);
      try { if (window.__bwOnBoardsChange) window.__bwOnBoardsChange(boards, videos); } catch (_) {}
      apply();
    }

    function apply() {
      world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      if (hud) {
        var parts = [Math.round(scale * 100) + '%', currentBoards.length + ' board' + (currentBoards.length === 1 ? '' : 's')];
        if (currentVideos && currentVideos.length > 0) {
          parts.push(currentVideos.length + ' video' + (currentVideos.length === 1 ? '' : 's'));
        }
        parts.push(total.w + '×' + total.h);
        hud.textContent = parts.join(' · ');
      }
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

    render(currentBoards, currentVideos);
    fit();
    syncToolState();
    window.addEventListener('resize', fit);

    // Overflow badges: iframes postMessage their rendered content size, we
    // draw a red dashed line at the declared bottom + a badge with the delta.
    // When content fits, any stale overlay is removed. Works for boards only
    // (videos use fixed durations/frames — overflow check is not meaningful).
    window.addEventListener('message', function (ev) {
      var d = ev && ev.data;
      if (!d || typeof d !== 'object' || d.__bw !== 1 || d.kind !== 'overflow') return;
      var entry = frameMap['board:' + d.board];
      if (!entry) return;
      var overflowY = Math.max(0, (d.contentH | 0) - (d.declaredH | 0));
      var overflowX = Math.max(0, (d.contentW | 0) - (d.declaredW | 0));
      var line = entry.frame.querySelector('.bw-ofl-line');
      var badge = entry.frame.querySelector('.bw-ofl-badge');
      if (overflowY <= 0 && overflowX <= 0) {
        if (line) line.remove();
        if (badge) badge.remove();
        return;
      }
      if (!line) {
        line = document.createElement('div');
        line.className = 'bw-ofl-line';
        entry.frame.appendChild(line);
      }
      if (!badge) {
        badge = document.createElement('div');
        badge.className = 'bw-ofl-badge';
        entry.frame.appendChild(badge);
      }
      var parts = [];
      if (overflowY > 0) parts.push('+' + overflowY + 'px ↓');
      if (overflowX > 0) parts.push('+' + overflowX + 'px →');
      badge.textContent = 'OVERFLOW ' + parts.join(' ');
    });

    // Expose render so external reload-script (SSE 'boards-updated') can
    // re-fetch the config + refresh both boards and videos in place.
    window.__bwRenderAll = render;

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

    function isChromeTarget(target) {
      return target && target.closest && target.closest(
        '#panel, #panel-tab, #controls, #hud, #bw-gizmo, .bw-handle, .bw-rot-handle, [data-bw-overlay], #bw-file-tabs, #bw-topbar, #bw-app-rail, #bw-leftrail, #bw-leftrail-peek, #bw-zoom-pill'
      );
    }

    function updateMarqueeRect(el, a, b) {
      var left = Math.min(a.x, b.x);
      var top = Math.min(a.y, b.y);
      var width = Math.abs(a.x - b.x);
      var height = Math.abs(a.y - b.y);
      el.style.left = left + 'px';
      el.style.top = top + 'px';
      el.style.width = width + 'px';
      el.style.height = height + 'px';
    }
    function rectsIntersect(a, b) {
      return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
    }
    function selectableElementsInScreenRect(rect) {
      var out = [];
      for (var key in frameMap) {
        var entry = frameMap[key];
        if (!entry || entry.kind !== 'board') continue;
        var iframe = entry.iframe;
        var doc = null;
        try { doc = iframe.contentDocument; } catch (_) {}
        if (!doc || !doc.body) continue;
        var ifRect = iframe.getBoundingClientRect();
        var iw = iframe.width ? parseFloat(iframe.width) : iframe.offsetWidth;
        var ih = iframe.height ? parseFloat(iframe.height) : iframe.offsetHeight;
        var sx2 = iw > 0 ? ifRect.width / iw : 1;
        var sy2 = ih > 0 ? ifRect.height / ih : 1;
        var nodes = [];
        try { nodes = doc.querySelectorAll('[data-bw-loc]'); } catch (_) {}
        for (var i = 0; i < nodes.length; i++) {
          var node = nodes[i];
          if (!node || node.getAttribute && node.getAttribute('data-bw-overlay')) continue;
          var nr = node.getBoundingClientRect();
          if (nr.width < 2 || nr.height < 2) continue;
          var screenRect = {
            left: ifRect.left + nr.left * sx2,
            top: ifRect.top + nr.top * sy2,
            right: ifRect.left + nr.right * sx2,
            bottom: ifRect.top + nr.bottom * sy2,
          };
          if (rectsIntersect(rect, screenRect)) {
            out.push({ element: node, area: nr.width * nr.height });
          }
        }
      }
      out.sort(function (a, b) { return b.area - a.area; });
      return out.slice(0, 24);
    }
    function finishMarquee(a, b, additive) {
      if (!window.__bwTweak || !window.__bwTweak.extract || !window.__bwOnElementPicked) return;
      var rect = {
        left: Math.min(a.x, b.x),
        top: Math.min(a.y, b.y),
        right: Math.max(a.x, b.x),
        bottom: Math.max(a.y, b.y),
      };
      var hits = selectableElementsInScreenRect(rect);
      for (var i = 0; i < hits.length; i++) {
        var info = null;
        try { info = window.__bwTweak.extract(hits[i].element); } catch (_) {}
        if (!info) continue;
        window.__bwOnElementPicked({
          element: info.pickEl || hits[i].element,
          info: info,
          shiftKey: additive || i > 0,
        });
      }
    }

    // Pointer model: Move selects/marquee-selects, Hand/Space/middle-button pans.
    var dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    var pendingPan = null;  // { x, y, ptrId, stx, sty } between pointerdown and threshold cross
    var pendingMarquee = null;
    var marqueeEl = null;
    viewport.addEventListener('pointerdown', function (e) {
      if (isChromeTarget(e.target)) return;
      if (e.button === 1 || (e.button === 0 && effectiveTool() === 'hand')) {
        pendingPan = { x: e.clientX, y: e.clientY, ptrId: e.pointerId, stx: tx, sty: ty };
        e.preventDefault();
        return;
      }
      if (e.button === 0 && effectiveTool() === 'move') {
        pendingMarquee = { x: e.clientX, y: e.clientY, ptrId: e.pointerId, additive: !!e.shiftKey };
        return;
      }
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
      return;
    });
    viewport.addEventListener('pointermove', function (e) {
      if (!pendingMarquee || e.pointerId !== pendingMarquee.ptrId) return;
      var ddx = e.clientX - pendingMarquee.x;
      var ddy = e.clientY - pendingMarquee.y;
      if (!marqueeEl && ddx * ddx + ddy * ddy > 9) {
        marqueeEl = document.createElement('div');
        marqueeEl.id = 'bw-marquee';
        document.body.appendChild(marqueeEl);
        try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
      }
      if (!marqueeEl) return;
      updateMarqueeRect(marqueeEl, { x: pendingMarquee.x, y: pendingMarquee.y }, { x: e.clientX, y: e.clientY });
    });
    viewport.addEventListener('pointerup', function (e) {
      if (pendingMarquee && e.pointerId === pendingMarquee.ptrId) {
        var start = { x: pendingMarquee.x, y: pendingMarquee.y };
        var additive = pendingMarquee.additive;
        pendingMarquee = null;
        if (marqueeEl) {
          finishMarquee(start, { x: e.clientX, y: e.clientY }, additive);
          marqueeEl.remove();
          marqueeEl = null;
          try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
        } else if (!additive) {
          // Plain click on empty canvas (no drag, no shift) → deselect.
          // Shift is reserved for additive marquee, so keep selection intact.
          if (typeof window.__bwClearSelection === 'function') {
            try { window.__bwClearSelection(); } catch (_) {}
          }
        }
      }
      pendingPan = null;
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove('dragging');
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
    });
    viewport.addEventListener('pointercancel', function (e) {
      pendingMarquee = null;
      if (marqueeEl) { marqueeEl.remove(); marqueeEl = null; }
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

  `
    .replace('__BOARDWRIGHT_INITIAL_BOARDS__', initialBoardsJson)
    .replace('__BOARDWRIGHT_INITIAL_VIDEOS__', initialVideosJson);
}
