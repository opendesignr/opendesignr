// Browser-side chat drawer. Toggle with `T` key or the coral bubble at
// top-right. Sends messages to /api/chat and streams SSE back. Disabled inside
// iframes (overview embed).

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
  };

  function el(tag, style, text) {
    var n = document.createElement(tag);
    if (style) n.style.cssText = style;
    if (text != null) n.textContent = text;
    return n;
  }

  // -- Toggle bubble (always visible) ---------------------------------
  var bubble = el('div',
    'position:fixed;top:16px;right:16px;z-index:99996;' +
    'width:44px;height:44px;border-radius:22px;cursor:pointer;' +
    'background:linear-gradient(135deg,#FF5E7E 0%,#E5345A 100%);' +
    'box-shadow:0 8px 20px rgba(229,52,90,0.28),0 2px 6px rgba(0,0,0,0.1);' +
    'display:flex;align-items:center;justify-content:center;color:#fff;' +
    'font:600 16px ui-rounded,-apple-system,"SF Pro Rounded",system-ui,sans-serif;' +
    'transition:transform 120ms ease;'
  );
  bubble.title = 'Chat with Claude (T)';
  bubble.textContent = '✦';
  bubble.onmouseenter = function () { bubble.style.transform = 'scale(1.08)'; };
  bubble.onmouseleave = function () { bubble.style.transform = 'scale(1)'; };
  bubble.onclick = function () { toggle(); };
  document.body.appendChild(bubble);

  // -- Drawer (hidden until open) -------------------------------------
  var drawer = el('div',
    'position:fixed;top:0;right:0;bottom:0;width:420px;z-index:99995;' +
    'background:#FFFBF7;' +
    'box-shadow:-24px 0 48px rgba(0,0,0,0.14),-4px 0 12px rgba(0,0,0,0.06);' +
    'display:none;flex-direction:column;' +
    'font:500 14px/1.45 ui-rounded,-apple-system,"SF Pro Rounded",system-ui,sans-serif;' +
    'color:#1F1F23;'
  );
  document.body.appendChild(drawer);

  // header
  var header = el('div',
    'padding:16px 20px;border-bottom:1px solid #ECE7DE;display:flex;' +
    'align-items:center;justify-content:space-between;'
  );
  var title = el('div',
    'display:flex;align-items:center;gap:10px;font-size:15px;font-weight:700;'
  );
  var dot = el('span',
    'width:10px;height:10px;border-radius:5px;background:#FF5E7E;' +
    'box-shadow:0 0 0 3px rgba(255,94,126,0.18);'
  );
  title.appendChild(dot);
  title.appendChild(document.createTextNode('Claude · Boardwright'));
  header.appendChild(title);
  var closeBtn = el('div',
    'cursor:pointer;color:#6A6A72;font-size:20px;line-height:1;padding:0 4px;',
    '×'
  );
  closeBtn.onclick = function () { toggle(); };
  header.appendChild(closeBtn);
  drawer.appendChild(header);

  // messages list
  var list = el('div',
    'flex:1;overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:12px;'
  );
  drawer.appendChild(list);

  // footer
  var footer = el('div',
    'border-top:1px solid #ECE7DE;padding:12px 16px;background:#fff;'
  );
  var inputWrap = el('div',
    'display:flex;gap:8px;align-items:flex-end;' +
    'background:#FAF7F2;border:1px solid #ECE7DE;border-radius:14px;padding:8px 10px;'
  );
  var input = el('textarea',
    'flex:1;border:0;outline:0;background:transparent;resize:none;' +
    'font:inherit;color:inherit;min-height:20px;max-height:160px;'
  );
  input.placeholder = 'Ask Claude about your canvas… (⌘↩ to send)';
  var sendBtn = el('div',
    'padding:6px 14px;border-radius:10px;background:#FF5E7E;color:#fff;' +
    'font-weight:600;font-size:13px;cursor:pointer;flex-shrink:0;user-select:none;',
    'Send'
  );
  sendBtn.onclick = submit;
  inputWrap.appendChild(input);
  inputWrap.appendChild(sendBtn);

  // Attachment slot — lives ABOVE inputWrap so the chip sits just over the
  // textarea (matches Cursor / ChatGPT-style attachment UI).
  var attachSlot = el('div', 'margin-bottom:8px;');
  footer.appendChild(attachSlot);
  footer.appendChild(inputWrap);

  var hint = el('div',
    'font-size:11px;color:#9A9AA2;margin-top:6px;padding:0 2px;',
    'T chat · S select element · Esc to close'
  );
  footer.appendChild(hint);
  drawer.appendChild(footer);

  function renderAttachment() {
    while (attachSlot.firstChild) attachSlot.removeChild(attachSlot.firstChild);
    if (!state.attachment) return;
    var a = state.attachment;
    var chip = el('div',
      'display:flex;align-items:center;gap:8px;padding:8px 12px;' +
      'background:#FFF0F3;border:1px solid #FFCDD8;border-radius:12px;' +
      'font-size:12px;color:#1F1F23;'
    );
    var swatch = el('span',
      'width:10px;height:10px;border-radius:2px;flex-shrink:0;background:' +
      (a.styles && a.styles.color ? a.styles.color : '#FF5E7E') + ';'
    );
    var label = el('span', 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
    var tagSpan = el('span', 'font-family:ui-monospace,Menlo,monospace;color:#E5345A;font-weight:600;');
    tagSpan.textContent = '<' + a.tag + '>';
    label.appendChild(tagSpan);
    if (a.text) {
      label.appendChild(document.createTextNode(' "' + a.text.slice(0, 60) + (a.text.length > 60 ? '…' : '') + '"'));
    }
    var boardHint = el('span', 'color:#9A9AA2;font-size:11px;margin-left:6px;', '· ' + a.board);
    label.appendChild(boardHint);
    var close = el('span',
      'cursor:pointer;color:#9A9AA2;font-size:16px;line-height:1;padding:0 2px;flex-shrink:0;',
      '×'
    );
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
    drawer.style.display = state.open ? 'flex' : 'none';
    bubble.style.display = state.open ? 'none' : 'flex';
    if (state.open) setTimeout(function () { input.focus(); }, 60);
    if (state.open && list.children.length === 0) renderWelcome();
  }

  function renderWelcome() {
    var w = el('div',
      'background:#fff;border:1px solid #ECE7DE;border-radius:14px;padding:14px 16px;' +
      'font-size:13px;line-height:1.5;color:#1F1F23;'
    );
    var h = el('div', 'font-weight:700;margin-bottom:6px;color:#FF5E7E;', 'Ready when you are.');
    var p = el('div', 'color:#6A6A72;',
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
      'background:linear-gradient(135deg,#FF5E7E 0%,#E5345A 100%);color:#fff;' +
      'padding:8px 16px;border-radius:999px;z-index:2147483646;' +
      'font:600 12px ui-rounded,-apple-system,"SF Pro Rounded",system-ui,sans-serif;' +
      'letter-spacing:0.3px;box-shadow:0 8px 20px rgba(229,52,90,0.28);' +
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
        ? 'background:rgba(255,94,126,0.18);outline:2px solid #E5345A;'
        : 'background:rgba(255,94,126,0.14);outline:2px dashed #FF5E7E;',
    ].join(';');
    var label = doc.createElement('div');
    label.className = '__bw-overlay-label';
    label.style.cssText = [
      'position:absolute',
      'top:-22px',
      'left:0',
      'background:' + (variant === 'pinned' ? '#E5345A' : '#FF5E7E'),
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

  function enterSelect() {
    if (state.selectMode) return;
    state.selectMode = true;
    showSelectBanner();
    forEachSelectableDoc(function (doc) {
      doc.addEventListener('mousemove', onMouseMove, true);
      doc.addEventListener('click', onClick, true);
      try { doc.body.style.cursor = 'crosshair'; } catch (_) {}
      attachedListeners.push({ doc: doc });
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
    forEachSelectableDoc(function (doc) {
      doc.addEventListener('mousemove', onMouseMove, true);
      doc.addEventListener('click', onClick, true);
      try { doc.body.style.cursor = 'crosshair'; } catch (_) {}
      attachedListeners.push({ doc: doc });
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
    }
    attachedListeners = [];
  }
  var tweakBanner = null;
  function showTweakBanner() {
    if (tweakBanner) return;
    tweakBanner = el('div',
      'position:fixed;top:14px;left:50%;transform:translateX(-50%);' +
      'background:#1F1F23;color:#fff;padding:8px 16px;border-radius:999px;z-index:2147483646;' +
      'font:600 12px ui-rounded,-apple-system,"SF Pro Rounded",system-ui,sans-serif;' +
      'letter-spacing:0.3px;box-shadow:0 8px 20px rgba(0,0,0,0.3);pointer-events:none;' +
      'border:1px solid rgba(255,255,255,0.12);'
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
        'background:#E5345A;padding:5px 10px;border-radius:10px;' +
        'font-family:ui-monospace,Menlo,monospace;'
      );
      preview.textContent = '📎 <' + att.tag + '>' +
        (att.text ? ' "' + att.text.slice(0, 40) + (att.text.length > 40 ? '…' : '') + '"' : '') +
        ' · ' + att.board;
      row.appendChild(preview);
    }
    var b = el('div',
      'max-width:80%;background:#FF5E7E;color:#fff;padding:10px 14px;border-radius:16px;' +
      'border-bottom-right-radius:4px;font-size:14px;white-space:pre-wrap;word-wrap:break-word;',
      text
    );
    row.appendChild(b);
    list.appendChild(row);
    scrollDown();
  }

  function makeAssistantBubble() {
    var row = el('div', 'display:flex;flex-direction:column;gap:8px;');
    var b = el('div',
      'max-width:90%;background:#fff;border:1px solid #ECE7DE;color:#1F1F23;' +
      'padding:10px 14px;border-radius:16px;border-bottom-left-radius:4px;' +
      'font-size:14px;white-space:pre-wrap;word-wrap:break-word;'
    );
    row.appendChild(b);
    list.appendChild(row);
    return { row: row, text: b };
  }

  function makeReviewBubble(files) {
    var wrap = el('div',
      'align-self:flex-start;max-width:92%;background:#FFF8E6;border:1px solid #F3D98A;' +
      'border-radius:14px;padding:10px 14px;color:#6B4A00;font-size:13px;' +
      'line-height:1.45;'
    );
    var head = el('div', 'font-size:11px;font-weight:700;letter-spacing:0.4px;' +
      'color:#8A6200;margin-bottom:6px;display:flex;align-items:center;gap:6px;');
    var dot = el('span', 'width:8px;height:8px;border-radius:4px;background:#E5A400;' +
      'display:inline-block;animation:bw-pulse 1.2s ease-in-out infinite;');
    head.appendChild(dot);
    head.appendChild(document.createTextNode('REVIEW — ' + files.length + ' file' +
      (files.length === 1 ? '' : 's') + ' edited'));
    wrap.appendChild(head);
    var body = el('div', 'white-space:pre-wrap;word-wrap:break-word;color:#1F1F23;');
    wrap.appendChild(body);
    list.appendChild(wrap);
    scrollDown();
    return { wrap: wrap, head: head, dot: dot, body: body };
  }

  function finalizeReviewBubble(rb, lgtm) {
    if (!rb) return;
    // Freeze the pulsing dot + update header color.
    rb.dot.style.animation = 'none';
    if (lgtm) {
      rb.dot.style.background = '#4FA85D';
      rb.head.childNodes[1].nodeValue = 'REVIEW — LGTM';
      rb.wrap.style.background = '#F1FBF3';
      rb.wrap.style.borderColor = '#BDE3C6';
      rb.head.style.color = '#2E6B3B';
    } else {
      rb.dot.style.background = '#E5345A';
      rb.head.childNodes[1].nodeValue = 'REVIEW — ISSUES FOUND';
      rb.wrap.style.background = '#FFF2F5';
      rb.wrap.style.borderColor = '#F5BAC7';
      rb.head.style.color = '#C62850';
    }
  }

  function makeFixNotice() {
    var notice = el('div',
      'align-self:flex-start;display:flex;align-items:center;gap:8px;' +
      'font-size:11px;font-weight:700;letter-spacing:0.4px;color:#8A6200;' +
      'padding:4px 10px;background:#FFF8E6;border:1px solid #F3D98A;' +
      'border-radius:999px;'
    );
    var ar = el('span', 'font-size:12px;', '↻');
    notice.appendChild(ar);
    notice.appendChild(document.createTextNode('AUTO-FIX — addressing review findings'));
    list.appendChild(notice);
    scrollDown();
    return notice;
  }

  function makeToolCard(name, input) {
    var card = el('div',
      'align-self:flex-start;max-width:92%;background:#FAF7F2;border:1px solid #ECE7DE;' +
      'border-radius:12px;padding:10px 12px;font-size:12px;color:#6A6A72;' +
      'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;'
    );
    var head = el('div', 'font-weight:700;color:#1F1F23;margin-bottom:3px;', name);
    card.appendChild(head);
    var preview = JSON.stringify(input || {});
    if (preview.length > 140) preview = preview.slice(0, 140) + '…';
    var body = el('div', 'color:#6A6A72;word-break:break-word;', preview);
    card.appendChild(body);
    list.appendChild(card);
    return card;
  }

  function attachImage(card, b64, mime) {
    var img = el('img',
      'display:block;margin-top:8px;max-width:100%;border-radius:10px;' +
      'border:1px solid #ECE7DE;background:#fff;'
    );
    img.src = 'data:' + (mime || 'image/png') + ';base64,' + b64;
    card.appendChild(img);
    scrollDown();
  }

  function markToolError(card, msg) {
    var e = el('div',
      'margin-top:6px;color:#E5345A;font-weight:600;white-space:pre-wrap;',
      'Error: ' + msg
    );
    card.appendChild(e);
  }

  function markToolOk(card, text) {
    if (!text) return;
    var t = el('div', 'margin-top:6px;color:#1F1F23;white-space:pre-wrap;', text);
    card.appendChild(t);
  }

  function scrollDown() {
    requestAnimationFrame(function () { list.scrollTop = list.scrollHeight; });
  }

  function submit() {
    if (state.sending) return;
    var text = input.value.trim();
    if (!text) { input.focus(); return; }
    input.value = '';
    addUserBubble(text, state.attachment);

    state.sending = true;
    sendBtn.style.opacity = '0.5';
    sendBtn.style.pointerEvents = 'none';
    sendBtn.textContent = '…';

    var asst = null;
    var toolCards = {};  // id -> DOM card
    var thinkingEl = null;
    var reviewBubble = null;

    function showThinking() {
      if (thinkingEl) return;
      thinkingEl = el('div',
        'align-self:flex-start;display:flex;align-items:center;gap:8px;' +
        'color:#9A9AA2;font-size:12px;padding:4px 2px;'
      );
      var dots = el('span',
        'display:inline-block;width:8px;height:8px;border-radius:4px;' +
        'background:#FF5E7E;animation:bw-pulse 1.2s ease-in-out infinite;'
      );
      if (!document.getElementById('bw-chat-keyframes')) {
        var kf = el('style'); kf.id = 'bw-chat-keyframes';
        kf.textContent = '@keyframes bw-pulse { 0%,100%{opacity:0.3} 50%{opacity:1} }';
        document.head.appendChild(kf);
      }
      thinkingEl.appendChild(dots);
      thinkingEl.appendChild(document.createTextNode('Claude thinking…'));
      list.appendChild(thinkingEl);
      scrollDown();
    }
    function hideThinking() {
      if (thinkingEl && thinkingEl.parentNode) thinkingEl.parentNode.removeChild(thinkingEl);
      thinkingEl = null;
    }

    var sentAttachment = state.attachment;  // capture, then clear the chip
    state.attachment = null;
    clearPinnedOverlay();
    renderAttachment();

    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userMessage: text,
        sessionId: state.sessionId,
        attachment: sentAttachment,
      }),
    }).then(function (resp) {
      if (!resp.ok) {
        return resp.text().then(function (t) { throw new Error(t || ('HTTP ' + resp.status)); });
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

      return pump();
    }).catch(function (err) {
      var row = el('div',
        'align-self:flex-start;max-width:92%;background:#FFEEF2;border:1px solid #FFBBC8;' +
        'color:#E5345A;padding:10px 14px;border-radius:14px;font-size:13px;' +
        'white-space:pre-wrap;',
        'Error: ' + (err && err.message ? err.message : String(err))
      );
      list.appendChild(row);
      scrollDown();
    }).finally(function () {
      state.sending = false;
      sendBtn.style.opacity = '1';
      sendBtn.style.pointerEvents = 'auto';
      sendBtn.textContent = 'Send';
      input.focus();
    });

    function handleFrame(frame) {
      var lines = frame.split('\n');
      var event = '';
      var data = '';
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.indexOf('event:') === 0) event = line.slice(6).trim();
        else if (line.indexOf('data:') === 0) data += line.slice(5).trim();
      }
      if (!event || !data) return;
      var payload;
      try { payload = JSON.parse(data); } catch (e) { return; }

      if (event === 'session') {
        state.sessionId = payload.sessionId;
        showThinking();
      } else if (event === 'text') {
        hideThinking();
        if (!asst) asst = makeAssistantBubble();
        asst.text.appendChild(document.createTextNode(payload.text));
        scrollDown();
        showThinking();  // keep pulsing between chunks — hide on end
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
        // Minimal inline hint — don't flood the review bubble with full cards.
        if (reviewBubble) {
          var hint2 = el('div',
            'font-size:11px;color:#8A6200;font-family:ui-monospace,Menlo,monospace;' +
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
            'font-size:10px;color:#9A9AA2;align-self:flex-start;margin-top:-4px;',
            payload.turns + ' turn' + (payload.turns === 1 ? '' : 's') +
              ' · ' + ((payload.duration_ms / 1000).toFixed(1)) + 's'
          );
          list.appendChild(meta);
        }
      } else if (event === 'error') {
        hideThinking();
        var er = el('div',
          'align-self:flex-start;max-width:92%;background:#FFEEF2;border:1px solid #FFBBC8;' +
          'color:#E5345A;padding:10px 14px;border-radius:14px;font-size:13px;' +
          'white-space:pre-wrap;',
          'Error: ' + payload.message
        );
        list.appendChild(er);
        scrollDown();
      }
    }
  }
})();
`;
