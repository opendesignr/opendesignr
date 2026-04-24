export const OVERVIEW_COMMAND_PALETTE_SCRIPT = String.raw`
    // ---- Command palette (Cmd+K) ----------------------------------------
    // A VSCode-style overlay with fuzzy-filtered actions. Each action is a
    // plain { label, hint, run } record; new verbs land here by appending to
    // COMMANDS. Keyboard-only: Esc closes, ↑/↓ moves, Enter runs.
    var paletteEl = null;
    var paletteInput = null;
    var paletteListEl = null;
    var paletteIndex = 0;
    var paletteFiltered = [];
    function buildCommands() {
      var cmds = [];
      cmds.push({ label: 'Fit all', hint: 'viewport', run: function () { fit(); } });
      cmds.push({ label: 'Zoom in', hint: 'viewport', run: function () { zoomAt(window.innerWidth/2, window.innerHeight/2, 1.2); } });
      cmds.push({ label: 'Zoom out', hint: 'viewport', run: function () { zoomAt(window.innerWidth/2, window.innerHeight/2, 1/1.2); } });
      cmds.push({ label: 'Open Layers', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('layers'); syncPanelState(); } });
      cmds.push({ label: 'Open Components', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('components'); syncPanelState(); } });
      cmds.push({ label: 'Open Variables', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('variables'); syncPanelState(); } });
      cmds.push({ label: 'Open Assets', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('assets'); syncPanelState(); } });
      cmds.push({ label: 'Open Controls', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('controls'); syncPanelState(); } });
      cmds.push({ label: 'Open History', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('history'); syncPanelState(); } });
      cmds.push({ label: 'Undo last saved file', hint: 'history', run: function () {
        if (typeof window.__bwRevertLastSavedFile === 'function') window.__bwRevertLastSavedFile();
      }});
      cmds.push({ label: 'Redo last revert', hint: 'history', run: function () {
        if (typeof window.__bwRedoLastRevert === 'function') window.__bwRedoLastRevert();
      }});
      if (tweakTarget) {
        cmds.push({ label: 'Duplicate selection', hint: 'edit', run: function () {
          runSourceOp('duplicate').then(function (b) { if (b && b.ok) showToast('Duplicated', 'ok'); });
        }});
        cmds.push({ label: 'Delete selection', hint: 'edit', run: function () {
          runSourceOp('remove').then(function (b) { if (b && b.ok) showToast('Deleted', 'ok'); });
        }});
        cmds.push({ label: 'Wrap in <Box>', hint: 'edit', run: function () {
          runSourceOp('wrap', { wrapperName: 'Box' }).then(function (b) { if (b && b.ok) showToast('Wrapped', 'ok'); });
        }});
        cmds.push({ label: 'Copy style', hint: 'edit', run: function () { copyStyleFromTarget(); } });
        cmds.push({ label: 'Paste style', hint: 'edit', run: function () { pasteStyleToTarget(); } });
        cmds.push({ label: 'Bring to front', hint: 'order', run: function () { adjustZIndex(+1); } });
        cmds.push({ label: 'Send to back', hint: 'order', run: function () { adjustZIndex(-1); } });
        cmds.push({ label: 'Go to source', hint: 'edit', run: function () { gotoSource(); } });
        if (additionalPicks && additionalPicks.length > 0) {
          cmds.push({ label: 'Align left', hint: 'align', run: function () { alignSelection('left'); } });
          cmds.push({ label: 'Align center', hint: 'align', run: function () { alignSelection('center'); } });
          cmds.push({ label: 'Align right', hint: 'align', run: function () { alignSelection('right'); } });
          cmds.push({ label: 'Align top', hint: 'align', run: function () { alignSelection('top'); } });
          cmds.push({ label: 'Align middle', hint: 'align', run: function () { alignSelection('middle'); } });
          cmds.push({ label: 'Align bottom', hint: 'align', run: function () { alignSelection('bottom'); } });
          cmds.push({ label: 'Distribute horizontally', hint: 'align', run: function () { distributeSelection('horizontal'); } });
          cmds.push({ label: 'Distribute vertically', hint: 'align', run: function () { distributeSelection('vertical'); } });
        }
      }
      return cmds;
    }
    function fuzzyMatch(haystack, needle) {
      if (!needle) return true;
      var h = String(haystack).toLowerCase();
      var n = String(needle).toLowerCase();
      if (h.indexOf(n) !== -1) return true;
      var hi = 0;
      for (var i = 0; i < n.length; i++) {
        var c = n[i];
        var at = h.indexOf(c, hi);
        if (at === -1) return false;
        hi = at + 1;
      }
      return true;
    }
    function renderPaletteList() {
      if (!paletteListEl) return;
      paletteListEl.replaceChildren();
      if (paletteFiltered.length === 0) {
        var empty = document.createElement('div');
        empty.style.cssText = 'padding:10px;color:var(--bw-fg-subtle);font-size:12px;font-style:italic;';
        empty.textContent = 'No commands match';
        paletteListEl.appendChild(empty);
        return;
      }
      for (var i = 0; i < paletteFiltered.length; i++) {
        (function (cmd, idx) {
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;' +
            'padding:6px 10px;cursor:pointer;font-size:13px;' +
            (idx === paletteIndex ? 'background:var(--bw-accent-soft);color:var(--bw-accent);' : 'color:var(--bw-fg);');
          var lab = document.createElement('span');
          lab.textContent = cmd.label;
          var hint = document.createElement('span');
          hint.textContent = cmd.hint || '';
          hint.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);text-transform:uppercase;letter-spacing:0.5px;';
          row.appendChild(lab);
          row.appendChild(hint);
          row.addEventListener('mouseenter', function () {
            paletteIndex = idx;
            renderPaletteList();
          });
          row.addEventListener('mousedown', function (e) {
            e.preventDefault();
            runPaletteItem(idx);
          });
          paletteListEl.appendChild(row);
        })(paletteFiltered[i], i);
      }
    }
    function filterPalette() {
      var all = buildCommands();
      var q = paletteInput ? paletteInput.value : '';
      paletteFiltered = all.filter(function (c) { return fuzzyMatch(c.label + ' ' + (c.hint || ''), q); });
      paletteIndex = 0;
      renderPaletteList();
    }
    function openCommandPalette() {
      if (!paletteEl) {
        paletteEl = document.createElement('div');
        paletteEl.style.cssText = 'position:fixed;inset:0;background:rgba(12,10,8,0.45);z-index:200;' +
          'display:flex;align-items:flex-start;justify-content:center;padding-top:12vh;';
        var box = document.createElement('div');
        box.style.cssText = 'width:min(560px, 90vw);background:var(--bw-bg-1, #fff);border:1px solid var(--bw-line);' +
          'border-radius:10px;box-shadow:0 24px 64px rgba(0,0,0,0.25);overflow:hidden;' +
          'display:flex;flex-direction:column;';
        paletteInput = document.createElement('input');
        paletteInput.type = 'text';
        paletteInput.placeholder = 'Type a command…';
        paletteInput.style.cssText = 'padding:12px 14px;border:0;border-bottom:1px solid var(--bw-line);' +
          'outline:none;font-size:14px;background:transparent;color:var(--bw-fg);';
        box.appendChild(paletteInput);
        paletteListEl = document.createElement('div');
        paletteListEl.style.cssText = 'max-height:50vh;overflow:auto;';
        box.appendChild(paletteListEl);
        paletteEl.appendChild(box);
        paletteEl.addEventListener('mousedown', function (e) {
          if (e.target === paletteEl) closeCommandPalette();
        });
        paletteInput.addEventListener('input', filterPalette);
        paletteInput.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); paletteIndex = Math.min(paletteFiltered.length - 1, paletteIndex + 1); renderPaletteList(); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); paletteIndex = Math.max(0, paletteIndex - 1); renderPaletteList(); }
          else if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(paletteIndex); }
        });
      }
      document.body.appendChild(paletteEl);
      paletteInput.value = '';
      filterPalette();
      paletteInput.focus();
    }
    function closeCommandPalette() {
      if (paletteEl && paletteEl.parentNode) paletteEl.parentNode.removeChild(paletteEl);
    }
    function runPaletteItem(idx) {
      var c = paletteFiltered[idx];
      if (!c) return;
      closeCommandPalette();
      try { c.run(); } catch (err) { showToast('Command failed: ' + (err && err.message || err), 'err'); }
    }

    document.addEventListener('keydown', function (e) {
      var a = document.activeElement;
      var inField = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
      var mod = e.metaKey || e.ctrlKey;

      // --- A — open the Assets panel (no modifier, not in a field)
      if (!inField && !mod && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        var isOpen = panel.classList.contains('open');
        if (isOpen && activePane === 'assets') {
          panel.classList.remove('open');
        } else {
          panel.classList.add('open');
          activatePane('assets');
        }
        syncPanelState();
        return;
      }

      // --- Cmd+K — command palette
      if (mod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        openCommandPalette();
        return;
      }
      // --- Cmd+Z / Cmd+Shift+Z
      //   * with an active tweak selection: session-level undo/redo on the
      //     in-memory gizmo history (pre-save, untouched behavior)
      //   * without a tweak: Cmd+Z = file undo (revert last saved file),
      //     Cmd+Shift+Z = file redo (re-apply the most recent revert)
      if (!inField && mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (tweakTarget) {
          e.shiftKey ? doRedo() : doUndo();
        } else if (e.shiftKey) {
          if (typeof window.__bwRedoLastRevert === 'function' &&
              typeof window.__bwHasRedo === 'function' &&
              window.__bwHasRedo()) {
            window.__bwRedoLastRevert();
          }
        } else if (typeof window.__bwRevertLastSavedFile === 'function') {
          window.__bwRevertLastSavedFile();
        }
        return;
      }
      // --- Cmd+Y — file-level redo (always, regardless of tweak state)
      if (!inField && mod && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        if (typeof window.__bwRedoLastRevert === 'function') window.__bwRedoLastRevert();
        return;
      }
      // --- Cmd+S — save the current tweak
      if (!inField && mod && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        if (tweakTarget && typeof window.__bwTriggerSave === 'function') {
          window.__bwTriggerSave();
        }
        return;
      }
      // --- Cmd+0 / Shift+1 — fit all boards
      if (!inField && ((mod && e.key === '0') || (e.shiftKey && e.key === '1'))) {
        e.preventDefault();
        fit();
        return;
      }
      // --- Cmd+= / Cmd+- — zoom in / out at viewport center
      if (!inField && mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1.2);
        return;
      }
      if (!inField && mod && e.key === '-') {
        e.preventDefault();
        zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1 / 1.2);
        return;
      }
      // --- Space — hold for pan mode
      if (!inField && e.code === 'Space' && !spaceHeld && !e.repeat) {
        spaceHeld = true;
        setPanOverride(true);
        if (window.__bwSetTemporaryHand) window.__bwSetTemporaryHand(true);
        e.preventDefault();
        return;
      }

      if (!inField && e.key === 'Escape') {
        if (window.__bwClearSelection && window.__bwHasSelection && window.__bwHasSelection()) {
          e.preventDefault();
          window.__bwClearSelection();
        }
        return;
      }

      // --- Delete / Backspace — remove picked element from JSX
      if (!inField && tweakTarget && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        runSourceOp('remove').then(function (body) {
          if (body && body.ok) showToast('Deleted · ' + body.file, 'ok');
          else if (body) showToast(body.reason || 'delete failed', 'err');
        });
        return;
      }

      // --- Cmd+D — duplicate picked element as a following sibling
      if (!inField && tweakTarget && mod && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        runSourceOp('duplicate').then(function (body) {
          if (body && body.ok) showToast('Duplicated', 'ok');
          else if (body) showToast(body.reason || 'duplicate failed', 'err');
        });
        return;
      }

      // --- Cmd+C — read element's JSX snippet into the in-memory clipboard
      if (!inField && tweakTarget && mod && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        runSourceOp('read').then(function (body) {
          if (body && body.ok && body.snippet) {
            clipboardSnippet = body.snippet;
            showToast('Copied (' + body.snippet.length + ' chars)', 'ok');
          } else if (body) {
            showToast(body.reason || 'copy failed', 'err');
          }
        });
        return;
      }

      // --- Cmd+V — paste clipboard snippet as a sibling after picked element
      if (!inField && tweakTarget && mod && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        if (!clipboardSnippet) { showToast('Clipboard is empty', 'err'); return; }
        runSourceOp('paste', { snippet: clipboardSnippet }).then(function (body) {
          if (body && body.ok) showToast('Pasted', 'ok');
          else if (body) showToast(body.reason || 'paste failed', 'err');
        });
        return;
      }

      // --- Cmd+G — wrap picked element in <Box>
      if (!inField && tweakTarget && mod && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        runSourceOp('wrap', { wrapperName: 'Box' }).then(function (body) {
          if (body && body.ok) showToast('Grouped in <Box>', 'ok');
          else if (body) showToast(body.reason || 'group failed', 'err');
        });
        return;
      }

      // --- Arrow nudge (tweak required, no mod keys for cmd/ctrl to avoid
      //     conflicting with browser history navigation).
      if (!tweakTarget || inField || mod) return;
      var step = e.shiftKey ? 10 : 1;
      var ddx = 0, ddy = 0;
      if (e.key === 'ArrowLeft') ddx = -step;
      else if (e.key === 'ArrowRight') ddx = step;
      else if (e.key === 'ArrowUp') ddy = -step;
      else if (e.key === 'ArrowDown') ddy = step;
      else return;
      e.preventDefault();
      tweakTarget.dx += ddx;
      tweakTarget.dy += ddy;
      applyTransformState();
      syncTranslateInputs();
      commitHistory();
    });

    document.addEventListener('keyup', function (e) {
      if (e.code === 'Space' && spaceHeld) {
        spaceHeld = false;
        setPanOverride(false);
        if (window.__bwSetTemporaryHand) window.__bwSetTemporaryHand(false);
      }
    });

`;
