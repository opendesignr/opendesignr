// Browser-side chat drawer. Toggle with `T` key or the coral bubble at
// top-right. Sends messages to /api/chat and streams SSE back. Disabled inside
// iframes (overview embed).
//
// Visual styling draws from /__boardwright/ui-tokens.css — all colors,
// spacing, and fonts are token-referenced so the drawer reads as part of the
// same dark design system as the overview and design modal.

export const CHAT_UI_SCRIPT = String.raw`
(function () {
  if (window.self !== window.top) return;

  var state = {
    open: false,
    sending: false,
    sessionId: null,  // Claude Code session id — pass as resume on each turn
    attachment: null, // { board, tag, text, rect, styles, html } when user selected an element
    selectMode: false,
    tweakMode: false,
    tweakCallback: null,  // function(picked) called by onClick when tweakMode is on
    activeJobId: null, // server-assigned job id while a job is running (null after 'end'/'error')
    lastSeq: 0,        // highest SSE 'id:' seen — used to resume after F5
    recentJobs: [],    // up to N recent jobIds (oldest→newest) so we can replay transcripts on F5
  };

  // Persist enough state that F5 mid-chat reconstructs the transcript from the
  // server's event buffer (jobs live 15 min after completion). We intentionally
  // do NOT persist rendered HTML — all bubbles are rebuilt by replaying SSE
  // events through the same handlers the live stream uses.
  var STORAGE_KEY = 'boardwright:chat:v1';
  var MAX_RECENT_JOBS = 10;
  var saveDebounce = null;
  function saveStateSoon() {
    if (saveDebounce) return;
    saveDebounce = setTimeout(function () {
      saveDebounce = null;
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
          sessionId: state.sessionId,
          activeJobId: state.activeJobId,
          lastSeq: state.lastSeq,
          recentJobs: state.recentJobs,
          open: state.open,
        }));
      } catch (_) { /* quota or disabled — give up silently */ }
    }, 250);
  }
  function loadSavedState() {
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }
  function clearActiveJobMarker() {
    state.activeJobId = null;
    state.lastSeq = 0;
    saveStateSoon();
  }
  function recordNewJob(jobId) {
    state.activeJobId = jobId;
    state.lastSeq = 0;
    state.recentJobs.push(jobId);
    if (state.recentJobs.length > MAX_RECENT_JOBS) {
      state.recentJobs.splice(0, state.recentJobs.length - MAX_RECENT_JOBS);
    }
    saveStateSoon();
  }

  function el(tag, style, text) {
    var n = document.createElement(tag);
    if (style) n.style.cssText = style;
    if (text != null) n.textContent = text;
    return n;
  }

  // -- Toggle bubble (always visible) ---------------------------------
  // Styling + hover + rail offset come from .bw-brand-bubble in ui-tokens.css.
  var bubble = document.createElement('div');
  bubble.className = 'bw-brand-bubble';
  bubble.title = 'Chat with Claude (T)';
  bubble.textContent = '✦';
  bubble.onclick = function () { toggle(); };
  document.body.appendChild(bubble);

  // -- Drawer (hidden until open) -------------------------------------
  // Always mounted + display:flex so transform/opacity transitions run on
  // open AND close. Initial state: translated offscreen, faded out, click-through.
  var drawer = el('div',
    'position:fixed;top:0;right:0;bottom:0;width:420px;z-index:99995;' +
    'background:var(--bw-bg-1);' +
    'border-left:1px solid var(--bw-line);' +
    'box-shadow:-24px 0 56px rgba(12,10,8,0.14),-4px 0 12px rgba(12,10,8,0.06);' +
    'display:flex;flex-direction:column;' +
    'transform:translate3d(100%,0,0);opacity:0;pointer-events:none;will-change:transform,opacity;' +
    'transition:transform var(--bw-dur-slow) var(--bw-ease),' +
              'opacity var(--bw-dur-med) var(--bw-ease);' +
    'font:500 13.5px/1.5 var(--bw-font-sans);' +
    'color:var(--bw-fg);' +
    '-webkit-font-smoothing:antialiased;'
  );
  document.body.appendChild(drawer);

  // header
  var header = el('div',
    'padding:var(--bw-s-4) var(--bw-s-5);border-bottom:1px solid var(--bw-line-subtle);display:flex;' +
    'align-items:center;justify-content:space-between;'
  );
  var title = el('div',
    'display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600;letter-spacing:-0.1px;'
  );
  var dot = el('span',
    'width:8px;height:8px;border-radius:var(--bw-r-full);background:var(--bw-accent);' +
    'box-shadow:0 0 0 3px var(--bw-accent-soft);'
  );
  title.appendChild(dot);
  title.appendChild(document.createTextNode('Claude · Boardwright'));
  header.appendChild(title);
  var closeBtn = el('div',
    'cursor:pointer;color:var(--bw-fg-subtle);font-size:20px;line-height:1;padding:0 4px;' +
    'transition:color var(--bw-dur-fast) var(--bw-ease);',
    '×'
  );
  closeBtn.onmouseenter = function () { closeBtn.style.color = 'var(--bw-fg)'; };
  closeBtn.onmouseleave = function () { closeBtn.style.color = 'var(--bw-fg-subtle)'; };
  closeBtn.onclick = function () { toggle(); };
  header.appendChild(closeBtn);
  drawer.appendChild(header);

  // messages list
  var list = el('div',
    'flex:1;overflow-y:auto;padding:var(--bw-s-4) var(--bw-s-5);display:flex;flex-direction:column;gap:10px;' +
    'scrollbar-width:thin;scrollbar-color:var(--bw-line-strong) transparent;'
  );
  drawer.appendChild(list);

  // footer
  var footer = el('div',
    'border-top:1px solid var(--bw-line-subtle);padding:var(--bw-s-3) var(--bw-s-4);background:var(--bw-bg-0);'
  );
  var inputWrap = el('div',
    'display:flex;gap:var(--bw-s-2);align-items:flex-end;' +
    'background:var(--bw-bg-2);border:1px solid var(--bw-line);border-radius:var(--bw-r-lg);padding:8px 10px;' +
    'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
  );
  var input = el('textarea',
    'flex:1;border:0;outline:0;background:transparent;resize:none;' +
    'font:inherit;color:inherit;min-height:20px;max-height:160px;' +
    'font-family:var(--bw-font-sans);'
  );
  input.placeholder = 'Ask Claude about your canvas… (⌘↩ to send)';
  input.onfocus = function () { inputWrap.style.borderColor = 'var(--bw-accent)'; };
  input.onblur = function () { inputWrap.style.borderColor = 'var(--bw-line)'; };
  var sendBtn = el('div',
    'padding:6px 14px;border-radius:var(--bw-r-md);background:var(--bw-accent);color:#fff;' +
    'font-weight:600;font-size:12.5px;cursor:pointer;flex-shrink:0;user-select:none;' +
    'letter-spacing:0.1px;font-family:var(--bw-font-sans);' +
    'box-shadow:0 1px 0 rgba(255,255,255,0.18) inset, 0 4px 12px rgba(0,47,167,0.22);' +
    'transition:background var(--bw-dur-fast) var(--bw-ease);',
    'Send'
  );
  sendBtn.onmouseenter = function () { if (!state.sending) sendBtn.style.background = 'var(--bw-accent-hover)'; };
  sendBtn.onmouseleave = function () { sendBtn.style.background = 'var(--bw-accent)'; };
  sendBtn.onclick = submit;
  inputWrap.appendChild(input);
  inputWrap.appendChild(sendBtn);

  // Attachment slot — lives ABOVE inputWrap so the chip sits just over the
  // textarea (matches Cursor / ChatGPT-style attachment UI).
  var attachSlot = el('div', 'margin-bottom:var(--bw-s-2);');
  footer.appendChild(attachSlot);
  footer.appendChild(inputWrap);

  var hint = el('div',
    'font-size:11px;color:var(--bw-fg-subtle);margin-top:8px;padding:0 2px;' +
    'display:flex;align-items:center;gap:6px;letter-spacing:0.1px;',
    ''
  );
  // Render key hints as styled kbd-ish chips for readability.
  function addHintKey(letter, labelTxt) {
    var kbd = el('span',
      'display:inline-flex;align-items:center;justify-content:center;min-width:14px;height:14px;' +
      'padding:0 4px;border:1px solid var(--bw-line);border-bottom-width:2px;border-radius:3px;' +
      'background:var(--bw-bg-2);color:var(--bw-fg-muted);font-family:var(--bw-font-mono);' +
      'font-size:9.5px;line-height:1;',
      letter
    );
    hint.appendChild(kbd);
    hint.appendChild(document.createTextNode(' ' + labelTxt));
  }
  addHintKey('T', 'chat');
  hint.appendChild(document.createTextNode(' · '));
  addHintKey('S', 'select element');
  hint.appendChild(document.createTextNode(' · '));
  addHintKey('Esc', 'close');
  footer.appendChild(hint);
  drawer.appendChild(footer);

  function renderAttachment() {
    while (attachSlot.firstChild) attachSlot.removeChild(attachSlot.firstChild);
    if (!state.attachment) return;
    var a = state.attachment;
    var chip = el('div',
      'display:flex;align-items:center;gap:var(--bw-s-2);padding:8px 12px;' +
      'background:var(--bw-accent-soft);border:1px solid rgba(0,47,167,0.28);border-radius:var(--bw-r-md);' +
      'font-size:12px;color:var(--bw-fg);'
    );
    var swatch = el('span',
      'width:10px;height:10px;border-radius:2px;flex-shrink:0;box-shadow:0 0 0 1px rgba(12,10,8,0.14);background:' +
      (a.styles && a.styles.color ? a.styles.color : 'var(--bw-accent)') + ';'
    );
    var label = el('span', 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
    var tagSpan = el('span', 'font-family:var(--bw-font-mono);color:var(--bw-accent);font-weight:600;');
    tagSpan.textContent = '<' + a.tag + '>';
    label.appendChild(tagSpan);
    if (a.text) {
      label.appendChild(document.createTextNode(' "' + a.text.slice(0, 60) + (a.text.length > 60 ? '…' : '') + '"'));
    }
    var boardHint = el('span', 'color:var(--bw-fg-subtle);font-size:11px;margin-left:6px;font-family:var(--bw-font-mono);', '· ' + a.board);
    label.appendChild(boardHint);
    var close = el('span',
      'cursor:pointer;color:var(--bw-fg-subtle);font-size:16px;line-height:1;padding:0 2px;flex-shrink:0;' +
      'transition:color var(--bw-dur-fast) var(--bw-ease);',
      '×'
    );
    close.onmouseenter = function () { close.style.color = 'var(--bw-fg)'; };
    close.onmouseleave = function () { close.style.color = 'var(--bw-fg-subtle)'; };
    close.onclick = function () {
      state.attachment = null;
      clearPinnedOverlay();
      renderAttachment();
    };
    chip.appendChild(swatch);
    chip.appendChild(label);
    chip.appendChild(close);
    attachSlot.appendChild(chip);
  }

  function toggle() {
    state.open = !state.open;
    if (state.open) {
      // Render welcome BEFORE the open frame so the pop-in runs alongside the slide.
      // Skip if we're about to replay recent jobs — their bubbles will appear instead.
      if (list.children.length === 0 && state.recentJobs.length === 0) renderWelcome();
      drawer.style.transform = 'translate3d(0,0,0)';
      drawer.style.opacity = '1';
      drawer.style.pointerEvents = 'auto';
      bubble.classList.add('is-hidden');
      setTimeout(function () { input.focus(); }, 120);
    } else {
      drawer.style.transform = 'translate3d(100%,0,0)';
      drawer.style.opacity = '0';
      drawer.style.pointerEvents = 'none';
      bubble.classList.remove('is-hidden');
    }
  }

  function renderWelcome() {
    var w = el('div',
      'background:var(--bw-bg-2);border:1px solid var(--bw-line-subtle);border-radius:var(--bw-r-lg);' +
      'padding:14px 16px;font-size:13px;line-height:1.55;color:var(--bw-fg);' +
      'animation:bw-pop-in var(--bw-dur-slow) var(--bw-ease) 80ms both;'
    );
    var h = el('div', 'font-weight:600;margin-bottom:6px;color:var(--bw-accent);letter-spacing:-0.1px;', 'Ready when you are.');
    var p = el('div', 'color:var(--bw-fg-muted);',
      'I can list boards, read/edit JSX, see tokens, and render any board to PNG. ' +
      'Try: "render og-card" or "show me the hello board source".');
    w.appendChild(h);
    w.appendChild(p);
    list.appendChild(w);
  }

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (state.tweakMode) { exitTweak(); e.preventDefault(); return; }
      if (state.selectMode) { exitSelect(); e.preventDefault(); return; }
      if (state.open) { toggle(); e.preventDefault(); return; }
    }
    var t = document.activeElement;
    var inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (inField) return;
    if (e.key === 't' || e.key === 'T') { toggle(); }
    if (e.key === 's' || e.key === 'S') { e.preventDefault(); enterSelect(); }
  });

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
    if (touched === 0) {
      // Single-board view — listen on this doc.
      fn(document, null);
    }
  }

  function onMouseMove(e) {
    if (!state.selectMode && !state.tweakMode) return;
    var target = e.target;
    if (!target || target.id === 'root' ||
        target.tagName === 'HTML' || target.tagName === 'BODY' ||
        target.getAttribute && target.getAttribute('data-bw-overlay')) {
      hideAllHoverOverlays();
      return;
    }
    showHoverOverlay(target);
  }

  function onClick(e) {
    if (!state.selectMode && !state.tweakMode) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    var target = e.target;
    // ignore clicks that land on our own overlay (shouldn't happen —
    // pointer-events:none — but be defensive)
    if (target.getAttribute && target.getAttribute('data-bw-overlay')) return;

    if (state.tweakMode) {
      var info2 = extractElementInfo(target);
      pinOverlayOn(target);
      var cb = state.tweakCallback;
      exitTweak();
      if (typeof cb === 'function') {
        try { cb({ element: target, info: info2 }); } catch (err) { console.warn('[boardwright] tweak cb threw', err); }
      }
      return;
    }

    var info = extractElementInfo(target);
    state.attachment = info;
    pinOverlayOn(target);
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
    var meta = doc.querySelector('meta[name="boardwright:board"]');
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
    return {
      board: boardName,
      boardSize: { w: boardW, h: boardH },
      tag: target.tagName.toLowerCase(),
      id: target.id || null,
      classes: target.className && typeof target.className === 'string'
        ? target.className.split(/\s+/).filter(Boolean) : [],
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
      html: (target.outerHTML || '').slice(0, 500),
    };
  }

  // Iframes are pointer-events:none by default so canvas pan works over
  // boards. Pick/Tweak mode flips them on so clicks reach the board content.
  function setIframesPickable(iframe, on) {
    if (!iframe) return;
    var frame = iframe.parentElement;
    if (frame && frame.classList) frame.classList.toggle('bw-pick-on', !!on);
  }

  function enterSelect() {
    if (state.selectMode) return;
    state.selectMode = true;
    showSelectBanner();
    forEachSelectableDoc(function (doc, iframe) {
      doc.addEventListener('mousemove', onMouseMove, true);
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
    state.tweakMode = true;
    state.tweakCallback = cb;
    showTweakBanner();
    forEachSelectableDoc(function (doc, iframe) {
      doc.addEventListener('mousemove', onMouseMove, true);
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
        L.doc.removeEventListener('click', onClick, true);
        L.doc.body.style.cursor = '';
      } catch (_) {}
      setIframesPickable(L.iframe, false);
    }
    attachedListeners = [];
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
    tweakBanner.textContent = 'Tweak mode — click an element to get sliders · Esc to cancel';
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
    clearPin: clearPinnedOverlay,
    // Drop a prompt into the chat drawer and open it (commit path: "ask Claude
    // to apply these style changes to the JSX source").
    sendToChat: function (text) {
      if (!state.open) toggle();
      try { input.value = text; input.focus(); } catch (_) {}
    },
  };

  input.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
    if (e.key === 'Escape') { e.preventDefault(); toggle(); }
  });

  function addUserBubble(text, att) {
    var row = el('div', 'display:flex;justify-content:flex-end;flex-direction:column;align-items:flex-end;gap:4px;');
    if (att) {
      var preview = el('div',
        'max-width:80%;font-size:11px;color:rgba(255,255,255,0.95);' +
        'background:var(--bw-accent-press);padding:5px 10px;border-radius:10px;' +
        'font-family:var(--bw-font-mono);'
      );
      preview.textContent = '📎 <' + att.tag + '>' +
        (att.text ? ' "' + att.text.slice(0, 40) + (att.text.length > 40 ? '…' : '') + '"' : '') +
        ' · ' + att.board;
      row.appendChild(preview);
    }
    var b = el('div',
      'max-width:84%;background:var(--bw-accent);color:#fff;padding:10px 14px;border-radius:var(--bw-r-lg);' +
      'border-bottom-right-radius:var(--bw-r-xs);font-size:13.5px;line-height:1.5;' +
      'white-space:pre-wrap;word-wrap:break-word;' +
      'box-shadow:0 2px 10px rgba(0,47,167,0.24);',
      text
    );
    row.appendChild(b);
    list.appendChild(row);
    scrollDown();
  }

  function makeAssistantBubble() {
    var row = el('div', 'display:flex;flex-direction:column;gap:8px;');
    var b = el('div',
      'max-width:92%;background:var(--bw-bg-2);border:1px solid var(--bw-line-subtle);' +
      'color:var(--bw-fg);padding:10px 14px;border-radius:var(--bw-r-lg);' +
      'border-bottom-left-radius:var(--bw-r-xs);font-size:13.5px;line-height:1.55;' +
      'white-space:pre-wrap;word-wrap:break-word;'
    );
    row.appendChild(b);
    list.appendChild(row);
    return { row: row, text: b };
  }

  function makeReviewBubble(files) {
    var wrap = el('div',
      'align-self:flex-start;max-width:94%;background:var(--bw-warn-soft);' +
      'border:1px solid rgba(232,179,57,0.35);border-radius:var(--bw-r-md);' +
      'padding:10px 14px;color:var(--bw-fg);font-size:13px;line-height:1.5;'
    );
    var head = el('div', 'font-size:10.5px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;' +
      'color:var(--bw-warn-fg);margin-bottom:8px;display:flex;align-items:center;gap:8px;');
    var dot = el('span', 'width:8px;height:8px;border-radius:var(--bw-r-full);background:var(--bw-warn);' +
      'display:inline-block;animation:bw-pulse 1.4s ease-in-out infinite;flex-shrink:0;');
    head.appendChild(dot);
    head.appendChild(document.createTextNode('Review — ' + files.length + ' file' +
      (files.length === 1 ? '' : 's') + ' edited'));
    wrap.appendChild(head);
    var body = el('div', 'white-space:pre-wrap;word-wrap:break-word;color:var(--bw-fg);');
    wrap.appendChild(body);
    list.appendChild(wrap);
    scrollDown();
    return { wrap: wrap, head: head, dot: dot, body: body };
  }

  function finalizeReviewBubble(rb, lgtm) {
    if (!rb) return;
    rb.dot.style.animation = 'none';
    if (lgtm) {
      rb.dot.style.background = 'var(--bw-success)';
      rb.head.childNodes[1].nodeValue = 'Review — LGTM';
      rb.wrap.style.background = 'var(--bw-success-soft)';
      rb.wrap.style.borderColor = 'rgba(79,211,138,0.35)';
      rb.head.style.color = 'var(--bw-success-fg)';
    } else {
      rb.dot.style.background = 'var(--bw-danger)';
      rb.head.childNodes[1].nodeValue = 'Review — Issues found';
      rb.wrap.style.background = 'var(--bw-danger-soft)';
      rb.wrap.style.borderColor = 'rgba(176,27,62,0.28)';
      rb.head.style.color = 'var(--bw-danger-fg)';
    }
  }

  function makeFixNotice() {
    var notice = el('div',
      'align-self:flex-start;display:flex;align-items:center;gap:8px;' +
      'font-size:10.5px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;' +
      'color:var(--bw-warn-fg);padding:5px 12px;background:var(--bw-warn-soft);' +
      'border:1px solid rgba(232,179,57,0.35);border-radius:var(--bw-r-full);'
    );
    var ar = el('span', 'font-size:12px;letter-spacing:0;', '↻');
    notice.appendChild(ar);
    notice.appendChild(document.createTextNode('Auto-fix — addressing review findings'));
    list.appendChild(notice);
    scrollDown();
    return notice;
  }

  function makeToolCard(name, input) {
    var card = el('div',
      'align-self:flex-start;max-width:94%;background:var(--bw-bg-0);border:1px solid var(--bw-line-subtle);' +
      'border-radius:var(--bw-r-md);padding:10px 12px;font-size:11.5px;color:var(--bw-fg-muted);' +
      'font-family:var(--bw-font-mono);'
    );
    var head = el('div', 'font-weight:600;color:var(--bw-fg);margin-bottom:4px;letter-spacing:0.1px;', name);
    card.appendChild(head);
    var preview = JSON.stringify(input || {});
    if (preview.length > 140) preview = preview.slice(0, 140) + '…';
    var body = el('div', 'color:var(--bw-fg-muted);word-break:break-word;opacity:0.85;', preview);
    card.appendChild(body);
    list.appendChild(card);
    return card;
  }

  function attachImage(card, b64, mime) {
    var img = el('img',
      'display:block;margin-top:8px;max-width:100%;border-radius:var(--bw-r-sm);' +
      'border:1px solid var(--bw-line-subtle);background:var(--bw-bg-2);'
    );
    img.src = 'data:' + (mime || 'image/png') + ';base64,' + b64;
    card.appendChild(img);
    scrollDown();
  }

  function markToolError(card, msg) {
    var e = el('div',
      'margin-top:6px;color:var(--bw-danger);font-weight:600;white-space:pre-wrap;font-family:var(--bw-font-mono);',
      'Error: ' + msg
    );
    card.appendChild(e);
  }

  function markToolOk(card, text) {
    if (!text) return;
    var t = el('div', 'margin-top:6px;color:var(--bw-fg);white-space:pre-wrap;', text);
    card.appendChild(t);
  }

  function scrollDown() {
    requestAnimationFrame(function () { list.scrollTop = list.scrollHeight; });
  }

  // Consume an SSE stream (from POST /api/chat or GET /api/chat/attach).
  // Each invocation owns its own per-stream locals so concurrent reattach
  // calls don't interfere with each other.
  function consumeChatStream(resp) {
    if (!resp.ok) {
      return resp.text().then(function (t) {
        throw new Error(t || ('HTTP ' + resp.status));
      });
    }
    var asst = null;
    var toolCards = {};
    var thinkingEl = null;
    var reviewBubble = null;

    function showThinking() {
      if (thinkingEl) return;
      thinkingEl = el('div',
        'align-self:flex-start;display:flex;align-items:center;gap:8px;' +
        'color:var(--bw-fg-subtle);font-size:12px;padding:4px 2px;'
      );
      var dots = el('span',
        'display:inline-block;width:8px;height:8px;border-radius:var(--bw-r-full);' +
        'background:var(--bw-accent);animation:bw-pulse 1.4s ease-in-out infinite;'
      );
      thinkingEl.appendChild(dots);
      thinkingEl.appendChild(document.createTextNode('Claude thinking…'));
      list.appendChild(thinkingEl);
      scrollDown();
    }
    function hideThinking() {
      if (thinkingEl && thinkingEl.parentNode) thinkingEl.parentNode.removeChild(thinkingEl);
      thinkingEl = null;
    }

    var reader = resp.body.getReader();
    var decoder = new TextDecoder();
    var buf = '';

    function pump() {
      return reader.read().then(function (step) {
        if (step.done) return;
        buf += decoder.decode(step.value, { stream: true });
        var idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          var frame = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          handleFrame(frame);
        }
        return pump();
      });
    }

    function handleFrame(frame) {
      var lines = frame.split('\n');
      var id = '';
      var event = '';
      var data = '';
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.indexOf('id:') === 0) id = line.slice(3).trim();
        else if (line.indexOf('event:') === 0) event = line.slice(6).trim();
        else if (line.indexOf('data:') === 0) data += line.slice(5).trim();
      }
      if (id) {
        var n = parseInt(id, 10);
        // lastSeq tracks the LIVE (currently-running) job only. Replay of
        // earlier completed jobs during restore shouldn't clobber it.
        if (!isNaN(n) && state.activeJobId && n > state.lastSeq) state.lastSeq = n;
      }
      if (!event || !data) { saveStateSoon(); return; }
      var payload;
      try { payload = JSON.parse(data); } catch (e) { return; }

      if (event === 'job') {
        if (state.recentJobs.indexOf(payload.jobId) < 0) {
          recordNewJob(payload.jobId);
        } else {
          // Reattach replays the 'job' event; id already recorded.
          state.activeJobId = payload.jobId;
        }
      } else if (event === 'user_message') {
        addUserBubble(payload.text, payload.attachment);
      } else if (event === 'session') {
        state.sessionId = payload.sessionId;
        showThinking();
      } else if (event === 'text') {
        hideThinking();
        if (!asst) asst = makeAssistantBubble();
        asst.text.appendChild(document.createTextNode(payload.text));
        scrollDown();
        showThinking();
      } else if (event === 'tool_use') {
        hideThinking();
        var card = makeToolCard(payload.name, payload.input);
        toolCards[payload.id] = card;
        scrollDown();
        showThinking();
      } else if (event === 'tool_result') {
        var c = toolCards[payload.id];
        if (!c) return;
        if (payload.error) markToolError(c, payload.error);
        else {
          if (payload.image) attachImage(c, payload.image, payload.mime);
          if (payload.text) markToolOk(c, payload.text);
        }
      } else if (event === 'review_start') {
        hideThinking();
        asst = null;
        reviewBubble = makeReviewBubble(payload.files || []);
      } else if (event === 'review_text') {
        if (!reviewBubble) reviewBubble = makeReviewBubble([]);
        reviewBubble.body.appendChild(document.createTextNode(payload.text));
        scrollDown();
      } else if (event === 'review_tool_use') {
        if (reviewBubble) {
          var hint2 = el('div',
            'font-size:11px;color:var(--bw-warn-fg);font-family:var(--bw-font-mono);' +
            'margin-top:4px;opacity:0.8;',
            '→ ' + payload.name + (payload.input && payload.input.command
              ? ' ' + String(payload.input.command).slice(0, 60)
              : '')
          );
          reviewBubble.body.appendChild(hint2);
          scrollDown();
        }
      } else if (event === 'review_end') {
        finalizeReviewBubble(reviewBubble, !!payload.lgtm);
        reviewBubble = null;
      } else if (event === 'fix_start') {
        asst = null;
        makeFixNotice();
        showThinking();
      } else if (event === 'end') {
        hideThinking();
        asst = null;
        if (payload && payload.turns) {
          var meta = el('div',
            'font-size:10.5px;color:var(--bw-fg-subtle);align-self:flex-start;margin-top:-2px;' +
            'font-family:var(--bw-font-mono);letter-spacing:0.2px;',
            payload.turns + ' turn' + (payload.turns === 1 ? '' : 's') +
              ' · ' + ((payload.duration_ms / 1000).toFixed(1)) + 's'
          );
          list.appendChild(meta);
        }
        clearActiveJobMarker();
      } else if (event === 'error') {
        hideThinking();
        var er = el('div',
          'align-self:flex-start;max-width:94%;background:var(--bw-danger-soft);' +
          'border:1px solid rgba(176,27,62,0.28);' +
          'color:var(--bw-danger-fg);padding:10px 14px;border-radius:var(--bw-r-md);font-size:13px;' +
          'white-space:pre-wrap;',
          'Error: ' + payload.message
        );
        list.appendChild(er);
        scrollDown();
        clearActiveJobMarker();
      }
      saveStateSoon();
    }

    return pump().finally(function () {
      hideThinking();
    });
  }

  function showStreamError(err) {
    var row = el('div',
      'align-self:flex-start;max-width:94%;background:var(--bw-danger-soft);' +
      'border:1px solid rgba(176,27,62,0.28);' +
      'color:var(--bw-danger-fg);padding:10px 14px;border-radius:var(--bw-r-md);font-size:13px;' +
      'white-space:pre-wrap;',
      'Error: ' + (err && err.message ? err.message : String(err))
    );
    list.appendChild(row);
    scrollDown();
    clearActiveJobMarker();
  }

  function finishSendButton() {
    state.sending = false;
    sendBtn.style.opacity = '1';
    sendBtn.style.pointerEvents = 'auto';
    sendBtn.textContent = 'Send';
    if (state.open) input.focus();
  }

  function submit() {
    if (state.sending) return;
    var text = input.value.trim();
    if (!text) { input.focus(); return; }
    input.value = '';

    state.sending = true;
    sendBtn.style.opacity = '0.5';
    sendBtn.style.pointerEvents = 'none';
    sendBtn.textContent = '…';

    var sentAttachment = state.attachment;
    state.attachment = null;
    clearPinnedOverlay();
    renderAttachment();

    // Note: the user bubble is NOT rendered locally here. The server emits a
    // 'user_message' SSE event as the second frame, and consumeChatStream
    // renders the bubble from that — ensuring reattach after F5 rebuilds it
    // the same way.
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userMessage: text,
        sessionId: state.sessionId,
        attachment: sentAttachment,
      }),
    }).then(consumeChatStream)
      .catch(showStreamError)
      .finally(finishSendButton);
  }

  // Replay one job's event buffer from the server, rebuilding its bubbles.
  // Completed jobs' streams end on their own; the in-flight job's stream
  // stays open and continues streaming live events.
  function attachJob(jobId, since) {
    return fetch('/api/chat/attach?jobId=' + encodeURIComponent(jobId) +
                 '&since=' + (since | 0), { method: 'GET' })
      .then(function (resp) {
        if (resp.status === 404) {
          // Expired — drop from recentJobs so we don't keep asking.
          var idx = state.recentJobs.indexOf(jobId);
          if (idx >= 0) state.recentJobs.splice(idx, 1);
          saveStateSoon();
          return;
        }
        return consumeChatStream(resp);
      })
      .catch(function (err) {
        console.warn('[boardwright] attach', jobId, 'failed:', err);
      });
  }

  // After a page reload, replay each recent job's transcript from the server,
  // in order. The last one (if active) keeps streaming.
  function restoreRecentJobs() {
    if (!state.recentJobs.length) return Promise.resolve();
    state.sending = true;
    sendBtn.style.opacity = '0.5';
    sendBtn.style.pointerEvents = 'none';
    sendBtn.textContent = '…';
    var ids = state.recentJobs.slice();
    return ids.reduce(function (p, id) {
      return p.then(function () { return attachJob(id, 0); });
    }, Promise.resolve()).finally(finishSendButton);
  }

  (function restore() {
    var saved = loadSavedState();
    if (!saved) return;
    if (saved.sessionId) state.sessionId = saved.sessionId;
    if (typeof saved.lastSeq === 'number') state.lastSeq = saved.lastSeq;
    if (saved.activeJobId) state.activeJobId = saved.activeJobId;
    if (Array.isArray(saved.recentJobs)) state.recentJobs = saved.recentJobs.slice(0, MAX_RECENT_JOBS);
    if (saved.open) {
      state.open = false; // flip so toggle() turns it on
      toggle();
    }
    if (state.recentJobs.length) restoreRecentJobs();
  })();
})();
`;
