export const OVERVIEW_SELECTION_CORE_SCRIPT = String.raw`
    // --- Element-select tweaking: click any element in any board, get
    //     auto-inferred sliders for its visible styles. Changes apply to the
    //     live DOM; "Send to chat" packages the diff into a prompt so Claude
    //     can patch the JSX source. Keeps BOARD_CONTROLS as an advanced opt-in.
    var tweakTarget = null;   // { element, info, initial, current }
    // Figma-style multi-select. Primary = tweakTarget (gets the gizmo +
    // full prop sliders). Shift-clicks populate additionalPicks with
    // { element, info, outlineEl } — just an outline, no gizmo — and the
    // Save path turns the whole set into a batched patch-style call.
    var additionalPicks = [];
    var broadcastTimer = null;

    function stampSecondaryOutline(el) {
      if (!el) return null;
      var prev = el.getAttribute('data-bw-prev-outline');
      if (prev === null) {
        el.setAttribute('data-bw-prev-outline', el.style.outline || '');
        el.setAttribute('data-bw-prev-outline-offset', el.style.outlineOffset || '');
      }
      el.style.outline = '2px dashed rgba(0,47,167,0.9)';
      el.style.outlineOffset = '2px';
      return el;
    }
    function clearSecondaryOutline(el) {
      if (!el) return;
      try {
        var prev = el.getAttribute('data-bw-prev-outline');
        var offs = el.getAttribute('data-bw-prev-outline-offset');
        el.style.outline = prev || '';
        el.style.outlineOffset = offs || '';
        el.removeAttribute('data-bw-prev-outline');
        el.removeAttribute('data-bw-prev-outline-offset');
      } catch (_) {}
    }
    function clearAllSecondaries() {
      for (var i = 0; i < additionalPicks.length; i++) {
        clearSecondaryOutline(additionalPicks[i].element);
      }
      additionalPicks = [];
    }
    // Re-snapshot the tracked props from the DOM right before saving. The
    // drag path is supposed to mirror updates into t.current via
    // applyTransformState, but if anything bypasses that (direct style
    // writes, gizmo resize in a path we don't track, etc.) the diff would
    // miss changes. Inline style wins over computed style for transform —
    // it's the exact string we'd want to write back to JSX.
    function syncCurrentFromDom(t) {
      if (!t || !t.element || !t.current) return;
      var el = t.element;
      var view = el.ownerDocument && el.ownerDocument.defaultView;
      var cs = view && view.getComputedStyle ? view.getComputedStyle(el) : null;
      if (!cs) return;
      var inlineTx = el.style && el.style.transform;
      t.current.transform = (inlineTx && String(inlineTx).trim()) || cs.transform || 'none';
      if (el.style && el.style.width)  t.current.width  = el.style.width;
      if (el.style && el.style.height) t.current.height = el.style.height;
    }
    window.__bwSyncCurrentFromDom = syncCurrentFromDom;

    // Single source of truth for save. Called from:
    //   - panel Save button (doSave in panel-events.ts) — passes onStatus
    //   - deselect / selection-switch auto-save — no callback
    //   - Cmd+S shortcut via __bwTriggerSave
    // Captures tweakTarget + additionalPicks synchronously, does the diff,
    // fires patch-style fetch, surfaces result via showToast (and onStatus
    // when the panel is still mounted).
    function saveSelection(opts) {
      opts = opts || {};
      var via = opts.via || 'auto';
      var t = tweakTarget;
      if (!t) return Promise.resolve({ ok: false, reason: 'no target' });
      syncCurrentFromDom(t);
      var diff = {};
      var anyChange = false;
      for (var k in t.current) {
        if (String(t.current[k]) !== String(t.initial[k])) {
          diff[k] = String(t.current[k]);
          anyChange = true;
        }
      }
      try {
        console.info('[bw] save snapshot', {
          via: via,
          initial_tx: t.initial && t.initial.transform,
          current_tx: t.current && t.current.transform,
          diff: diff,
          anyChange: anyChange,
          instanceKey: buildInstanceKey(t),
          overrideInstance: !!t.overrideInstance,
          loc: t.info && t.info.loc,
          callerLoc: t.info && t.info.callerLoc,
        });
      } catch (_) {}
      if (!anyChange) {
        if (opts.onStatus) opts.onStatus('no changes to save', 'muted');
        return Promise.resolve({ ok: false, reason: 'no changes' });
      }
      var patches = [{
        hint: buildSaveHint(t),
        styles: diff,
        instanceKey: buildInstanceKey(t),
      }];
      for (var ap = 0; ap < additionalPicks.length; ap++) {
        var sec = additionalPicks[ap];
        patches.push({
          hint: buildSaveHint(sec),
          styles: diff,
          instanceKey: buildInstanceKey(sec),
        });
      }
      var board = t.info && t.info.board;
      try { console.info('[bw] save posting', { board: board, patches: patches }); } catch (_) {}
      if (opts.onStatus) opts.onStatus('saving…', 'muted');
      return fetch('/__boardwright/patch-style', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: board, patches: patches }),
      }).then(function (resp) {
        return resp.json().then(function (body) { return { status: resp.status, body: body }; });
      }).then(function (r) {
        var body = r.body || {};
        try { console.info('[bw] save response', { status: r.status, body: body }); } catch (_) {}
        if (body.ok) {
          var savedFile = body.file || null;
          window.__bwLastSavedFile = savedFile;
          window.__bwLastSavedAt = Date.now();
          if (typeof window.__bwHistoryResetCursor === 'function') {
            try { window.__bwHistoryResetCursor(savedFile); } catch (_) {}
          }
          try {
            showToast('✓ Saved · ' + (savedFile || ''), 'ok', {
              actionLabel: 'Undo',
              onAction: function () {
                if (typeof window.__bwRevertLastSavedFile === 'function') {
                  window.__bwRevertLastSavedFile();
                }
              },
            });
          } catch (_) {}
          if (opts.onStatus) opts.onStatus('✓ saved to ' + (savedFile || ''), 'ok');
        } else {
          var reason = body.reason || 'save failed';
          try { showToast('✗ ' + reason, 'err'); } catch (_) {}
          if (opts.onStatus) opts.onStatus('✗ ' + reason, 'err');
        }
        return body;
      }).catch(function (e) {
        var msg = (e && e.message) || 'network error';
        try { console.warn('[bw] save network error', e); } catch (_) {}
        try { showToast('✗ ' + msg, 'err'); } catch (_) {}
        if (opts.onStatus) opts.onStatus('✗ ' + msg, 'err');
        return { ok: false, reason: msg };
      });
    }
    function autoSaveCurrent() { saveSelection({ via: 'auto' }); }
    window.__bwSaveSelection = saveSelection;

    function clearSelection() {
      if (tweakTarget) {
        // Auto-save any pending diffs BEFORE we tear down tweakTarget.
        try { autoSaveCurrent(); } catch (_) {}
        try { if (typeof tweakTarget.element.__bwDragCleanup === 'function') tweakTarget.element.__bwDragCleanup(); } catch (_) {}
        try { if (typeof tweakTarget.element.__bwCtxCleanup === 'function') tweakTarget.element.__bwCtxCleanup(); } catch (_) {}
        try { if (typeof tweakTarget.element.__bwDblCleanup === 'function') tweakTarget.element.__bwDblCleanup(); } catch (_) {}
      }
      clearAllSecondaries();
      tweakTarget = null;
      try { destroyGizmo(); } catch (_) {}
      try { if (window.__bwTweak) window.__bwTweak.clearPin(); } catch (_) {}
      try { renderPanel(); } catch (_) {}
      broadcastSelection();
    }

    function currentSelectionPayload() {
      var items = [];
      if (tweakTarget) {
        var _saveHint = buildSaveHint(tweakTarget);
        items.push({
          loc: tweakTarget.info && tweakTarget.info.loc || null,
          callerLoc: tweakTarget.info && tweakTarget.info.callerLoc || null,
          sharedComponent: !!(tweakTarget.info && tweakTarget.info.sharedComponent),
          sharedComponentFile: tweakTarget.info && tweakTarget.info.sharedComponentFile || null,
          overrideInstance: !!tweakTarget.overrideInstance,
          instanceKey: buildInstanceKey(tweakTarget),
          instanceLoc: tweakTarget.info && tweakTarget.info.instanceLoc || null,
          saveHint: _saveHint,
          text: tweakTarget.info && tweakTarget.info.text || null,
          tag: tweakTarget.info && tweakTarget.info.tag || null,
          rect: tweakTarget.info && tweakTarget.info.rect || null,
          styles: tweakTarget.info && tweakTarget.info.styles || null,
        });
      }
      for (var i = 0; i < additionalPicks.length; i++) {
        var p = additionalPicks[i];
        var _saveHintP = buildSaveHint({ info: p.info, overrideInstance: p.overrideInstance, element: p.element });
        items.push({
          loc: p.info && p.info.loc || null,
          callerLoc: p.info && p.info.callerLoc || null,
          sharedComponent: !!(p.info && p.info.sharedComponent),
          sharedComponentFile: p.info && p.info.sharedComponentFile || null,
          overrideInstance: !!p.overrideInstance,
          instanceKey: buildInstanceKey({ info: p.info, overrideInstance: p.overrideInstance, element: p.element }),
          instanceLoc: p.info && p.info.instanceLoc || null,
          saveHint: _saveHintP,
          text: p.info && p.info.text || null,
          tag: p.info && p.info.tag || null,
          rect: p.info && p.info.rect || null,
          styles: p.info && p.info.styles || null,
        });
      }
      return {
        board: tweakTarget && tweakTarget.info ? tweakTarget.info.board : null,
        items: items,
      };
    }

    // Debounced POST so a user dragging across many elements doesn't
    // flood the server, but the MCP "get_current_selection" tool still
    // sees the final state promptly.
    function broadcastSelection() {
      // Align/distribute toolbar tracks the same state — toggle it whenever
      // the selection changes, independent of the debounced POST below.
      try { updateAlignToolbarVisibility(); } catch (_) {}
      try { if (window.__bwLayersRefresh) window.__bwLayersRefresh(); } catch (_) {}
      if (broadcastTimer) clearTimeout(broadcastTimer);
      broadcastTimer = setTimeout(function () {
        broadcastTimer = null;
        try {
          fetch('/__boardwright/selection', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(currentSelectionPayload()),
          }).catch(function () { /* best-effort; no user-visible error */ });
        } catch (_) {}
      }, 120);
    }

    function pickButton() {
      var b = document.createElement('button');
      b.textContent = tweakTarget ? 'Pick different element' : 'Pick element to tweak';
      b.style.cssText =
        'width:100%;padding:10px 14px;background:var(--bw-accent);color:#fff;border:0;' +
        'border-radius:var(--bw-r-md);font-weight:600;font-size:13px;cursor:pointer;' +
        'box-shadow:0 1px 0 rgba(255,255,255,0.18) inset, 0 6px 18px rgba(0,47,167,0.22);' +
        'font-family:var(--bw-font-sans);margin-bottom:12px;letter-spacing:0.1px;' +
        'transition:background var(--bw-dur-fast) var(--bw-ease);';
      b.onmouseenter = function () { b.style.background = 'var(--bw-accent-hover)'; };
      b.onmouseleave = function () { b.style.background = 'var(--bw-accent)'; };
      b.addEventListener('click', function () {
        if (!window.__bwTweak) {
          alert('Selection engine not ready — reload the page.');
          return;
        }
        window.__bwTweak.enter(onElementPicked);
      });
      return b;
    }

    function parseLen(v) {
      if (v == null) return null;
      var m = String(v).match(/^(-?\d+(?:\.\d+)?)(px|em|rem|%)?$/);
      return m ? { num: Number(m[1]), unit: m[2] || '' } : null;
    }
    function rgbToHex(rgb) {
      if (!rgb) return '#000000';
      if (rgb.charAt(0) === '#') return rgb;
      var m = rgb.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (!m) return '#000000';
      function h(n) { var s = Number(n).toString(16); return s.length === 1 ? '0' + s : s; }
      return '#' + h(m[1]) + h(m[2]) + h(m[3]);
    }

    // Canonical prop definitions — type + default range for sliders.
    // Flat prop registry — each row in the inspector reads from / writes to
    // a computed style key. INSPECTOR_SECTIONS below groups these into the
    // Figma-style Fill / Stroke / Typography / Effects / Layout panels; the
    // flat list here stays as the source of truth for "initial" snapshotting
    // so undo/redo cover every tweakable attribute.
    var TWEAK_PROPS = [
      // Typography
      { name: 'fontSize',       kind: 'len',   min: 8,  max: 200, step: 1 },
      { name: 'fontWeight',     kind: 'num',   min: 100, max: 900, step: 100 },
      { name: 'lineHeight',     kind: 'num',   min: 0.8, max: 3,   step: 0.05 },
      { name: 'letterSpacing',  kind: 'len',   min: -5, max: 20,  step: 0.1 },
      { name: 'textAlign',      kind: 'select', options: ['left', 'center', 'right', 'justify'] },
      { name: 'textDecoration', kind: 'select', options: ['none', 'underline', 'line-through'] },
      { name: 'textTransform',  kind: 'select', options: ['none', 'uppercase', 'lowercase', 'capitalize'] },
      { name: 'fontFamily',     kind: 'text' },
      // Fill
      { name: 'color',           kind: 'color' },
      { name: 'backgroundColor', kind: 'color' },
      { name: 'opacity',        kind: 'num',   min: 0,  max: 1,   step: 0.02 },
      // Stroke
      { name: 'borderWidth',    kind: 'len',   min: 0,  max: 40,  step: 1 },
      { name: 'borderColor',    kind: 'color' },
      { name: 'borderStyle',    kind: 'select', options: ['none', 'solid', 'dashed', 'dotted', 'double'] },
      // Radius
      { name: 'borderRadius',   kind: 'len',   min: 0,  max: 200, step: 1 },
      { name: 'borderTopLeftRadius',     kind: 'len', min: 0, max: 200, step: 1 },
      { name: 'borderTopRightRadius',    kind: 'len', min: 0, max: 200, step: 1 },
      { name: 'borderBottomLeftRadius',  kind: 'len', min: 0, max: 200, step: 1 },
      { name: 'borderBottomRightRadius', kind: 'len', min: 0, max: 200, step: 1 },
      // Layout
      { name: 'padding',        kind: 'text' },
      { name: 'margin',         kind: 'text' },
      { name: 'width',          kind: 'text' },
      { name: 'height',         kind: 'text' },
      // Auto-layout (flex)
      { name: 'display',        kind: 'select', options: ['', 'flex', 'inline-flex', 'grid', 'block', 'inline-block', 'none'] },
      { name: 'flexDirection',  kind: 'select', options: ['row', 'row-reverse', 'column', 'column-reverse'] },
      { name: 'flexWrap',       kind: 'select', options: ['nowrap', 'wrap', 'wrap-reverse'] },
      { name: 'gap',            kind: 'len',   min: 0, max: 200, step: 1 },
      { name: 'justifyContent', kind: 'select', options: ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'] },
      { name: 'alignItems',     kind: 'select', options: ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'] },
      // Effects
      { name: 'boxShadow',      kind: 'text' },
      { name: 'filter',         kind: 'text' },
      { name: 'backdropFilter', kind: 'text' },
    ];

    // INSPECTOR_SECTIONS groups props into collapsible panels matching
    // Figma's right-panel layout. Each section may declare an 'extras'
    // function that injects richer widgets (token pickers, 4-corner radius
    // split, shadow stack builder) ahead of the default row stack.
    var INSPECTOR_SECTIONS = [
      { id: 'layout',     title: 'Layout',     props: ['width', 'height', 'padding', 'margin'] },
      { id: 'autolayout', title: 'Auto Layout', props: ['display', 'flexDirection', 'flexWrap', 'gap', 'justifyContent', 'alignItems'] },
      { id: 'fill',       title: 'Fill',       props: ['backgroundColor', 'color', 'opacity'] },
      { id: 'stroke',     title: 'Stroke',     props: ['borderWidth', 'borderColor', 'borderStyle'] },
      { id: 'radius',     title: 'Radius',     props: ['borderRadius'] },
      { id: 'typography', title: 'Typography', props: ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textAlign', 'textDecoration', 'textTransform', 'fontFamily'] },
      { id: 'effects',    title: 'Effects',    props: ['boxShadow', 'filter', 'backdropFilter'] },
    ];

    function parseTransform(t) {
      var tx = 0, ty = 0, rot = 0, sx = 1, sy = 1;
      var rest = [];
      if (!t || t === 'none') return { tx: 0, ty: 0, rot: 0, sx: 1, sy: 1, rest: '' };
      var matches = String(t).matchAll(/([a-zA-Z]+[a-zA-Z0-9]*)\(([^)]*)\)/g);
      var arr = Array.from(matches);
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        var fn = m[1].toLowerCase();
        var args = m[2].split(',').map(function (s) { return s.trim(); });
        if (fn === 'translate') {
          tx = parseFloat(args[0]) || 0;
          ty = args.length > 1 ? (parseFloat(args[1]) || 0) : 0;
        } else if (fn === 'translatex') {
          tx = parseFloat(args[0]) || 0;
        } else if (fn === 'translatey') {
          ty = parseFloat(args[0]) || 0;
        } else if (fn === 'translate3d') {
          tx = parseFloat(args[0]) || 0;
          ty = parseFloat(args[1]) || 0;
        } else if (fn === 'rotate' || fn === 'rotatez') {
          var raw = args[0] || '';
          var num = parseFloat(raw) || 0;
          if (raw.indexOf('rad') !== -1) num = num * 180 / Math.PI;
          rot = num;
        } else if (fn === 'scale') {
          sx = parseFloat(args[0]);
          if (isNaN(sx)) sx = 1;
          sy = args.length > 1 ? parseFloat(args[1]) : sx;
          if (isNaN(sy)) sy = sx;
        } else if (fn === 'scalex') {
          sx = parseFloat(args[0]) || 1;
        } else if (fn === 'scaley') {
          sy = parseFloat(args[0]) || 1;
        } else if (fn === 'matrix' && args.length === 6) {
          var a = parseFloat(args[0]) || 1;
          var b = parseFloat(args[1]) || 0;
          var d = parseFloat(args[3]) || 1;
          tx = parseFloat(args[4]) || 0;
          ty = parseFloat(args[5]) || 0;
          rot = Math.atan2(b, a) * 180 / Math.PI;
          sx = Math.sqrt(a * a + b * b) || 1;
          sy = d;
        } else {
          rest.push(m[0]);
        }
      }
      return { tx: tx, ty: ty, rot: rot, sx: sx, sy: sy, rest: rest.join(' ') };
    }

    function composeTransform(tx, ty, rot, sx, sy, rest) {
      var parts = [];
      if (tx !== 0 || ty !== 0) parts.push('translate(' + tx + 'px, ' + ty + 'px)');
      if (rot !== 0) parts.push('rotate(' + rot + 'deg)');
      if (sx !== 1 || sy !== 1) {
        if (Math.abs(sx - sy) < 0.001) parts.push('scale(' + sx + ')');
        else parts.push('scale(' + sx + ', ' + sy + ')');
      }
      if (rest) parts.push(rest);
      return parts.join(' ');
    }

    function onElementPicked(picked) {
      // Shift-click extends the current selection without tearing down the
      // primary gizmo. Works only after a primary has been picked; if the
      // first click is Shift-click, treat it as a normal pick.
      if (picked && picked.shiftKey && tweakTarget) {
        var secondEl = picked.element;
        // Toggle: Shift-clicking an already-selected secondary removes it.
        for (var i = 0; i < additionalPicks.length; i++) {
          if (additionalPicks[i].element === secondEl) {
            clearSecondaryOutline(secondEl);
            additionalPicks.splice(i, 1);
            broadcastSelection();
            // Keep picking mode alive so the user can continue adding.
            if (window.__bwTweak && !window.__bwTweak.isActive()) {
              window.__bwTweak.enter(onElementPicked);
            }
            return;
          }
        }
        // Skip clicks that re-pick the primary.
        if (tweakTarget.element === secondEl) {
          if (window.__bwTweak && !window.__bwTweak.isActive()) {
            window.__bwTweak.enter(onElementPicked);
          }
          return;
        }
        stampSecondaryOutline(secondEl);
        additionalPicks.push({
          element: secondEl,
          info: picked.info,
          overrideInstance: !!(picked.info && (
            (picked.info.sharedComponent && picked.info.callerLoc) ||
            (picked.info.repeatedInstance && picked.info.instanceKey != null && picked.info.instanceKey !== '')
          )),
        });
        broadcastSelection();
        // Keep picker open for further shift-clicks.
        if (window.__bwTweak && !window.__bwTweak.isActive()) {
          window.__bwTweak.enter(onElementPicked);
        }
        return;
      }
      // Non-shift click: reset secondary selection before establishing a
      // new primary. Also clears any previous primary's outline setup
      // (if it was re-promoted from secondary).
      // Auto-save any pending diffs on the outgoing primary before we
      // overwrite it. autoSaveCurrent captures tweakTarget synchronously;
      // safe to fire-and-forget even though we reassign tweakTarget below.
      if (tweakTarget && tweakTarget.element !== picked.element) {
        try { autoSaveCurrent(); } catch (_) {}
        try { if (typeof tweakTarget.element.__bwDragCleanup === 'function') tweakTarget.element.__bwDragCleanup(); } catch (_) {}
        try { if (typeof tweakTarget.element.__bwCtxCleanup === 'function') tweakTarget.element.__bwCtxCleanup(); } catch (_) {}
        try { if (typeof tweakTarget.element.__bwDblCleanup === 'function') tweakTarget.element.__bwDblCleanup(); } catch (_) {}
      }
      clearAllSecondaries();
      var el = picked.element;
      var cs = el.ownerDocument.defaultView.getComputedStyle(el);
      var initial = {};
      for (var i = 0; i < TWEAK_PROPS.length; i++) {
        initial[TWEAK_PROPS[i].name] = cs[TWEAK_PROPS[i].name];
      }
      initial.transform = cs.transform;
      initial.background = cs.background;
      var parsed = parseTransform(cs.transform);
      var elRect = el.getBoundingClientRect();
      // Width/height at the moment of pick. Prefer inline style numeric if
      // present, otherwise fall back to computed rect.
      var initW = parseFloat(el.style.width) || elRect.width;
      var initH = parseFloat(el.style.height) || elRect.height;
      initial.width = initW + 'px';
      initial.height = initH + 'px';

      // Drop chat-ui's iframe-local pinned overlay — we're drawing a proper
      // screen-space gizmo in the overview doc instead.
      if (window.__bwTweak) window.__bwTweak.clearPin();

      tweakTarget = {
        element: el,
        info: picked.info,
        // Default to per-instance override whenever isolation is possible:
        //   - shared component with a caller loc in the board entry, OR
        //   - repeated (.map) instance with a runtime fiber.key we can use
        //     to write a conditional spread keyed on that value.
        // Matches the "I tweaked one and they all changed" expectation.
        overrideInstance: !!(picked.info && (
          (picked.info.sharedComponent && picked.info.callerLoc) ||
          (picked.info.repeatedInstance && picked.info.instanceKey != null && picked.info.instanceKey !== '')
        )),
        initial: initial,
        current: Object.assign({}, initial),
        dx: 0,
        dy: 0,
        drot: 0,
        dsx: 0,
        dsy: 0,
        baseTx: parsed.tx,
        baseTy: parsed.ty,
        baseRot: parsed.rot,
        baseSx: parsed.sx,
        baseSy: parsed.sy,
        baseRest: parsed.rest,
        baseW: initW,
        baseH: initH,
        xInput: null,
        yInput: null,
        xValSpan: null,
        yValSpan: null,
        rotInput: null,
        rotValSpan: null,
        widthInput: null,
        heightInput: null,
      };
      attachDragHandlers(el);
      attachContextMenu(el);
      attachInlineTextEdit(el);
      mountGizmo();
      renderPanel();
      if (!panel.classList.contains('open')) { panel.classList.add('open'); syncPanelState(); }
      if (typeof window.__bwResetHistory === 'function') window.__bwResetHistory();
      broadcastSelection();
    }

    function applyTransformState() {
      var t = tweakTarget;
      if (!t) return;
      var tx = t.baseTx + t.dx;
      var ty = t.baseTy + t.dy;
      var rot = t.baseRot + t.drot;
      var sx = t.baseSx + t.dsx;
      var sy = t.baseSy + t.dsy;
      var composed = composeTransform(tx, ty, rot, sx, sy, t.baseRest);
      t.element.style.transform = composed;
      t.current.transform = composed || 'none';
    }

    window.__bwOnElementPicked = onElementPicked;
    window.__bwClearSelection = clearSelection;
    window.__bwHasSelection = function () { return !!tweakTarget || additionalPicks.length > 0; };
    // Point Cmd+S / command-palette at the unified saver. panel-events.ts
    // reassigns this to its own doSave (with saveStatus updates) when the
    // panel is mounted; this registration is the panel-less fallback so
    // Cmd+S works on a target that has no open Controls panel.
    window.__bwTriggerSave = function () { return saveSelection({ via: 'trigger' }); };

`;
