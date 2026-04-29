export const CHAT_SELECTION_SCRIPT = String.raw`
  // --------------------------------------------------------------------
  // Element select mode — press S, hover draws an inspect-element style
  // overlay (semi-transparent fill + tag/size label), click attaches the
  // element to the pending chat message and pins a persistent overlay on
  // the canvas until the attachment is dismissed.
  // --------------------------------------------------------------------
  var selectBanner = null;
  var hoverOverlays = {};   // docId -> overlay div (reused across mousemoves)
  var pinnedOverlay = null; // DOM element marking the currently-attached target
  var attachedListeners = [];

  function showSelectBanner() {
    if (selectBanner) return;
    selectBanner = el('div',
      'position:fixed;top:14px;left:50%;transform:translateX(-50%);' +
      'background:var(--bw-accent);color:#fff;' +
      'padding:8px 16px;border-radius:var(--bw-r-full);z-index:2147483646;' +
      'font:600 11.5px var(--bw-font-sans);' +
      'letter-spacing:0.3px;box-shadow:0 8px 22px rgba(0,47,167,0.30),0 0 0 1px rgba(12,10,8,0.08);' +
      'pointer-events:none;'
    );
    selectBanner.textContent = 'Select mode — click an element · Esc to cancel';
    document.body.appendChild(selectBanner);
  }
  function hideSelectBanner() {
    if (selectBanner) { selectBanner.remove(); selectBanner = null; }
  }

  function docKey(doc) {
    if (!doc.__bwDocKey) doc.__bwDocKey = 'd' + Math.random().toString(36).slice(2, 8);
    return doc.__bwDocKey;
  }

  function makeOverlayNode(doc, variant) {
    var wrap = doc.createElement('div');
    wrap.setAttribute('data-bw-overlay', variant);
    wrap.style.cssText = [
      'position:absolute',
      'pointer-events:none',
      'box-sizing:border-box',
      'z-index:2147483645',
      'transition:left 60ms ease,top 60ms ease,width 60ms ease,height 60ms ease',
      variant === 'pinned'
        ? 'background:rgba(0,47,167,0.14);outline:2px solid #001F73;'
        : 'background:rgba(30,64,240,0.10);outline:2px dashed #1E40F0;',
    ].join(';');
    var label = doc.createElement('div');
    label.className = '__bw-overlay-label';
    label.style.cssText = [
      'position:absolute',
      'top:-22px',
      'left:0',
      'background:' + (variant === 'pinned' ? '#001F73' : '#1E40F0'),
      'color:#fff',
      'padding:2px 8px',
      'border-radius:4px 4px 4px 0',
      'font:600 11px ui-monospace,Menlo,monospace',
      'white-space:nowrap',
      'pointer-events:none',
      'line-height:1.4',
    ].join(';');
    wrap.appendChild(label);
    return wrap;
  }

  function placeOverlay(node, target) {
    var doc = target.ownerDocument;
    var rect = target.getBoundingClientRect();
    var sx = doc.defaultView.scrollX || 0;
    var sy = doc.defaultView.scrollY || 0;
    node.style.left = (rect.left + sx) + 'px';
    node.style.top = (rect.top + sy) + 'px';
    node.style.width = rect.width + 'px';
    node.style.height = rect.height + 'px';
    node.style.display = 'block';
    var label = node.querySelector('.__bw-overlay-label');
    if (label) {
      label.textContent = '<' + target.tagName.toLowerCase() + '>  ' +
        Math.round(rect.width) + ' × ' + Math.round(rect.height);
    }
  }

  function showHoverOverlay(target) {
    var doc = target.ownerDocument;
    var key = docKey(doc);
    var node = hoverOverlays[key];
    if (!node || !node.isConnected) {
      node = makeOverlayNode(doc, 'hover');
      doc.body.appendChild(node);
      hoverOverlays[key] = node;
    }
    placeOverlay(node, target);
    // Hide hover overlays in every OTHER iframe doc — mousemove only fires in
    // the doc currently under the cursor, so overlays in previously-hovered
    // boards would otherwise stay visible after the mouse crosses over.
    for (var k in hoverOverlays) {
      if (k === key) continue;
      try { hoverOverlays[k].style.display = 'none'; } catch (_) {}
    }
  }
  function hideAllHoverOverlays() {
    for (var k in hoverOverlays) {
      try { hoverOverlays[k].style.display = 'none'; } catch (_) {}
    }
  }
  function destroyAllHoverOverlays() {
    for (var k in hoverOverlays) {
      try { hoverOverlays[k].remove(); } catch (_) {}
    }
    hoverOverlays = {};
  }

  function pinOverlayOn(target) {
    clearPinnedOverlay();
    var node = makeOverlayNode(target.ownerDocument, 'pinned');
    target.ownerDocument.body.appendChild(node);
    placeOverlay(node, target);
    pinnedOverlay = node;
  }
  function clearPinnedOverlay() {
    if (pinnedOverlay) {
      try { pinnedOverlay.remove(); } catch (_) {}
      pinnedOverlay = null;
    }
  }

  function forEachSelectableDoc(fn) {
    // In overview mode, boards are in iframes. In single-board view, the
    // board is the main document itself.
    var iframes = document.querySelectorAll('.board-frame iframe, iframe[src*="_embed"]');
    var touched = 0;
    for (var i = 0; i < iframes.length; i++) {
      try {
        var d = iframes[i].contentDocument;
        if (d && d.body) { fn(d, iframes[i]); touched++; }
      } catch (_) {}
    }
    if (touched === 0 && !document.getElementById('viewport')) {
      // Single-board view — listen on this doc. In overview mode (#viewport
      // present) with zero boards, do NOT attach to the parent doc — the
      // chrome (chat drawer, app rail, top bar) is not selectable content.
      fn(document, null);
    }
  }

  function onMouseMove(e) {
    if (!state.selectMode && !state.tweakMode && !state.canvasSelectMode) return;
    var target = e.target;
    if (!target || target.id === 'root' ||
        target.tagName === 'HTML' || target.tagName === 'BODY' ||
        target.getAttribute && target.getAttribute('data-bw-overlay')) {
      hideAllHoverOverlays();
      return;
    }
    showHoverOverlay(target);
  }
  function onMouseLeaveDoc(e) {
    if (!state.selectMode && !state.tweakMode && !state.canvasSelectMode) return;
    var doc = e.currentTarget;
    if (doc && doc.__bwDocKey && hoverOverlays[doc.__bwDocKey]) {
      try { hoverOverlays[doc.__bwDocKey].style.display = 'none'; } catch (_) {}
    }
  }

  function onClick(e) {
    if (!state.selectMode && !state.tweakMode && !state.canvasSelectMode) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    var target = e.target;
    // ignore clicks that land on our own overlay (shouldn't happen —
    // pointer-events:none — but be defensive)
    if (target.getAttribute && target.getAttribute('data-bw-overlay')) return;

    if (state.tweakMode || state.canvasSelectMode) {
      // Alt+click drills into the component's internals instead of selecting
      // the component root. One-shot flag on the DOM node is read + cleared
      // inside extractElementInfo.
      if (e && e.altKey) { try { target.__bwDrillIn = true; } catch (_) {} }
      var info2 = extractElementInfo(target);
      var pickTarget = info2 && info2.pickEl ? info2.pickEl : target;
      var shift = !!(e && e.shiftKey);
      // Shift-click adds to the selection. In legacy tweak mode, first click
      // is one-shot; in canvas-select mode the Move tool remains active.
      if (!shift && state.tweakMode) pinOverlayOn(pickTarget);
      var cb = state.canvasSelectMode ? state.canvasSelectCallback : state.tweakCallback;
      if (!shift && state.tweakMode) exitTweak();
      if (typeof cb === 'function') {
        try { cb({ element: pickTarget, info: info2, shiftKey: shift }); } catch (err) { console.warn('[boardwright] tweak cb threw', err); }
      }
      return;
    }

    if (e && e.altKey) { try { target.__bwDrillIn = true; } catch (_) {} }
    var info = extractElementInfo(target);
    var pickTargetSel = info && info.pickEl ? info.pickEl : target;
    state.attachment = info;
    pinOverlayOn(pickTargetSel);
    exitSelect();
    if (!state.open) toggle();
    renderAttachment();
    setTimeout(function () { input.focus(); }, 60);
  }

  function extractElementInfo(target) {
    var doc = target.ownerDocument;
    var cs = doc.defaultView.getComputedStyle(target);
    var rect = target.getBoundingClientRect();
    // Resolve which board this element belongs to. If in iframe, read the
    // frame's meta. Otherwise, read the main doc's meta (single-board view).
    var meta = doc.querySelector('meta[name="opendesignr:board"]');
    var boardName = meta ? meta.getAttribute('content') || '?' : '?';
    var boardW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
    var boardH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
    // Element rect in board-native coordinates. In embed mode the iframe is
    // rendered at 1:1 so rect is already board-space; in single-board the
    // #root element carries a scale transform so we unscale via the ratio.
    var root = doc.getElementById('root');
    var scale = 1;
    if (root && boardW > 0) {
      var rootRect = root.getBoundingClientRect();
      if (rootRect.width > 0) scale = rootRect.width / boardW;
    }
    var text = (target.textContent || '').replace(/\s+/g, ' ').trim();
    // Pick strategy (Figma-style):
    //   1. Walk up to the first ancestor that carries a data-bw-loc stamp.
    //      If the stamp's file is a component (not the board entry), keep
    //      ascending while the file stays the same — the outermost same-file
    //      ancestor is the component's "instance root", which is what the
    //      user means by "select this card" rather than "select a random
    //      <span> inside the card".
    //   2. Alt-click bypasses (1) and returns the deepest clicked element,
    //      so power users can still reach component internals to edit the
    //      component itself.
    // The boardEntry meta is injected by dev-server (<meta name="opendesignr:entry">).
    var boardEntryMeta = doc.querySelector('meta[name="opendesignr:entry"]');
    var boardEntry = boardEntryMeta ? boardEntryMeta.getAttribute('content') || '' : '';
    function readLocDeep(node) {
      var n = node;
      while (n && n.nodeType === 1) {
        try {
          var v = n.getAttribute && n.getAttribute('data-bw-loc');
          if (v) return { loc: v, el: n };
        } catch (_) {}
        n = n.parentElement;
      }
      return null;
    }
    function locFile(locStr) {
      if (!locStr) return '';
      var m = String(locStr).match(/^(.+):\d+:\d+$/);
      return m ? m[1] : '';
    }
    // Find the JSX call-site by walking the React fiber tree.
    //
    // When a board contains <Card ... />, Babel stamps that opening tag with
    // data-bw-loc="boards/landing.jsx:25:6". Function components like Card
    // don't forward unknown props to DOM, so the stamp never appears on any
    // rendered node — but React still stores it on the component fiber's
    // memoizedProps. Walking .return from the clicked DOM node's fiber lets
    // us recover the call-site loc (the first ancestor fiber whose stamp
    // points at the board entry file). That loc is what you'd patch to
    // override "just this instance" without touching the component source.
    function findCallerLoc(dom) {
      if (!dom || !boardEntry) return null;
      var fiberKey = null;
      try {
        var keys = Object.keys(dom);
        for (var i = 0; i < keys.length; i++) {
          var k = keys[i];
          if (k.indexOf('__reactFiber$') === 0 || k.indexOf('__reactInternalInstance$') === 0) {
            fiberKey = k; break;
          }
        }
      } catch (_) {}
      if (!fiberKey) return null;
      var fiber = dom[fiberKey];
      // Walk the fiber .return chain. Host fibers (div, span) have the same
      // stamp we already read off the DOM — skip forward until we hit a
      // function-component fiber (stateNode is null, type is a function).
      var steps = 0;
      while (fiber && steps < 64) {
        steps++;
        var props = fiber.memoizedProps || fiber.pendingProps;
        var stamp = props && typeof props === 'object' ? props['data-bw-loc'] : null;
        if (stamp && typeof stamp === 'string') {
          if (locFile(stamp) === boardEntry) return stamp;
        }
        fiber = fiber.return;
      }
      return null;
    }
    function pickRoot(clicked) {
      var hit = readLocDeep(clicked);
      if (!hit) return { el: clicked, loc: null, shared: false };
      var firstFile = locFile(hit.loc);
      // No board-entry context → just return what was clicked (safest fallback).
      if (!firstFile || !boardEntry) {
        return { el: hit.el, loc: hit.loc, shared: false };
      }
      // Clicked element lives in the board entry itself — no ascent needed.
      if (firstFile === boardEntry) {
        return { el: hit.el, loc: hit.loc, shared: false };
      }
      // The clicked element belongs to a component file. Only ascend to the
      // "component instance root" if there's actually a board-entry-stamped
      // ancestor above it — i.e. the component is called from the board.
      // When the ENTIRE board is rendered by a single component (typical for
      // URL-imported boards, which compile into one big component), there's
      // no board-entry ancestor, and walking up to the component's root would
      // just select the whole board. In that case, leave the selection where
      // the user clicked and rely on the sharedComponent warning instead.
      var hasBoardAncestor = false;
      for (var a = hit.el.parentElement; a; a = a.parentElement) {
        var av = null;
        try { av = a.getAttribute && a.getAttribute('data-bw-loc'); } catch (_) {}
        if (av && locFile(av) === boardEntry) { hasBoardAncestor = true; break; }
      }
      if (!hasBoardAncestor) {
        return { el: hit.el, loc: hit.loc, shared: true, file: firstFile };
      }
      // Real component instance embedded in the board — promote to its
      // outermost same-file ancestor (the instance's visual root).
      var outer = hit.el;
      var outerLoc = hit.loc;
      var p = hit.el.parentElement;
      while (p && p.nodeType === 1) {
        var pv = null;
        try { pv = p.getAttribute && p.getAttribute('data-bw-loc'); } catch (_) {}
        if (pv) {
          if (locFile(pv) === firstFile) {
            outer = p;
            outerLoc = pv;
          } else {
            break;
          }
        }
        p = p.parentElement;
      }
      return { el: outer, loc: outerLoc, shared: true, file: firstFile };
    }
    // Respect a one-shot Alt-drill flag set by onClick before calling us.
    var drillIn = !!(target && target.__bwDrillIn);
    var resolved = drillIn
      ? { el: target, loc: (readLocDeep(target) || {}).loc || null, shared: false }
      : pickRoot(target);
    if (drillIn) target.__bwDrillIn = false;
    // Swap target if the resolved root differs (selection box should wrap
    // the whole instance, not the leaf span).
    var pickEl = resolved.el || target;
    if (pickEl !== target) {
      cs = doc.defaultView.getComputedStyle(pickEl);
      rect = pickEl.getBoundingClientRect();
      text = (pickEl.textContent || '').replace(/\s+/g, ' ').trim();
    }
    var callerLoc = resolved.shared ? findCallerLoc(pickEl) : null;
    // Walk the React fiber .return chain from the clicked DOM node,
    // returning the first (key, loc) pair we find where loc points to
    // the board entry. We need BOTH: the stamp identifies which JSX
    // call-site holds the repeated element, and the key is the runtime
    // value to write into the conditional spread.
    //
    // Why walk up: if the user clicks a <Text> inside a <Card key="01">,
    // the host fiber of that text div has no key — only Card's own fiber
    // (several steps up) carries key="01". Just reading fiber.key off
    // the clicked DOM node misses it.
    function findInstanceInfo(dom) {
      if (!dom) return { key: null, loc: null };
      var fiberKey = null;
      try {
        var ks = Object.keys(dom);
        for (var i = 0; i < ks.length; i++) {
          var k = ks[i];
          if (k.indexOf('__reactFiber$') === 0 || k.indexOf('__reactInternalInstance$') === 0) { fiberKey = k; break; }
        }
      } catch (_) {}
      if (!fiberKey) return { key: null, loc: null };
      var fiber = dom[fiberKey];
      // Capture the first instance-keyed fiber we see (regardless of loc);
      // fall back if we never find a board-entry-stamped keyed fiber.
      var anyKey = null;
      var anyKeyLoc = null;
      var steps = 0;
      while (fiber && steps < 64) {
        steps++;
        var props = fiber.memoizedProps || fiber.pendingProps;
        var stamp = props && typeof props === 'object' ? props['data-bw-loc'] : null;
        if (fiber.key != null && anyKey == null) {
          anyKey = String(fiber.key);
          anyKeyLoc = stamp || null;
        }
        if (stamp && typeof stamp === 'string' && boardEntry && locFile(stamp) === boardEntry) {
          // Prefer a keyed fiber in the board entry. If this one has a key,
          // we're done. Otherwise keep walking — there may be a further
          // ancestor with both a stamp in the board entry AND a key.
          if (fiber.key != null) return { key: String(fiber.key), loc: stamp };
        }
        fiber = fiber.return;
      }
      return { key: anyKey, loc: anyKeyLoc };
    }
    // Walk fiber.return from the clicked host fiber looking for the
    // innermost function-component fiber whose memoizedProps data-bw-loc
    // is a stamp different from hostStamp. That stamp IS the helper's
    // call-site in the parent JSX — unique per instance — so patching
    // there isolates styles to one rendered copy, even when the helper
    // is defined in the same file as the board entry. Only the innermost
    // qualifying fiber is returned: for nested helpers we want the direct
    // caller, not the board root.
    function findHelperCallerLoc(dom, hostStamp) {
      if (!dom || !hostStamp) return null;
      var fiberKey = null;
      try {
        var ks = Object.keys(dom);
        for (var i = 0; i < ks.length; i++) {
          var k = ks[i];
          if (k.indexOf('__reactFiber$') === 0 || k.indexOf('__reactInternalInstance$') === 0) { fiberKey = k; break; }
        }
      } catch (_) {}
      if (!fiberKey) return null;
      var fiber = dom[fiberKey];
      var steps = 0;
      while (fiber && steps < 64) {
        steps++;
        var type = fiber.type;
        // Function components have a function type; memo/forwardRef wrap
        // the function as an object with .type or .render. Skip host
        // fibers (string type like div) — their props data-bw-loc is the
        // SAME as any child's, since Babel stamps them identically within
        // the file.
        var isFn = typeof type === 'function' ||
          (type && typeof type === 'object' && (typeof type.render === 'function' || typeof type.type === 'function'));
        if (isFn) {
          var props = fiber.memoizedProps || fiber.pendingProps;
          var stamp = props && typeof props === 'object' ? props['data-bw-loc'] : null;
          if (stamp && typeof stamp === 'string' && stamp !== hostStamp) {
            return stamp;
          }
        }
        fiber = fiber.return;
      }
      return null;
    }
    var _instanceInfo = findInstanceInfo(pickEl);
    var instanceKey = _instanceInfo.key;
    var instanceLoc = _instanceInfo.loc;
    // Count DOM siblings that share the picked element's loc. When > 1, we
    // know the JSX source has a single opening tag that renders to multiple
    // DOM nodes — classic array iteration (.map, for-loop). In that case
    // even a perfect call-site patch still hits every copy; the override
    // toggle would lie, so we surface this explicitly and disable it.
    var repeatedInstanceCount = 1;
    if (resolved.loc) {
      try {
        var same = doc.querySelectorAll('[data-bw-loc="' + String(resolved.loc).replace(/"/g, '\\"') + '"]');
        repeatedInstanceCount = same && same.length ? same.length : 1;
      } catch (_) {}
    }
    // Same-file helper function-component promotion.
    //
    // If the click lands inside a function-component helper defined at
    // the top of the board file (e.g. function Flow(...)) and that helper
    // is called multiple times, the shared-component path above skipped
    // us (firstFile === boardEntry), leaving callerLoc=null. Walk the
    // fiber chain from the clicked node for the innermost function-
    // component fiber whose received data-bw-loc differs from our own
    // stamp — that is the helper call-site in the parent JSX, unique
    // per instance. When found, treat it as shared-equivalent so the
    // save flow routes to the call-site.
    var sharedComponent = !!resolved.shared;
    var sharedComponentFile = resolved.shared ? resolved.file : null;
    // When we promote a same-file helper-component pick, suppress the
    // repeated-instance flag. The repeated-instance UI path in overview.ts
    // force-disables the override toggle when no fiber.key exists (the
    // .map-style isolation lever), which would defeat our callerLoc-based
    // isolation. The callerLoc IS the lever for helper components — each
    // <Helper .../> call carries a distinct stamp — so downgrade to the
    // shared-component path where callerLoc is the primary mechanism.
    var suppressRepeated = false;
    if (!callerLoc && !resolved.shared && resolved.loc && repeatedInstanceCount > 1) {
      var helperCaller = findHelperCallerLoc(pickEl, resolved.loc);
      if (helperCaller) {
        callerLoc = helperCaller;
        sharedComponent = true;
        sharedComponentFile = boardEntry;
        suppressRepeated = true;
      }
    }
    return {
      board: boardName,
      boardSize: { w: boardW, h: boardH },
      tag: pickEl.tagName.toLowerCase(),
      id: pickEl.id || null,
      loc: resolved.loc,
      sharedComponent: sharedComponent,
      sharedComponentFile: sharedComponentFile,
      callerLoc: callerLoc,
      repeatedInstance: !suppressRepeated && repeatedInstanceCount > 1,
      repeatedInstanceCount: suppressRepeated ? 1 : repeatedInstanceCount,
      instanceKey: instanceKey,
      // Loc of the JSX tag that actually carries key={…}. When the pick
      // is inside a child of a keyed element, this points UP to that
      // keyed tag so the server patches the correct <div>/<Card>.
      instanceLoc: instanceLoc,
      pickEl: pickEl,
      classes: pickEl.className && typeof pickEl.className === 'string'
        ? pickEl.className.split(/\s+/).filter(Boolean) : [],
      text: text.slice(0, 200),
      rect: {
        x: Math.round(rect.left / scale),
        y: Math.round(rect.top / scale),
        w: Math.round(rect.width / scale),
        h: Math.round(rect.height / scale),
      },
      styles: {
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        fontFamily: (cs.fontFamily || '').split(',')[0],
        letterSpacing: cs.letterSpacing,
        lineHeight: cs.lineHeight,
        padding: cs.padding,
        margin: cs.margin,
        border: cs.border,
        borderRadius: cs.borderRadius,
        display: cs.display,
      },
      html: (pickEl.outerHTML || '').slice(0, 500),
    };
  }

  // Iframes are pointer-events:none by default so canvas pan works over
  // boards. Pick/Tweak mode flips them on so clicks reach the board content.
  function setIframesPickable(iframe, on) {
    if (!iframe) return;
    var frame = iframe.parentElement;
    if (frame && frame.classList) frame.classList.toggle('bw-pick-on', !!on);
  }

  // When iframes are pointer-events:auto (Move tool / pick modes), wheel and
  // middle-button events over a board land on the iframe and never reach the
  // parent viewport — breaking zoom, shift-scroll pan, and middle-button pan
  // over boards. Forward them manually with coordinate translation.
  function makeWheelForwarder(iframe) {
    return function (e) {
      var vp = document.getElementById('viewport');
      if (!vp) return;
      var rect = iframe.getBoundingClientRect();
      var iw = iframe.offsetWidth || rect.width || 1;
      var ih = iframe.offsetHeight || rect.height || 1;
      var sx = rect.width / iw;
      var sy = rect.height / ih;
      try {
        var synth = new WheelEvent('wheel', {
          deltaX: e.deltaX, deltaY: e.deltaY, deltaZ: e.deltaZ, deltaMode: e.deltaMode,
          clientX: rect.left + e.clientX * sx,
          clientY: rect.top + e.clientY * sy,
          ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey,
          bubbles: true, cancelable: true,
        });
        vp.dispatchEvent(synth);
      } catch (_) {}
      e.preventDefault();
    };
  }
  function makeMiddleDownForwarder(iframe) {
    return function (e) {
      if (e.button !== 1) return;
      var vp = document.getElementById('viewport');
      if (!vp) return;
      var rect = iframe.getBoundingClientRect();
      var iw = iframe.offsetWidth || rect.width || 1;
      var ih = iframe.offsetHeight || rect.height || 1;
      var sx = rect.width / iw;
      var sy = rect.height / ih;
      try {
        var synth = new PointerEvent('pointerdown', {
          pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary,
          button: e.button, buttons: e.buttons,
          clientX: rect.left + e.clientX * sx,
          clientY: rect.top + e.clientY * sy,
          ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey,
          bubbles: true, cancelable: true,
        });
        vp.dispatchEvent(synth);
      } catch (_) {}
      e.preventDefault();
    };
  }
  function attachNavForwarders(doc, iframe) {
    if (!iframe) return null;
    var wheelFwd = makeWheelForwarder(iframe);
    var downFwd = makeMiddleDownForwarder(iframe);
    try { doc.addEventListener('wheel', wheelFwd, { capture: true, passive: false }); } catch (_) {
      try { doc.addEventListener('wheel', wheelFwd, true); } catch (_) {}
    }
    try { doc.addEventListener('pointerdown', downFwd, true); } catch (_) {}
    return { wheelFwd: wheelFwd, downFwd: downFwd };
  }
  function detachNavForwarders(doc, bundle) {
    if (!bundle) return;
    try { doc.removeEventListener('wheel', bundle.wheelFwd, true); } catch (_) {}
    try { doc.removeEventListener('pointerdown', bundle.downFwd, true); } catch (_) {}
  }

  function enterSelect() {
    if (state.selectMode) return;
    if (state.canvasSelectMode) exitCanvasSelect();
    state.selectMode = true;
    showSelectBanner();
    forEachSelectableDoc(function (doc, iframe) {
      doc.addEventListener('mousemove', onMouseMove, true);
      doc.addEventListener('mouseleave', onMouseLeaveDoc);
      doc.addEventListener('click', onClick, true);
      try { doc.body.style.cursor = 'crosshair'; } catch (_) {}
      setIframesPickable(iframe, true);
      attachedListeners.push({ doc: doc, iframe: iframe });
    });
  }
  function exitSelect() {
    if (!state.selectMode) return;
    state.selectMode = false;
    hideSelectBanner();
    destroyAllHoverOverlays();
    for (var i = 0; i < attachedListeners.length; i++) {
      var L = attachedListeners[i];
      try {
        L.doc.removeEventListener('mousemove', onMouseMove, true);
        L.doc.removeEventListener('mouseleave', onMouseLeaveDoc);
        L.doc.removeEventListener('click', onClick, true);
        L.doc.body.style.cursor = '';
      } catch (_) {}
      setIframesPickable(L.iframe, false);
    }
    attachedListeners = [];
  }

  // --- Tweak mode: same selection UX, but click resolves to a caller-supplied
  //     callback instead of chat attachment. The Controls panel uses this
  //     to let users pick any element and auto-render sliders for its styles.
  function enterTweak(cb) {
    if (state.tweakMode) exitTweak();
    if (state.selectMode) exitSelect();
    if (state.canvasSelectMode) exitCanvasSelect();
    state.tweakMode = true;
    state.tweakCallback = cb;
    showTweakBanner();
    forEachSelectableDoc(function (doc, iframe) {
      doc.addEventListener('mousemove', onMouseMove, true);
      doc.addEventListener('mouseleave', onMouseLeaveDoc);
      doc.addEventListener('click', onClick, true);
      try { doc.body.style.cursor = 'crosshair'; } catch (_) {}
      setIframesPickable(iframe, true);
      attachedListeners.push({ doc: doc, iframe: iframe });
    });
  }
  function exitTweak() {
    if (!state.tweakMode) return;
    state.tweakMode = false;
    state.tweakCallback = null;
    hideTweakBanner();
    destroyAllHoverOverlays();
    for (var i = 0; i < attachedListeners.length; i++) {
      var L = attachedListeners[i];
      try {
        L.doc.removeEventListener('mousemove', onMouseMove, true);
        L.doc.removeEventListener('mouseleave', onMouseLeaveDoc);
        L.doc.removeEventListener('click', onClick, true);
        L.doc.body.style.cursor = '';
      } catch (_) {}
      setIframesPickable(L.iframe, false);
    }
    attachedListeners = [];
  }
  function enterCanvasSelect(cb) {
    if (state.canvasSelectMode && state.canvasSelectCallback === cb) return;
    if (state.selectMode) exitSelect();
    if (state.tweakMode) exitTweak();
    if (state.canvasSelectMode) exitCanvasSelect();
    state.canvasSelectMode = true;
    state.canvasSelectCallback = cb;
    forEachSelectableDoc(function (doc, iframe) {
      doc.addEventListener('mousemove', onMouseMove, true);
      doc.addEventListener('mouseleave', onMouseLeaveDoc);
      doc.addEventListener('click', onClick, true);
      try { doc.body.style.cursor = 'default'; } catch (_) {}
      setIframesPickable(iframe, true);
      var nav = attachNavForwarders(doc, iframe);
      attachedListeners.push({ doc: doc, iframe: iframe, nav: nav });
    });
  }
  function exitCanvasSelect() {
    if (!state.canvasSelectMode) return;
    state.canvasSelectMode = false;
    state.canvasSelectCallback = null;
    destroyAllHoverOverlays();
    for (var i = 0; i < attachedListeners.length; i++) {
      var L = attachedListeners[i];
      try {
        L.doc.removeEventListener('mousemove', onMouseMove, true);
        L.doc.removeEventListener('mouseleave', onMouseLeaveDoc);
        L.doc.removeEventListener('click', onClick, true);
        L.doc.body.style.cursor = '';
      } catch (_) {}
      detachNavForwarders(L.doc, L.nav);
      setIframesPickable(L.iframe, false);
    }
    attachedListeners = [];
  }
  function refreshCanvasSelect() {
    if (!state.canvasSelectMode) return;
    var cb = state.canvasSelectCallback;
    exitCanvasSelect();
    enterCanvasSelect(cb);
  }
  var tweakBanner = null;
  function showTweakBanner() {
    if (tweakBanner) return;
    tweakBanner = el('div',
      'position:fixed;top:14px;left:50%;transform:translateX(-50%);' +
      'background:var(--bw-bg-2);color:var(--bw-fg);padding:8px 16px;' +
      'border-radius:var(--bw-r-full);z-index:2147483646;' +
      'font:600 11.5px var(--bw-font-sans);' +
      'letter-spacing:0.3px;box-shadow:var(--bw-sh-lg);pointer-events:none;' +
      'border:1px solid var(--bw-line);'
    );
    tweakBanner.textContent = 'Tweak mode — click to pick · Alt+click drills into components · Esc cancels';
    document.body.appendChild(tweakBanner);
  }
  function hideTweakBanner() {
    if (tweakBanner) { tweakBanner.remove(); tweakBanner = null; }
  }

  // Expose a tiny public API for the overview's Controls panel.
  window.__bwTweak = {
    enter: enterTweak,
    exit: exitTweak,
    isActive: function () { return !!state.tweakMode; },
    enterCanvasSelect: enterCanvasSelect,
    exitCanvasSelect: exitCanvasSelect,
    refreshCanvasSelect: refreshCanvasSelect,
    isCanvasSelectActive: function () { return !!state.canvasSelectMode; },
    clearPin: clearPinnedOverlay,
    // Drop a prompt into the chat drawer and open it (commit path: "ask Claude
    // to apply these style changes to the JSX source").
    sendToChat: function (text) {
      if (!state.open) toggle();
      try { input.value = text; input.focus(); } catch (_) {}
    },
    // Rebuild the full pick-info object (sharedComponent, callerLoc,
    // repeatedInstance, instanceKey, etc.) for an arbitrary DOM element.
    // Used by the overview to re-pick an element programmatically after
    // soft-reload without re-entering tweak mode.
    extract: extractElementInfo,
  };

  if (window.__bwGetTool && window.__bwGetTool() === 'move' && window.__bwOnElementPicked) {
    enterCanvasSelect(window.__bwOnElementPicked);
  }

  input.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
    if (e.key === 'Escape') { e.preventDefault(); toggle(); }
  });
`;
