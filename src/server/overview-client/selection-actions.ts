export const OVERVIEW_SELECTION_ACTIONS_SCRIPT = String.raw`
    // ---- Context menu (right-click) --------------------------------------
    // Mirrors Figma's right-click: Delete / Duplicate / Wrap / Copy / Paste
    // / Bring front / Send back / Go to source. Menu renders in the parent
    // document so it can overflow the iframe bounds. Position is derived
    // from the iframe's own rect + event coords.
    var ctxMenuEl = null;

    function hideContextMenu() {
      if (ctxMenuEl && ctxMenuEl.parentNode) ctxMenuEl.parentNode.removeChild(ctxMenuEl);
      ctxMenuEl = null;
    }
    document.addEventListener('click', function () { hideContextMenu(); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideContextMenu(); });

    function showContextMenu(screenX, screenY) {
      hideContextMenu();
      if (!tweakTarget) return;
      ctxMenuEl = document.createElement('div');
      ctxMenuEl.setAttribute('data-bw-overlay', '1');
      ctxMenuEl.style.cssText = 'position:fixed;z-index:200;background:var(--bw-bg-0);' +
        'border:1px solid var(--bw-line);border-radius:var(--bw-r-sm);padding:4px;' +
        'box-shadow:var(--bw-sh-xl);min-width:180px;font-family:var(--bw-font-sans);' +
        'font-size:12px;color:var(--bw-fg);';
      var items = [
        { label: 'Duplicate', shortcut: '⌘D', action: function () { runSourceOp('duplicate').then(function (b) { if (b && b.ok) showToast('Duplicated', 'ok'); }); } },
        { label: 'Delete',    shortcut: '⌫',  danger: true, action: function () { runSourceOp('remove').then(function (b) { if (b && b.ok) showToast('Deleted', 'ok'); }); } },
        null,
        { label: 'Copy style',  action: function () { copyStyleFromTarget(); } },
        { label: 'Paste style', action: function () { pasteStyleToTarget(); } },
        null,
        { label: 'Wrap in <Box>', shortcut: '⌘G', action: function () { runSourceOp('wrap', { wrapperName: 'Box' }).then(function (b) { if (b && b.ok) showToast('Wrapped', 'ok'); }); } },
        null,
        { label: 'Bring to front', action: function () { adjustZIndex(+1); } },
        { label: 'Send to back',   action: function () { adjustZIndex(-1); } },
        null,
        { label: 'Go to source', action: function () { gotoSource(); } },
      ];
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        if (item === null) {
          var sep = document.createElement('div');
          sep.style.cssText = 'height:1px;background:var(--bw-line-subtle);margin:4px 0;';
          ctxMenuEl.appendChild(sep);
          continue;
        }
        (function (it) {
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;' +
            'padding:6px 10px;cursor:pointer;border-radius:4px;';
          if (it.danger) row.style.color = 'var(--bw-danger)';
          var lab = document.createElement('span'); lab.textContent = it.label;
          var sh = document.createElement('span');
          sh.textContent = it.shortcut || '';
          sh.style.cssText = 'color:var(--bw-fg-subtle);font-size:11px;';
          row.appendChild(lab); row.appendChild(sh);
          row.addEventListener('mouseenter', function () { row.style.background = it.danger ? 'var(--bw-danger-soft)' : 'var(--bw-bg-2)'; });
          row.addEventListener('mouseleave', function () { row.style.background = 'transparent'; });
          row.addEventListener('click', function (ev) {
            ev.stopPropagation();
            hideContextMenu();
            try { it.action(); } catch (e) { showToast((e && e.message) || 'error', 'err'); }
          });
          ctxMenuEl.appendChild(row);
        })(item);
      }
      document.body.appendChild(ctxMenuEl);
      // Clamp to viewport.
      var r = ctxMenuEl.getBoundingClientRect();
      var x = screenX;
      var y = screenY;
      if (x + r.width > window.innerWidth) x = window.innerWidth - r.width - 4;
      if (y + r.height > window.innerHeight) y = window.innerHeight - r.height - 4;
      ctxMenuEl.style.left = x + 'px';
      ctxMenuEl.style.top = y + 'px';
    }

    var clipboardStyle = null;
    function copyStyleFromTarget() {
      if (!tweakTarget) return;
      var cs = tweakTarget.element.ownerDocument.defaultView.getComputedStyle(tweakTarget.element);
      clipboardStyle = {};
      for (var i = 0; i < TWEAK_PROPS.length; i++) {
        clipboardStyle[TWEAK_PROPS[i].name] = cs[TWEAK_PROPS[i].name];
      }
      showToast('Style copied', 'ok');
    }
    async function pasteStyleToTarget() {
      if (!tweakTarget || !clipboardStyle) { showToast('Nothing to paste', 'err'); return; }
      // Apply inline + mirror into tweakTarget.current so the panel + Save
      // flow see the change.
      var diff = {};
      for (var k in clipboardStyle) {
        tweakTarget.element.style[k] = clipboardStyle[k];
        tweakTarget.current[k] = clipboardStyle[k];
        diff[k] = clipboardStyle[k];
      }
      renderPanel();
      schedulePanelCommit();
      showToast('Style pasted · press Save to persist', 'ok');
    }

    function adjustZIndex(direction) {
      if (!tweakTarget) return;
      var cs = tweakTarget.element.ownerDocument.defaultView.getComputedStyle(tweakTarget.element);
      var cur = parseInt(cs.zIndex, 10);
      if (isNaN(cur)) cur = 0;
      var next = direction > 0 ? Math.max(cur + 1, 1) : Math.min(cur - 1, -1);
      tweakTarget.element.style.zIndex = String(next);
      tweakTarget.current.zIndex = String(next);
      schedulePanelCommit();
    }

    function gotoSource() {
      if (!tweakTarget || !tweakTarget.info || !tweakTarget.info.loc) {
        showToast('No source location on this element', 'err');
        return;
      }
      // Copy loc to clipboard so the user can feed it to editors / chat.
      try {
        navigator.clipboard.writeText(tweakTarget.info.loc);
        showToast('Copied ' + tweakTarget.info.loc, 'ok');
      } catch (_) { showToast('loc: ' + tweakTarget.info.loc, 'ok'); }
    }

    function attachContextMenu(el) {
      function onCtx(e) {
        if (!tweakTarget || tweakTarget.element !== el) return;
        e.preventDefault();
        e.stopPropagation();
        // Translate iframe-local coords into parent screen coords.
        var iframe = null;
        try { iframe = el.ownerDocument.defaultView.frameElement; } catch (_) {}
        var ifr = iframe ? iframe.getBoundingClientRect() : { left: 0, top: 0 };
        showContextMenu(ifr.left + e.clientX * scale, ifr.top + e.clientY * scale);
      }
      el.addEventListener('contextmenu', onCtx);
      el.__bwCtxCleanup = function () {
        try { el.removeEventListener('contextmenu', onCtx); } catch (_) {}
      };
    }

    // Dblclick on a picked element enters inline text edit mode when the
    // element has no nested markup. Commit fires on Enter/blur; Esc aborts.
    // Reuses the 'replace-text' source-op so the change persists to JSX
    // identically whether driven from here or from chat (MCP tool).
    function attachInlineTextEdit(el) {
      function onDbl(e) {
        if (!tweakTarget || tweakTarget.element !== el) return;
        // Refuse elements with child markup — replace-text would refuse
        // server-side anyway; fail fast with a toast.
        var children = el.children;
        if (children && children.length > 0) {
          showToast('Can only edit text-only elements', 'err');
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        var original = el.innerText;
        var prevCE = el.getAttribute('contenteditable');
        var prevOutline = el.style.outline;
        el.setAttribute('contenteditable', 'true');
        el.style.outline = '2px solid var(--bw-accent, #F0389B)';
        el.focus();
        try {
          var range = el.ownerDocument.createRange();
          range.selectNodeContents(el);
          var sel = el.ownerDocument.defaultView.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        } catch (_) {}

        var committed = false;
        function cleanup() {
          el.removeEventListener('keydown', onKey);
          el.removeEventListener('blur', onBlur);
          if (prevCE === null) el.removeAttribute('contenteditable');
          else el.setAttribute('contenteditable', prevCE);
          el.style.outline = prevOutline;
        }
        function commit() {
          if (committed) return;
          committed = true;
          var next = el.innerText;
          cleanup();
          if (next === original) return;
          if (!tweakTarget || !tweakTarget.info || !tweakTarget.info.board) return;
          var hint = {
            loc: tweakTarget.info.loc || null,
            text: tweakTarget.info.loc ? null : original,
          };
          fetch('/__opendesignr/source-op', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              board: tweakTarget.info.board,
              op: 'replace-text',
              hint: hint,
              text: next,
            }),
          })
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (!j || !j.ok) {
                showToast('Text commit failed: ' + (j && j.reason || 'unknown'), 'err');
                // Revert DOM so the canvas matches the source.
                el.innerText = original;
              } else {
                showToast('Text updated', 'ok');
              }
            })
            .catch(function (err) {
              showToast('Network error: ' + err.message, 'err');
              el.innerText = original;
            });
        }
        function abort() {
          if (committed) return;
          committed = true;
          el.innerText = original;
          cleanup();
        }
        function onKey(ev) {
          if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); commit(); el.blur(); }
          else if (ev.key === 'Escape') { ev.preventDefault(); abort(); el.blur(); }
        }
        function onBlur() { commit(); }
        el.addEventListener('keydown', onKey);
        el.addEventListener('blur', onBlur);
      }
      el.addEventListener('dblclick', onDbl);
      el.__bwDblCleanup = function () {
        try { el.removeEventListener('dblclick', onDbl); } catch (_) {}
      };
    }

    function attachDragHandlers(el) {
      // Two-phase drag: "armed" on pointerdown, "dragging" only after the
      // pointer crosses a small movement threshold. Without this, the
      // pointerdown listener would stopPropagation on every click inside the
      // selected element — which means clicking a child to re-select it (or
      // clicking the parent to deselect) silently ate the event and the
      // doc-level selection handler never saw it. Figma has the same model.
      var armed = false;
      var dragging = false;
      var armedPointerId = null;
      var startX = 0, startY = 0, startDx = 0, startDy = 0;
      var prevCursor = el.style.cursor;
      el.style.cursor = 'move';
      var DRAG_THRESHOLD_SQ = 16; // 4px

      function onDown(e) {
        if (!tweakTarget || tweakTarget.element !== el) return;
        if (e.button !== 0) return;
        armed = true;
        dragging = false;
        armedPointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        startDx = tweakTarget.dx;
        startDy = tweakTarget.dy;
        // Do NOT preventDefault / stopPropagation here. If this ends up being
        // a click (pointer doesn't move), we want the click to bubble to the
        // doc-level selection handler so children can be re-selected and the
        // parent gets re-picked cleanly.
      }
      function onMove(e) {
        if (!tweakTarget) return;
        if (!dragging) {
          if (!armed || e.pointerId !== armedPointerId) return;
          var ddx = e.clientX - startX;
          var ddy = e.clientY - startY;
          if (ddx * ddx + ddy * ddy < DRAG_THRESHOLD_SQ) return;
          dragging = true;
          try { el.setPointerCapture(armedPointerId); } catch (_) {}
        }
        e.preventDefault();
        e.stopPropagation();
        // Iframe-local coordinates — already board-native.
        var rawDx = e.clientX - startX;
        var rawDy = e.clientY - startY;
        // Shift held → axis-lock to the dominant direction.
        if (e.shiftKey) {
          if (Math.abs(rawDx) >= Math.abs(rawDy)) rawDy = 0;
          else rawDx = 0;
        }
        // Snap against siblings + grid unless Alt is held (bypass).
        if (!e.altKey) {
          var elRect = el.getBoundingClientRect();
          var proposedRect = {
            left:   elRect.left   + (rawDx - (tweakTarget.dx - startDx)) * scale,
            right:  elRect.right  + (rawDx - (tweakTarget.dx - startDx)) * scale,
            top:    elRect.top    + (rawDy - (tweakTarget.dy - startDy)) * scale,
            bottom: elRect.bottom + (rawDy - (tweakTarget.dy - startDy)) * scale,
          };
          var snap = computeSnap(el, proposedRect, true);
          if (snap.dx !== 0) rawDx += snap.dx / scale;
          if (snap.dy !== 0) rawDy += snap.dy / scale;
          var postRect = {
            left:   elRect.left   + (rawDx - (tweakTarget.dx - startDx)) * scale,
            right:  elRect.right  + (rawDx - (tweakTarget.dx - startDx)) * scale,
            top:    elRect.top    + (rawDy - (tweakTarget.dy - startDy)) * scale,
            bottom: elRect.bottom + (rawDy - (tweakTarget.dy - startDy)) * scale,
          };
          drawSnapGuides(el, postRect, snap);
        } else {
          clearGuides();
        }
        tweakTarget.dx = startDx + rawDx;
        tweakTarget.dy = startDy + rawDy;
        applyTransformState();
        syncTranslateInputs();
      }
      function onUp(e) {
        if (!armed && !dragging) return;
        var wasDragging = dragging;
        armed = false;
        dragging = false;
        armedPointerId = null;
        clearGuides();
        if (wasDragging) {
          try { el.releasePointerCapture(e.pointerId); } catch (_) {}
          if (typeof window.__bwCommitHistory === 'function') window.__bwCommitHistory();
        }
      }

      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);

      el.__bwDragCleanup = function () {
        try {
          el.removeEventListener('pointerdown', onDown);
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onUp);
          el.removeEventListener('pointercancel', onUp);
          el.style.cursor = prevCursor;
        } catch (_) {}
      };
    }

    function syncTranslateInputs() {
      var t = tweakTarget;
      if (!t) return;
      var nx = Math.round(t.dx);
      var ny = Math.round(t.dy);
      if (t.xInput) t.xInput.value = String(nx);
      if (t.yInput) t.yInput.value = String(ny);
      if (t.xValSpan) t.xValSpan.textContent = String(nx);
      if (t.yValSpan) t.yValSpan.textContent = String(ny);
    }

    function syncRotInput() {
      var t = tweakTarget;
      if (!t) return;
      var r = Math.round(t.baseRot + t.drot);
      if (t.rotInput) t.rotInput.value = String(r);
      if (t.rotValSpan) t.rotValSpan.textContent = r + '°';
    }

    function syncSizeInputs() {
      var t = tweakTarget;
      if (!t) return;
      var sx = t.baseSx + t.dsx;
      var sy = t.baseSy + t.dsy;
      var w = Math.max(1, Math.round(t.baseW * sx));
      var h = Math.max(1, Math.round(t.baseH * sy));
      if (t.widthInput) t.widthInput.value = w + 'px';
      if (t.heightInput) t.heightInput.value = h + 'px';
    }
`;
