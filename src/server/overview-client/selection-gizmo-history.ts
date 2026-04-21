export const OVERVIEW_SELECTION_GIZMO_HISTORY_SCRIPT = String.raw`
    // ---- Figma-style gizmo: screen-space bounding box with 8 resize handles,
    //      rotation handle, and dimension label. Lives in overview doc so it
    //      does NOT scale with the world transform.
    var gizmoEl = null;
    var gizmoLabel = null;
    var gizmoRafId = 0;

    function findIframeForElement(el) {
      for (var nm in frameMap) {
        try {
          if (frameMap[nm].iframe.contentDocument &&
              frameMap[nm].iframe.contentDocument.contains(el)) {
            return frameMap[nm].iframe;
          }
        } catch (_) {}
      }
      return null;
    }

    function positionGizmo() {
      if (!gizmoEl || !tweakTarget) return;
      var el = tweakTarget.element;
      var iframe = findIframeForElement(el);
      if (!iframe || !document.contains(iframe)) { hideGizmo(); return; }
      var ifRect = iframe.getBoundingClientRect();
      var elInRect = el.getBoundingClientRect();
      // iframe dimensions at 1:1 = board size; world transform scales rect.
      var iw = iframe.width ? parseFloat(iframe.width) : iframe.offsetWidth;
      var ih = iframe.height ? parseFloat(iframe.height) : iframe.offsetHeight;
      var sx = iw > 0 ? ifRect.width / iw : 1;
      var sy = ih > 0 ? ifRect.height / ih : 1;
      var left = ifRect.left + elInRect.left * sx;
      var top = ifRect.top + elInRect.top * sy;
      var width = elInRect.width * sx;
      var height = elInRect.height * sy;
      gizmoEl.style.left = left + 'px';
      gizmoEl.style.top = top + 'px';
      gizmoEl.style.width = width + 'px';
      gizmoEl.style.height = height + 'px';
      gizmoEl.style.display = 'block';
      if (gizmoLabel) {
        var sx = tweakTarget.baseSx + tweakTarget.dsx;
        var sy = tweakTarget.baseSy + tweakTarget.dsy;
        var w = Math.max(1, Math.round(tweakTarget.baseW * sx));
        var h = Math.max(1, Math.round(tweakTarget.baseH * sy));
        gizmoLabel.textContent = w + ' × ' + h;
      }
    }

    function hideGizmo() {
      if (gizmoEl) gizmoEl.style.display = 'none';
    }

    function mountGizmo() {
      if (!gizmoEl) {
        gizmoEl = document.createElement('div');
        gizmoEl.id = 'bw-gizmo';

        // 8 resize handles
        var codes = ['tl','tc','tr','ml','mr','bl','bc','br'];
        for (var i = 0; i < codes.length; i++) {
          var h = document.createElement('div');
          h.className = 'bw-handle';
          h.setAttribute('data-h', codes[i]);
          bindResizeHandle(h, codes[i]);
          gizmoEl.appendChild(h);
        }
        // rotation handle + stem
        var stem = document.createElement('div');
        stem.className = 'bw-rot-stem';
        gizmoEl.appendChild(stem);
        var rot = document.createElement('div');
        rot.className = 'bw-rot-handle';
        bindRotationHandle(rot);
        gizmoEl.appendChild(rot);
        // dim label
        gizmoLabel = document.createElement('div');
        gizmoLabel.className = 'bw-dim-label';
        gizmoEl.appendChild(gizmoLabel);

        viewport.appendChild(gizmoEl);
      }
      gizmoEl.style.display = 'block';
      positionGizmo();
      if (!gizmoRafId) {
        var tick = function () {
          gizmoRafId = 0;
          if (!tweakTarget) return;
          positionGizmo();
          gizmoRafId = requestAnimationFrame(tick);
        };
        gizmoRafId = requestAnimationFrame(tick);
      }
    }

    function destroyGizmo() {
      if (gizmoRafId) { cancelAnimationFrame(gizmoRafId); gizmoRafId = 0; }
      if (gizmoEl && gizmoEl.parentNode) gizmoEl.parentNode.removeChild(gizmoEl);
      gizmoEl = null;
      gizmoLabel = null;
    }

    function bindResizeHandle(handleEl, code) {
      var dragging = false;
      var startX = 0, startY = 0;
      var sdsx = 0, sdsy = 0;   // scale deltas at drag start
      var sdx = 0, sdy = 0;     // translate at drag start
      var ratio = 1;

      // Which direction does dW/dH contribute to sx/sy?
      //   r* = right edge → dW positive grows width
      //   l* = left edge  → dW positive shrinks width
      //   *b = bottom edge → dH positive grows height
      //   *t = top edge   → dH positive shrinks height
      var sgnX = 0, sgnY = 0;
      if (code === 'br' || code === 'tr' || code === 'mr') sgnX = 1;
      else if (code === 'bl' || code === 'tl' || code === 'ml') sgnX = -1;
      if (code === 'br' || code === 'bl' || code === 'bc') sgnY = 1;
      else if (code === 'tr' || code === 'tl' || code === 'tc') sgnY = -1;

      // Anchor position (0-1 relative to element, OPPOSITE of handle).
      var anchorX = 0.5, anchorY = 0.5;
      if (code === 'bl' || code === 'tl' || code === 'ml') anchorX = 0;  // Wait — handle on left, anchor on right.
      // Actually: handle-left → we want right side to stay fixed → anchor = 1 (right)
      if (code.charAt(1) === 'l') anchorX = 1;        // 'tl','bl','ml' end with 'l' at index 1
      else if (code.charAt(1) === 'r') anchorX = 0;   // 'tr','br','mr'
      else anchorX = 0.5;
      if (code.charAt(0) === 't') anchorY = 1;
      else if (code.charAt(0) === 'b') anchorY = 0;
      else anchorY = 0.5;

      handleEl.addEventListener('pointerdown', function (e) {
        if (!tweakTarget) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        startX = e.clientX; startY = e.clientY;
        sdsx = tweakTarget.dsx; sdsy = tweakTarget.dsy;
        sdx = tweakTarget.dx; sdy = tweakTarget.dy;
        var curSx = tweakTarget.baseSx + sdsx;
        var curSy = tweakTarget.baseSy + sdsy;
        ratio = curSy > 0 ? curSx / curSy : 1;
        try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}
      });

      handleEl.addEventListener('pointermove', function (e) {
        if (!dragging || !tweakTarget) return;
        var ws = (typeof scale === 'number' && scale > 0) ? scale : 1;
        var dW = (e.clientX - startX) / ws;
        var dH = (e.clientY - startY) / ws;
        var baseW = tweakTarget.baseW;
        var baseH = tweakTarget.baseH;
        if (baseW <= 0 || baseH <= 0) return;

        // Candidate new absolute scales (baseScale + delta).
        var newSx = (tweakTarget.baseSx + sdsx) + sgnX * (dW / baseW);
        var newSy = (tweakTarget.baseSy + sdsy) + sgnY * (dH / baseH);

        // Shift + corner → aspect-lock via dominant axis.
        var isCorner = sgnX !== 0 && sgnY !== 0;
        if (isCorner && e.shiftKey) {
          var magX = Math.abs(newSx - (tweakTarget.baseSx + sdsx));
          var magY = Math.abs(newSy - (tweakTarget.baseSy + sdsy));
          if (magX >= magY) newSy = newSx / ratio;
          else newSx = newSy * ratio;
        }

        if (newSx < 0.02) newSx = 0.02;
        if (newSy < 0.02) newSy = 0.02;

        var newDsx = newSx - tweakTarget.baseSx;
        var newDsy = newSy - tweakTarget.baseSy;

        // Anchor-preserving translate compensation. Transform-origin defaults
        // to center (50% 50%). A point at offset oa from center moves to oa*s
        // after scaling; to keep the anchor stationary, translate by oa*(1-s)
        // relative to where it was at drag-start.
        var anchorOffsetX = (anchorX - 0.5) * baseW;
        var anchorOffsetY = (anchorY - 0.5) * baseH;
        var curSxAtStart = tweakTarget.baseSx + sdsx;
        var curSyAtStart = tweakTarget.baseSy + sdsy;
        tweakTarget.dsx = newDsx;
        tweakTarget.dsy = newDsy;
        tweakTarget.dx = sdx - anchorOffsetX * (newSx - curSxAtStart);
        tweakTarget.dy = sdy - anchorOffsetY * (newSy - curSyAtStart);

        applyTransformState();
        syncTranslateInputs();
        syncSizeInputs();
      });

      var onUp = function (e) {
        if (!dragging) return;
        dragging = false;
        try { handleEl.releasePointerCapture(e.pointerId); } catch (_) {}
        if (typeof window.__bwCommitHistory === 'function') window.__bwCommitHistory();
      };
      handleEl.addEventListener('pointerup', onUp);
      handleEl.addEventListener('pointercancel', onUp);
    }

    function bindRotationHandle(rotEl) {
      var dragging = false;
      var startAngle = 0, startRot = 0;

      function centerOfGizmo() {
        var r = gizmoEl.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }

      rotEl.addEventListener('pointerdown', function (e) {
        if (!tweakTarget) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        var c = centerOfGizmo();
        startAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x) * 180 / Math.PI;
        startRot = tweakTarget.drot;
        try { rotEl.setPointerCapture(e.pointerId); } catch (_) {}
      });

      rotEl.addEventListener('pointermove', function (e) {
        if (!dragging || !tweakTarget) return;
        var c = centerOfGizmo();
        var curAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x) * 180 / Math.PI;
        var delta = curAngle - startAngle;
        var newDrot = startRot + delta;
        if (e.shiftKey) {
          var total = tweakTarget.baseRot + newDrot;
          total = Math.round(total / 15) * 15;
          newDrot = total - tweakTarget.baseRot;
        }
        tweakTarget.drot = newDrot;
        applyTransformState();
        syncRotInput();
      });

      var onUp = function (e) {
        if (!dragging) return;
        dragging = false;
        try { rotEl.releasePointerCapture(e.pointerId); } catch (_) {}
        if (typeof window.__bwCommitHistory === 'function') window.__bwCommitHistory();
      };
      rotEl.addEventListener('pointerup', onUp);
      rotEl.addEventListener('pointercancel', onUp);
    }

    // --- History (per-pick session). Stores snapshots of tweak state +
    //     the element's inline style string. Cmd+Z/Cmd+Shift+Z flows
    //     through this.
    var history = [];
    var historyIdx = -1;

    function snap() {
      if (!tweakTarget) return null;
      var t = tweakTarget;
      return {
        dx: t.dx, dy: t.dy, drot: t.drot, dsx: t.dsx, dsy: t.dsy,
        baseW: t.baseW, baseH: t.baseH,
        style: t.element.getAttribute('style') || '',
        current: Object.assign({}, t.current),
      };
    }
    function restoreSnap(s) {
      if (!tweakTarget || !s) return;
      var t = tweakTarget;
      t.dx = s.dx; t.dy = s.dy; t.drot = s.drot; t.dsx = s.dsx; t.dsy = s.dsy;
      t.baseW = s.baseW; t.baseH = s.baseH;
      if (s.style) t.element.setAttribute('style', s.style);
      else t.element.removeAttribute('style');
      t.current = Object.assign({}, s.current);
      try { syncTranslateInputs(); syncRotInput(); syncSizeInputs(); } catch (_) {}
    }
    function commitHistory() {
      var s = snap();
      if (!s) return;
      if (historyIdx < history.length - 1) history.length = historyIdx + 1;
      history.push(s);
      historyIdx = history.length - 1;
      if (history.length > 100) { history.shift(); historyIdx--; }
    }
    function doUndo() {
      if (historyIdx <= 0) return;
      historyIdx--;
      restoreSnap(history[historyIdx]);
    }
    function doRedo() {
      if (historyIdx >= history.length - 1) return;
      historyIdx++;
      restoreSnap(history[historyIdx]);
    }
    function resetHistory() {
      history = [];
      historyIdx = -1;
      commitHistory();
    }
    window.__bwCommitHistory = commitHistory;
    window.__bwResetHistory = resetHistory;

    // Commit history after any pointer-driven input in the panel (sliders,
    // color pickers, text fields with change events). Debounced so slider
    // drags count as one operation instead of dozens of intermediate frames.
    var panelCommitTimer = 0;
    function schedulePanelCommit() {
      if (!tweakTarget) return;
      if (panelCommitTimer) clearTimeout(panelCommitTimer);
      panelCommitTimer = setTimeout(function () {
        panelCommitTimer = 0;
        commitHistory();
      }, 220);
    }
    panelBody.addEventListener('pointerup', schedulePanelCommit);
    panelBody.addEventListener('change', schedulePanelCommit);

    // Space-drag pan override: while Space is held, iframes stop receiving
    // pointer events so clicks pass through to the viewport's own pan handler.
    var spaceHeld = false;
    function setPanOverride(on) {
      for (var nm in frameMap) {
        try { frameMap[nm].iframe.style.pointerEvents = on ? 'none' : ''; } catch (_) {}
      }
      viewport.style.cursor = on ? 'grab' : '';
    }
`;
