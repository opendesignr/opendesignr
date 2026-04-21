export const OVERVIEW_SELECTION_SNAP_SCRIPT = String.raw`
    // ---- Snap engine -----------------------------------------------------
    // During drag we collect every sibling rect in the same iframe doc and
    // test proposed X/Y positions against their edges/centers. If the
    // proposal is within SNAP_PX of a candidate we nudge to align exactly
    // and draw a pink guide so the user sees WHY the shape jumped. Also
    // honors an 8px grid — handy for landing on a typography baseline.
    var SNAP_PX = 6;
    var GRID_PX = 8;
    var guideEls = [];

    function clearGuides() {
      for (var i = 0; i < guideEls.length; i++) {
        if (guideEls[i].parentNode) guideEls[i].parentNode.removeChild(guideEls[i]);
      }
      guideEls = [];
    }
    function drawGuide(x1, y1, x2, y2) {
      var g = document.createElement('div');
      g.setAttribute('data-bw-overlay', '1');
      g.style.cssText = 'position:fixed;background:#F0389B;z-index:65;pointer-events:none;' +
        'box-shadow:0 0 0 0.5px rgba(240,56,155,0.4);';
      if (y1 === y2) {
        g.style.left = Math.min(x1, x2) + 'px';
        g.style.top = y1 + 'px';
        g.style.width = Math.abs(x2 - x1) + 'px';
        g.style.height = '1px';
      } else {
        g.style.left = x1 + 'px';
        g.style.top = Math.min(y1, y2) + 'px';
        g.style.width = '1px';
        g.style.height = Math.abs(y2 - y1) + 'px';
      }
      document.body.appendChild(g);
      guideEls.push(g);
    }

    function collectSnapCandidates(el) {
      var doc = el.ownerDocument;
      if (!doc || !doc.body) return [];
      var out = [];
      // Siblings at the same parent level — typical Figma snap scope.
      var parent = el.parentElement;
      if (parent) {
        for (var i = 0; i < parent.children.length; i++) {
          var c = parent.children[i];
          if (c === el) continue;
          out.push(c.getBoundingClientRect());
        }
      }
      // Also include the iframe viewport edges so you can snap to the
      // board's own 0 / width / height edges.
      var iframeRect = null;
      try { iframeRect = el.ownerDocument.defaultView.frameElement.getBoundingClientRect(); } catch (_) {}
      if (iframeRect) {
        out.push({ left: iframeRect.left, right: iframeRect.right, top: iframeRect.top, bottom: iframeRect.bottom });
      }
      return out;
    }

    // Given the proposed screen-space rect of the dragged element, return
    // { dx, dy, snapLines } where dx/dy are corrective deltas (in screen px)
    // to land on the nearest snap line, and snapLines is an array of guide
    // segments to draw in viewport coords.
    function computeSnap(el, proposedRect, useGrid) {
      var cands = collectSnapCandidates(el);
      var bestX = { delta: 0, line: null, dist: SNAP_PX + 1 };
      var bestY = { delta: 0, line: null, dist: SNAP_PX + 1 };
      var cxSrc = (proposedRect.left + proposedRect.right) / 2;
      var cySrc = (proposedRect.top + proposedRect.bottom) / 2;
      for (var i = 0; i < cands.length; i++) {
        var r = cands[i];
        var cxR = (r.left + r.right) / 2;
        var cyR = (r.top + r.bottom) / 2;
        var xEdges = [
          { from: proposedRect.left,  to: r.left,  line: { kind: 'x', at: r.left } },
          { from: proposedRect.right, to: r.right, line: { kind: 'x', at: r.right } },
          { from: cxSrc,              to: cxR,     line: { kind: 'x', at: cxR } },
        ];
        var yEdges = [
          { from: proposedRect.top,    to: r.top,    line: { kind: 'y', at: r.top } },
          { from: proposedRect.bottom, to: r.bottom, line: { kind: 'y', at: r.bottom } },
          { from: cySrc,               to: cyR,      line: { kind: 'y', at: cyR } },
        ];
        for (var j = 0; j < xEdges.length; j++) {
          var dx = xEdges[j].to - xEdges[j].from;
          var absDx = Math.abs(dx);
          if (absDx < bestX.dist) { bestX = { delta: dx, line: xEdges[j].line, dist: absDx, neighbor: r }; }
        }
        for (var k = 0; k < yEdges.length; k++) {
          var dy = yEdges[k].to - yEdges[k].from;
          var absDy = Math.abs(dy);
          if (absDy < bestY.dist) { bestY = { delta: dy, line: yEdges[k].line, dist: absDy, neighbor: r }; }
        }
      }
      // Grid fallback when no element snap won out.
      if (useGrid) {
        if (bestX.dist > SNAP_PX) {
          var modL = proposedRect.left % GRID_PX;
          var snapL = modL < GRID_PX / 2 ? -modL : (GRID_PX - modL);
          if (Math.abs(snapL) <= SNAP_PX) bestX = { delta: snapL, line: { kind: 'grid-x' }, dist: Math.abs(snapL) };
        }
        if (bestY.dist > SNAP_PX) {
          var modT = proposedRect.top % GRID_PX;
          var snapT = modT < GRID_PX / 2 ? -modT : (GRID_PX - modT);
          if (Math.abs(snapT) <= SNAP_PX) bestY = { delta: snapT, line: { kind: 'grid-y' }, dist: Math.abs(snapT) };
        }
      }
      return {
        dx: bestX.dist <= SNAP_PX ? bestX.delta : 0,
        dy: bestY.dist <= SNAP_PX ? bestY.delta : 0,
        lineX: bestX.dist <= SNAP_PX ? bestX : null,
        lineY: bestY.dist <= SNAP_PX ? bestY : null,
      };
    }

    function drawSnapGuides(el, finalRect, snap) {
      clearGuides();
      if (snap.lineX && snap.lineX.line && snap.lineX.line.kind === 'x') {
        var y1 = Math.min(finalRect.top, snap.lineX.neighbor ? snap.lineX.neighbor.top : finalRect.top) - 20;
        var y2 = Math.max(finalRect.bottom, snap.lineX.neighbor ? snap.lineX.neighbor.bottom : finalRect.bottom) + 20;
        drawGuide(snap.lineX.line.at, y1, snap.lineX.line.at, y2);
      }
      if (snap.lineY && snap.lineY.line && snap.lineY.line.kind === 'y') {
        var x1 = Math.min(finalRect.left, snap.lineY.neighbor ? snap.lineY.neighbor.left : finalRect.left) - 20;
        var x2 = Math.max(finalRect.right, snap.lineY.neighbor ? snap.lineY.neighbor.right : finalRect.right) + 20;
        drawGuide(x1, snap.lineY.line.at, x2, snap.lineY.line.at);
      }
    }
`;
