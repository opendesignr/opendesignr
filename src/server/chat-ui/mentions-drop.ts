export const CHAT_MENTIONS_DROP_SCRIPT = String.raw`
  // ------------------------------------------------------------------
  // @-mention — type @ in the textarea to filter the asset library and
  // attach a file by name. Depends on the assets drawer exposing
  // window.__bwAssets.getItems() (eager-loaded on page boot).
  // ------------------------------------------------------------------
  var mentionState = {
    active: false,
    query: '',
    anchor: -1,     // textarea index of the '@' that started the token
    items: [],
    selected: 0,
  };
  var mentionMenu = el('div',
    'position:fixed;z-index:99998;background:var(--bw-bg-1);' +
    'border:1px solid var(--bw-line);border-radius:var(--bw-r-md);' +
    'box-shadow:0 12px 30px rgba(12,10,8,0.20),0 4px 10px rgba(12,10,8,0.10);' +
    'max-height:260px;overflow-y:auto;min-width:260px;' +
    'display:none;padding:4px 0;font:500 13px/1.4 var(--bw-font-sans);'
  );
  document.body.appendChild(mentionMenu);

  function getAssetsList() {
    if (window.__bwAssets && typeof window.__bwAssets.getItems === 'function') {
      return window.__bwAssets.getItems();
    }
    return [];
  }

  function updateMention() {
    var text = input.value;
    var caret = input.selectionStart || 0;
    var upto = text.slice(0, caret);
    // @-token starts at the beginning of input OR after whitespace. Asset
    // filenames are slugified (no whitespace or '@'), so ending at either
    // keeps the match unambiguous.
    var m = /(?:^|\s)@([^\s@]*)$/.exec(upto);
    if (!m) { hideMention(); return; }
    var query = m[1];
    // Compute absolute index of '@' by re-finding the match start.
    var tokenLen = query.length + 1; // '@' + query
    var anchor = upto.length - tokenLen;
    mentionState.active = true;
    mentionState.query = query;
    mentionState.anchor = anchor;
    filterMentionItems();
  }

  function filterMentionItems() {
    var all = getAssetsList();
    var q = mentionState.query.toLowerCase();
    var matches = [];
    for (var i = 0; i < all.length; i++) {
      if (!q || all[i].name.toLowerCase().indexOf(q) >= 0) matches.push(all[i]);
      if (matches.length >= 12) break;
    }
    mentionState.items = matches;
    if (mentionState.selected >= matches.length) mentionState.selected = 0;
    renderMention();
  }

  function renderMention() {
    mentionMenu.textContent = '';
    if (!mentionState.items.length) {
      var empty = el('div',
        'padding:10px 14px;font-size:12px;color:var(--bw-fg-subtle);',
        getAssetsList().length
          ? 'No assets match @' + mentionState.query
          : 'No assets yet — upload via the Assets panel (A)'
      );
      mentionMenu.appendChild(empty);
    } else {
      for (var i = 0; i < mentionState.items.length; i++) {
        mentionMenu.appendChild(mentionRow(mentionState.items[i], i));
      }
    }
    positionMention();
    mentionMenu.style.display = 'block';
  }

  function mentionRow(item, idx) {
    var sel = idx === mentionState.selected;
    var row = el('div',
      'display:flex;align-items:center;gap:10px;padding:6px 12px;cursor:pointer;' +
      'transition:background var(--bw-dur-fast) var(--bw-ease);' +
      'background:' + (sel ? 'var(--bw-accent-soft)' : 'transparent') + ';'
    );
    if (item.mime && item.mime.indexOf('image/') === 0) {
      var img = document.createElement('img');
      img.src = item.url;
      img.alt = item.name;
      img.style.cssText =
        'width:26px;height:26px;object-fit:cover;border-radius:3px;flex-shrink:0;' +
        'background:var(--bw-bg-0);';
      row.appendChild(img);
    } else {
      var badge = el('span',
        'width:26px;height:26px;border-radius:3px;background:var(--bw-bg-0);' +
        'display:flex;align-items:center;justify-content:center;font-family:var(--bw-font-mono);' +
        'font-size:9px;color:var(--bw-fg-subtle);flex-shrink:0;',
        ((item.mime || '').split('/')[1] || 'file').slice(0, 4).toUpperCase()
      );
      row.appendChild(badge);
    }
    var name = el('span',
      'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--bw-fg);',
      item.name
    );
    row.appendChild(name);
    var size = el('span',
      'font-family:var(--bw-font-mono);font-size:10.5px;color:var(--bw-fg-subtle);',
      formatMentionSize(item.size)
    );
    row.appendChild(size);
    row.onmouseenter = function () {
      mentionState.selected = idx;
      renderMention();
    };
    row.onmousedown = function (e) {
      // Prevent focus leaving textarea before we rewrite it.
      e.preventDefault();
      selectMention(idx);
    };
    return row;
  }

  function formatMentionSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function positionMention() {
    var r = input.getBoundingClientRect();
    var width = Math.max(r.width, 260);
    mentionMenu.style.width = width + 'px';
    mentionMenu.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left)) + 'px';
    // Prefer opening upward above the textarea; this keeps the caret visible.
    mentionMenu.style.top = 'auto';
    mentionMenu.style.bottom = (window.innerHeight - r.top + 6) + 'px';
  }

  function hideMention() {
    mentionState.active = false;
    mentionState.items = [];
    mentionMenu.style.display = 'none';
  }

  function selectMention(idx) {
    var item = mentionState.items[idx];
    if (!item) return;
    var text = input.value;
    var caret = input.selectionStart || 0;
    var before = text.slice(0, mentionState.anchor);
    var after = text.slice(caret);
    var insert = '@' + item.name + ' ';
    input.value = before + insert + after;
    var newCaret = before.length + insert.length;
    try { input.setSelectionRange(newCaret, newCaret); } catch (_) {}
    input.focus();
    var dup = false;
    for (var i = 0; i < state.fileAttachments.length; i++) {
      if (state.fileAttachments[i].path === item.path) { dup = true; break; }
    }
    if (!dup) {
      state.fileAttachments.push({
        name: item.name, path: item.path, url: item.url, mime: item.mime, size: item.size,
      });
      renderAttachment();
    }
    hideMention();
  }

  // Keydown handler registered BEFORE the existing Ctrl+Enter handler so
  // Enter/Tab on an open mention menu selects instead of submitting.
  input.addEventListener('keydown', function (e) {
    if (!mentionState.active) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      mentionState.selected = Math.min(mentionState.items.length - 1, mentionState.selected + 1);
      renderMention();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      mentionState.selected = Math.max(0, mentionState.selected - 1);
      renderMention();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      if (mentionState.items.length) {
        e.preventDefault();
        e.stopPropagation();
        selectMention(mentionState.selected);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      hideMention();
    }
  });

  input.addEventListener('input', updateMention);
  input.addEventListener('click', updateMention);
  input.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' ||
        e.key === 'Home' || e.key === 'End') {
      updateMention();
    }
  });
  input.addEventListener('blur', function () {
    // Delay so mousedown→click on a row fires first.
    setTimeout(hideMention, 120);
  });
  window.addEventListener('resize', function () {
    if (mentionState.active) positionMention();
  });
  window.addEventListener('scroll', function () {
    if (mentionState.active) positionMention();
  }, true);

  // Refresh the menu in-place if the assets library changes while the menu
  // is open (e.g. upload completes via the Assets drawer).
  if (window.__bwAssets && typeof window.__bwAssets.subscribe === 'function') {
    window.__bwAssets.subscribe(function () {
      if (mentionState.active) filterMentionItems();
    });
  }

  // Paste images — filters clipboard items to File, calls addFiles. Text
  // paste falls through untouched because we only preventDefault when we
  // actually handle a file.
  input.addEventListener('paste', function (e) {
    if (!e.clipboardData) return;
    var items = e.clipboardData.items || [];
    var files = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        var f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) {
      e.preventDefault();
      addFiles(files);
    }
  });

  // Drag/drop — scoped to the drawer so it doesn't hijack the canvas. A
  // dragDepth counter prevents flicker when moving over child elements
  // (dragenter fires on each child; dragleave fires on each exit).
  var dropOverlay = el('div',
    'position:absolute;inset:0;background:rgba(0,47,167,0.10);' +
    'border:2px dashed var(--bw-accent);border-radius:var(--bw-r-md);' +
    'display:none;align-items:center;justify-content:center;' +
    'color:var(--bw-accent);font-weight:600;font-size:13px;letter-spacing:0.3px;' +
    'z-index:10;pointer-events:none;margin:8px;'
  );
  dropOverlay.textContent = 'Drop to attach';
  drawer.style.position = 'fixed';  // ensure overlay can use inset:0 relative to drawer
  drawer.appendChild(dropOverlay);

  var dragDepth = 0;
  function showDrop() { dropOverlay.style.display = 'flex'; }
  function hideDrop() { dropOverlay.style.display = 'none'; }
  function hasFiles(e) {
    var dt = e.dataTransfer;
    if (!dt) return false;
    if (dt.types) {
      for (var i = 0; i < dt.types.length; i++) {
        if (dt.types[i] === 'Files') return true;
      }
    }
    return false;
  }
  drawer.addEventListener('dragenter', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    showDrop();
  });
  drawer.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  drawer.addEventListener('dragleave', function (e) {
    if (!hasFiles(e)) return;
    dragDepth--;
    if (dragDepth <= 0) { dragDepth = 0; hideDrop(); }
  });
  drawer.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    hideDrop();
    var files = e.dataTransfer ? e.dataTransfer.files : null;
    if (files && files.length) addFiles(files);
  });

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
      document.body.classList.add('bw-chat-open');
      setTimeout(function () { input.focus(); }, 120);
    } else {
      drawer.style.transform = 'translate3d(100%,0,0)';
      drawer.style.opacity = '0';
      drawer.style.pointerEvents = 'none';
      bubble.classList.remove('is-hidden');
      document.body.classList.remove('bw-chat-open');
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

`;
