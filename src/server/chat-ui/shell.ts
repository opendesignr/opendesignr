export const CHAT_SHELL_SCRIPT = String.raw`
(function () {
  var __bwWorkspaceFrame = new URLSearchParams(location.search).get('__workspace') === '1';
  if (window.self !== window.top && !__bwWorkspaceFrame) return;

  var state = {
    open: false,
    sending: false,
    sessionId: null,  // Claude Code session id — pass as resume on each turn
    attachment: null, // { board, tag, text, rect, styles, html } when user selected an element
    fileAttachments: [], // [{ name, path, url, mime, size }] — files added via +/paste/drop
    selectMode: false,
    tweakMode: false,
    canvasSelectMode: false,
    tweakCallback: null,  // function(picked) called by onClick when tweakMode is on
    canvasSelectCallback: null, // persistent overview Move-tool selection callback
    activeJobId: null, // server-assigned job id while a job is running (null after 'end'/'error')
    lastSeq: 0,        // highest SSE 'id:' seen — used to resume after F5
    recentJobs: [],    // up to N recent jobIds (oldest→newest) so we can replay transcripts on F5
    uploading: false,  // true while POST /api/upload is in flight
    reconnectAttempts: 0, // contiguous reconnect attempts since the last good frame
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
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;';
    });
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
    'display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600;letter-spacing:-0.1px;' +
    'min-width:0;flex:1 1 auto;'
  );
  var dot = el('span',
    'width:8px;height:8px;border-radius:var(--bw-r-full);background:var(--bw-accent);' +
    'box-shadow:0 0 0 3px var(--bw-accent-soft);flex:0 0 auto;'
  );
  title.appendChild(dot);
  var titleLabel = el('span', 'flex:0 0 auto;', 'Boardwright');
  title.appendChild(titleLabel);
  var providerBadge = el('span',
    'font-size:10.5px;font-weight:600;letter-spacing:0.5px;text-transform:uppercase;' +
    'color:var(--bw-fg-subtle);background:var(--bw-bg-2);border:1px solid var(--bw-line-subtle);' +
    'padding:2px 7px;border-radius:var(--bw-r-full);font-family:var(--bw-font-mono);user-select:none;' +
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto;',
    '…'
  );
  title.appendChild(providerBadge);
  header.appendChild(title);
  var providerState = null;
  var providerPickerBtn = null;
  var providerMenu = el('div',
    'position:absolute;left:18px;right:18px;bottom:104px;z-index:3;display:none;max-height:58vh;overflow:auto;' +
    'background:var(--bw-bg-1);border:1px solid var(--bw-line);border-radius:var(--bw-r-lg);' +
    'box-shadow:0 18px 42px rgba(12,10,8,0.18);padding:10px;'
  );
  drawer.appendChild(providerMenu);
  function providerLabel(id) {
    return id === 'claude' ? 'Claude' : id === 'codex' ? 'Codex' : id === 'nvidia' ? 'NVIDIA NIM' : 'OpenCode Go';
  }
  function providerShortModel(id) {
    if (!providerState || !providerState.settings) return '';
    if (id === 'claude') return providerState.settings.providers.claude.model || '';
    if (id === 'codex') return providerState.settings.providers.codex.model || '';
    if (id === 'nvidia') return providerState.settings.providers.nvidia.model || '';
    if (id === 'opencode') return providerState.settings.providers.opencode.model || '';
    return '';
  }
  function setProviderBadge() {
    if (!providerState) return;
    var id = providerState.activeProvider || providerState.id;
    var model = providerShortModel(id);
    providerBadge.textContent = 'via ' + providerLabel(id) + (model ? ' · ' + model : '');
    providerBadge.style.display = '';
    if (providerPickerBtn) providerPickerBtn.textContent = providerLabel(id) + (model ? ' · ' + model : '');
  }
  function authStatusText(id) {
    if (!providerState || !providerState.auth) return 'Unknown';
    if (id === 'codex') {
      var api = providerState.auth.codex && providerState.auth.codex.apiKey;
      var oauth = providerState.auth.codex && providerState.auth.codex.oauth;
      if (api && api.configured) return 'API key ' + api.source;
      if (oauth && oauth.authenticated) return 'OAuth ' + (oauth.mode || 'ready');
      return 'Missing login or key';
    }
    var a = providerState.auth[id];
    if (!a || !a.configured) return 'Missing key';
    return a.source === 'env' ? 'Ready from env' : 'Ready from stored key';
  }
  function patchProviderSettings(patch) {
    return fetch('/api/chat/provider', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).then(function (r) { return r.json().catch(function () { return null; }).then(function (data) {
      if (!r.ok || !data || !data.ok) throw new Error((data && data.reason) || 'Provider update failed');
      providerState = data;
      setProviderBadge();
      renderProviderMenu();
      newChat();
      return data;
    }); });
  }
  function loadProviderState() {
    return fetch('/api/chat/provider', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (info) {
        if (!info || !info.ok) {
          providerBadge.style.display = 'none';
          return null;
        }
        providerState = info;
        setProviderBadge();
        renderProviderMenu();
        return info;
      })
      .catch(function () { providerBadge.style.display = 'none'; });
  }
  function rowButton(id) {
    var active = providerState && (providerState.activeProvider || providerState.id) === id;
    return '<button data-provider-pick="' + id + '" ' + (providerState && providerState.runtime && providerState.runtime.providerLockedByCli ? 'disabled ' : '') +
      'style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 6px;padding:8px 9px;border-radius:8px;border:1px solid ' +
      (active ? 'var(--bw-accent)' : 'var(--bw-line-subtle)') + ';background:' + (active ? 'var(--bw-accent-soft)' : 'var(--bw-bg-2)') +
      ';color:var(--bw-fg);font:inherit;cursor:pointer;text-align:left;">' +
      '<span><strong style="display:block;font-size:12.5px;">' + providerLabel(id) + '</strong><span style="display:block;color:var(--bw-fg-subtle);font-size:11px;">' + authStatusText(id) + '</span></span>' +
      '<span style="font-family:var(--bw-font-mono);font-size:10.5px;color:var(--bw-fg-subtle);">' + (active ? 'active' : 'select') + '</span>' +
    '</button>';
  }
  function renderProviderMenu() {
    if (!providerState || !providerState.settings) return;
    var locked = providerState.runtime && providerState.runtime.providerLockedByCli;
    var env = providerState.env || {};
    var activeId = providerState.activeProvider || providerState.id;
    var modelEnv =
      activeId === 'claude' ? env.BOARDWRIGHT_CLAUDE_MODEL :
      activeId === 'codex' ? env.BOARDWRIGHT_CODEX_MODEL :
      activeId === 'nvidia' ? env.BOARDWRIGHT_NVIDIA_MODEL :
      env.BOARDWRIGHT_OPENCODE_MODEL;
    var currentModel = providerShortModel(activeId);
    var opts = (providerState.modelOptions && providerState.modelOptions[activeId]) || [];
    var optionHtml = opts.map(function (opt) {
      return '<option value="' + esc(opt.value) + '"' + (opt.value === currentModel ? ' selected' : '') + '>' + esc(opt.label || opt.value) + '</option>';
    }).join('');
    providerMenu.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
        '<strong style="font-size:12.5px;">Provider</strong>' +
        '<span style="font-size:11px;color:var(--bw-fg-subtle);">' + (locked ? 'locked by --provider' : 'global default') + '</span>' +
      '</div>' +
      rowButton('claude') + rowButton('codex') + rowButton('nvidia') + rowButton('opencode') +
      '<label style="display:block;margin-top:8px;color:var(--bw-fg-subtle);font-size:11px;">' + providerLabel(activeId) + ' model' + (modelEnv ? ' (env override)' : '') +
        '<select data-provider-model="' + activeId + '" ' + (modelEnv ? 'disabled ' : '') +
        'style="margin-top:4px;width:100%;border:1px solid var(--bw-line);border-radius:8px;background:var(--bw-bg-2);color:var(--bw-fg);padding:7px 8px;font:inherit;">' +
        optionHtml +
        '</select></label>';
  }
  providerMenu.onclick = function (ev) {
    ev.stopPropagation();
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-provider-pick]') : null;
    if (!t) return;
    var id = t.getAttribute('data-provider-pick');
    if (!id || (providerState && providerState.runtime && providerState.runtime.providerLockedByCli)) return;
    patchProviderSettings({ defaultProvider: id }).catch(function (e) { console.warn('[boardwright] provider switch failed:', e); });
  };
  providerMenu.onchange = function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    var modelId = t.getAttribute('data-provider-model');
    if (modelId) {
      var patch = { providers: {} };
      patch.providers[modelId] = { model: t.value };
      patchProviderSettings(patch).catch(function (e) { console.warn('[boardwright] model update failed:', e); });
    }
  };
  document.addEventListener('click', function () { providerMenu.style.display = 'none'; });
  loadProviderState();
  var actions = el('div', 'display:flex;align-items:center;gap:var(--bw-s-2);flex:0 0 auto;');
  var newChatBtn = el('div',
    'cursor:pointer;color:var(--bw-fg-subtle);font-size:12.5px;font-weight:600;' +
    'letter-spacing:0.2px;padding:4px 10px;border:1px solid var(--bw-line);' +
    'border-radius:var(--bw-r-md);background:var(--bw-bg-2);user-select:none;' +
    'white-space:nowrap;' +
    'transition:color var(--bw-dur-fast) var(--bw-ease),' +
              'border-color var(--bw-dur-fast) var(--bw-ease),' +
              'background var(--bw-dur-fast) var(--bw-ease);',
    '+ New'
  );
  newChatBtn.title = 'Start a new chat (clears context)';
  newChatBtn.onmouseenter = function () {
    newChatBtn.style.color = 'var(--bw-fg)';
    newChatBtn.style.borderColor = 'var(--bw-line-strong)';
    newChatBtn.style.background = 'var(--bw-bg-1)';
  };
  newChatBtn.onmouseleave = function () {
    newChatBtn.style.color = 'var(--bw-fg-subtle)';
    newChatBtn.style.borderColor = 'var(--bw-line)';
    newChatBtn.style.background = 'var(--bw-bg-2)';
  };
  newChatBtn.onclick = function () { newChat(); };
  actions.appendChild(newChatBtn);
  var closeBtn = el('div',
    'cursor:pointer;color:var(--bw-fg-subtle);font-size:20px;line-height:1;padding:0 4px;' +
    'transition:color var(--bw-dur-fast) var(--bw-ease);',
    '×'
  );
  closeBtn.onmouseenter = function () { closeBtn.style.color = 'var(--bw-fg)'; };
  closeBtn.onmouseleave = function () { closeBtn.style.color = 'var(--bw-fg-subtle)'; };
  closeBtn.onclick = function () { toggle(); };
  actions.appendChild(closeBtn);
  header.appendChild(actions);
  drawer.appendChild(header);

  // context/token status bar — always visible, updates after every end event
  var statusBar = el('div',
    'display:flex;align-items:center;gap:10px;padding:6px var(--bw-s-5);' +
    'border-bottom:1px solid var(--bw-line-subtle);background:var(--bw-bg-0);' +
    'font-family:var(--bw-font-mono);font-size:10.5px;letter-spacing:0.2px;' +
    'color:var(--bw-fg-subtle);'
  );
  var ctxFill = el('div',
    'height:3px;background:var(--bw-accent);width:0%;border-radius:var(--bw-r-full);' +
    'transition:width var(--bw-dur-med) var(--bw-ease),background var(--bw-dur-med) var(--bw-ease);'
  );
  var ctxTrack = el('div',
    'flex:1;height:3px;background:var(--bw-line-subtle);border-radius:var(--bw-r-full);overflow:hidden;'
  );
  ctxTrack.appendChild(ctxFill);
  var ctxLabel = el('span', 'white-space:nowrap;color:var(--bw-fg-muted);font-weight:600;', 'ctx —');
  var cacheLabel = el('span', 'white-space:nowrap;opacity:0.7;', '');
  var costLabel = el('span', 'white-space:nowrap;opacity:0.7;margin-left:auto;', '');
  statusBar.appendChild(ctxLabel);
  statusBar.appendChild(ctxTrack);
  statusBar.appendChild(cacheLabel);
  statusBar.appendChild(costLabel);
  drawer.appendChild(statusBar);

  // Session-level counters updated by the stream handler.
  state.stats = {
    peakContext: 0,        // max single-request prompt size seen (≈ conversation tokens)
    cacheRead: 0,          // cumulative cache reads across turns
    cacheCreate: 0,        // cumulative cache writes across turns
    input: 0,              // cumulative fresh (uncached) input tokens
    output: 0,             // cumulative output tokens
    costUsd: 0,            // cumulative $ cost (null if any turn priced via subscription)
    costUnknown: false,
  };

  // Sonnet 4.6 ships with a 1M context window. We render usage against it;
  // if a future model bumps this, update here.
  var CONTEXT_WINDOW = 1_000_000;

  function fmtTokens(n) {
    if (!n) return '0';
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M';
    if (n >= 10_000) return Math.round(n / 1000) + 'K';
    if (n >= 1_000) return (n / 1000).toFixed(1) + 'K';
    return String(n);
  }
  function updateStatusBar() {
    var s = state.stats;
    var pctRaw = s.peakContext / CONTEXT_WINDOW;
    var pct = Math.min(100, Math.round(pctRaw * 100));
    ctxFill.style.width = pct + '%';
    // Red if >80%, amber if >50%, accent otherwise.
    if (pctRaw > 0.8) ctxFill.style.background = 'var(--bw-danger)';
    else if (pctRaw > 0.5) ctxFill.style.background = 'var(--bw-warn)';
    else ctxFill.style.background = 'var(--bw-accent)';
    ctxLabel.textContent = 'ctx ' + fmtTokens(s.peakContext) + ' · ' + pct + '%';

    // Honest cache ratio: cacheRead as a share of ALL prompt tokens shipped
    // (fresh input + cache reads + cache writes). On the priming turn this
    // is ~0% because we just wrote the cache; on warm turns it climbs fast.
    var cacheDenom = s.cacheRead + s.input + s.cacheCreate;
    var cachePct = cacheDenom > 0 ? Math.round((100 * s.cacheRead) / cacheDenom) : 0;
    cacheLabel.textContent = 'cache ' + cachePct + '% · out ' + fmtTokens(s.output);

    if (s.costUnknown) costLabel.textContent = 'sub';
    else if (s.costUsd > 0) costLabel.textContent = '$' + s.costUsd.toFixed(3);
    else costLabel.textContent = '';
  }
  function resetStats() {
    state.stats.peakContext = 0;
    state.stats.cacheRead = 0;
    state.stats.cacheCreate = 0;
    state.stats.input = 0;
    state.stats.output = 0;
    state.stats.costUsd = 0;
    state.stats.costUnknown = false;
    updateStatusBar();
  }
  function recordTurnUsage(u, costUsd) {
    if (!u) return;
    if (typeof u.peakContext === 'number' && u.peakContext > state.stats.peakContext) {
      state.stats.peakContext = u.peakContext;
    }
    state.stats.cacheRead += u.cacheRead || 0;
    state.stats.cacheCreate += u.cacheCreate || 0;
    state.stats.input += u.input || 0;
    state.stats.output += u.output || 0;
    if (costUsd == null) state.stats.costUnknown = true;
    else state.stats.costUsd += costUsd;
    updateStatusBar();
  }
  updateStatusBar();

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
    'display:flex;gap:var(--bw-s-2);align-items:center;' +
    'background:var(--bw-bg-2);border:1px solid var(--bw-line);border-radius:var(--bw-r-lg);padding:8px 10px;' +
    'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
  );
  var input = el('textarea',
    'flex:1;border:0;outline:0;background:transparent;resize:none;' +
    'font:inherit;color:inherit;min-height:20px;max-height:160px;' +
    'font-family:var(--bw-font-sans);'
  );
  input.placeholder = 'Ask about your canvas… (⌘↩ to send)';
  input.onfocus = function () { inputWrap.style.borderColor = 'var(--bw-accent)'; };
  input.onblur = function () { inputWrap.style.borderColor = 'var(--bw-line)'; };

  // + button — opens a hidden <input type=file> so the user can pick assets
  // without leaving the drawer. Styled as a muted circular glyph that lives
  // at the left edge of the input wrap, aligned with the textarea baseline.
  var plusBtn = el('div',
    'width:26px;height:26px;border-radius:var(--bw-r-full);' +
    'display:flex;align-items:center;justify-content:center;' +
    'cursor:pointer;color:var(--bw-fg-subtle);font-size:18px;line-height:1;' +
    'border:1px solid var(--bw-line);background:var(--bw-bg-1);flex-shrink:0;' +
    'transition:color var(--bw-dur-fast) var(--bw-ease),border-color var(--bw-dur-fast) var(--bw-ease);',
    '+'
  );
  plusBtn.title = 'Attach files (images, PDF, SVG)';
  plusBtn.onmouseenter = function () {
    plusBtn.style.color = 'var(--bw-fg)';
    plusBtn.style.borderColor = 'var(--bw-line-strong)';
  };
  plusBtn.onmouseleave = function () {
    plusBtn.style.color = 'var(--bw-fg-subtle)';
    plusBtn.style.borderColor = 'var(--bw-line)';
  };
  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.multiple = true;
  fileInput.accept = 'image/*,application/pdf,.svg';
  fileInput.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;';
  plusBtn.onclick = function () { fileInput.click(); };
  fileInput.onchange = function () {
    if (fileInput.files && fileInput.files.length) addFiles(fileInput.files);
    fileInput.value = '';
  };
  var sendBtn = el('div',
    'padding:6px 14px;border-radius:var(--bw-r-md);background:var(--bw-accent);color:#fff;' +
    'font-weight:600;font-size:12.5px;cursor:pointer;flex-shrink:0;user-select:none;' +
    'letter-spacing:0.1px;font-family:var(--bw-font-sans);' +
    'box-shadow:0 1px 0 rgba(255,255,255,0.18) inset, 0 4px 12px rgba(0,47,167,0.22);' +
    'transition:background var(--bw-dur-fast) var(--bw-ease);',
    'Send'
  );
  sendBtn.onmouseenter = function () {
    if (state.sending) return;
    sendBtn.style.background = 'var(--bw-accent-hover)';
  };
  sendBtn.onmouseleave = function () {
    if (state.sending) return;
    sendBtn.style.background = 'var(--bw-accent)';
  };
  sendBtn.onclick = function () {
    // Same button does double duty: Send when idle, Stop while a job runs.
    // We only expose Stop when we have an activeJobId to abort — during the
    // tiny gap between submit() and the server's first 'job' SSE frame, the
    // button falls through to a no-op.
    if (state.sending) {
      if (state.activeJobId) abortActiveJob();
      return;
    }
    submit();
  };
  inputWrap.appendChild(plusBtn);
  inputWrap.appendChild(input);
  inputWrap.appendChild(sendBtn);
  drawer.appendChild(fileInput);

  // Attachment slot — lives ABOVE inputWrap so chips sit just over the
  // textarea (matches Cursor / ChatGPT-style attachment UI). Renders the
  // element-selection chip and any file chips side by side.
  var attachSlot = el('div',
    'margin-bottom:var(--bw-s-2);display:flex;flex-wrap:wrap;gap:6px;'
  );
  footer.appendChild(attachSlot);
  footer.appendChild(inputWrap);

  var providerControl = el('div',
    'display:flex;align-items:center;justify-content:flex-start;margin-top:8px;padding:0 2px;'
  );
  providerPickerBtn = el('button',
    'border:1px solid var(--bw-line);background:var(--bw-bg-2);color:var(--bw-fg-muted);' +
    'border-radius:var(--bw-r-md);padding:4px 8px;font:600 11px/1.2 var(--bw-font-mono);' +
    'cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
    'Provider'
  );
  providerPickerBtn.type = 'button';
  providerPickerBtn.title = 'Switch provider and model';
  providerPickerBtn.onclick = function (ev) {
    ev.stopPropagation();
    providerMenu.style.display = providerMenu.style.display === 'none' ? 'block' : 'none';
    if (providerMenu.style.display === 'block') loadProviderState();
  };
  providerControl.appendChild(providerPickerBtn);
  footer.appendChild(providerControl);

  var hint = el('div',
    'font-size:11px;color:var(--bw-fg-subtle);margin-top:8px;padding:0 2px;' +
    'display:flex;align-items:center;justify-content:center;gap:6px;letter-spacing:0.1px;',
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
  addHintKey('S', 'select');
  hint.appendChild(document.createTextNode(' · '));
  addHintKey('A', 'assets');
  hint.appendChild(document.createTextNode(' · type '));
  addHintKey('@', 'pick asset');
  footer.appendChild(hint);
  drawer.appendChild(footer);

`;
