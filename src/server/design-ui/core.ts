export const CORE_SCRIPT = `
  var NAME_RE = /^[a-z0-9][a-z0-9.-]*$/;
  var state = {
    open: false,
    tab: 'installed',
    view: 'list',
    editing: null,
    installed: [],
    catalog: [],
    active: null,
    loaded: false,
    loading: false,
    search: '',
    busy: false,
  };

  function h(tag, style, text) {
    var n = document.createElement(tag);
    if (style) n.style.cssText = style;
    if (text != null) n.textContent = text;
    return n;
  }

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  var btn = document.createElement('div');
  btn.className = 'bw-design-pill';
  btn.title = 'Design systems';
  var icon = h('span', 'font-size:14px;line-height:1;opacity:0.85;letter-spacing:0;');
  icon.textContent = '◈';
  var label = h('span'); label.textContent = 'Design';
  btn.appendChild(icon); btn.appendChild(label);
  btn.onclick = function () { toggle(); };
  document.body.appendChild(btn);

  var backdrop = h('div',
    'position:fixed;inset:0;background:rgba(20,18,14,0.32);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
    'z-index:99997;display:none;align-items:center;justify-content:center;' +
    'font:13px var(--bw-font-sans);'
  );
  backdrop.onclick = function (e) { if (e.target === backdrop) toggle(); };

  var modal = h('div',
    'width:min(920px,92vw);height:min(720px,86vh);' +
    'background:var(--bw-bg-1);border:1px solid var(--bw-line);' +
    'border-radius:var(--bw-r-xl);box-shadow:var(--bw-sh-xl);' +
    'display:flex;flex-direction:column;overflow:hidden;color:var(--bw-fg);'
  );
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  var header = h('div',
    'display:flex;align-items:center;justify-content:space-between;' +
    'padding:16px 22px;border-bottom:1px solid var(--bw-line-subtle);'
  );
  var title = h('div', 'font-weight:600;font-size:14px;letter-spacing:-0.1px;');
  title.textContent = 'Design systems';
  var closeBtn = h('div',
    'cursor:pointer;width:28px;height:28px;border-radius:var(--bw-r-sm);' +
    'display:flex;align-items:center;justify-content:center;' +
    'color:var(--bw-fg-subtle);font-size:18px;line-height:1;' +
    'transition:background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);'
  );
  closeBtn.textContent = '×';
  closeBtn.onmouseenter = function () {
    closeBtn.style.background = 'var(--bw-bg-3)';
    closeBtn.style.color = 'var(--bw-fg)';
  };
  closeBtn.onmouseleave = function () {
    closeBtn.style.background = 'transparent';
    closeBtn.style.color = 'var(--bw-fg-subtle)';
  };
  closeBtn.onclick = function () { toggle(); };
  header.appendChild(title);
  header.appendChild(closeBtn);
  modal.appendChild(header);

  var tabbar = h('div',
    'display:flex;gap:2px;padding:10px 22px 0;border-bottom:1px solid var(--bw-line-subtle);'
  );
  function makeTab(key, text) {
    var t = h('div',
      'padding:10px 14px;cursor:pointer;font-size:11.5px;letter-spacing:1.2px;font-weight:500;' +
      'text-transform:uppercase;border-bottom:2px solid transparent;margin-bottom:-1px;' +
      'color:var(--bw-fg-subtle);transition:color var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease);'
    );
    t.textContent = text;
    t.onclick = function () {
      state.tab = key;
      state.view = 'list';
      state.editing = null;
      render();
    };
    t.dataset.tab = key;
    return t;
  }
  var tabInstalled = makeTab('installed', 'Installed');
  var tabCatalog = makeTab('catalog', 'Catalog');
  var tabCreate = makeTab('create', 'Create');
  tabbar.appendChild(tabInstalled);
  tabbar.appendChild(tabCatalog);
  tabbar.appendChild(tabCreate);
  modal.appendChild(tabbar);

  var statusBar = h('div',
    'padding:0 22px;font-size:12px;min-height:0;transition:padding 120ms var(--bw-ease);'
  );
  modal.appendChild(statusBar);
  function setStatus(text, kind) {
    if (!text) {
      statusBar.textContent = '';
      statusBar.style.padding = '0 22px';
      return;
    }
    statusBar.textContent = text;
    statusBar.style.padding = '10px 22px';
    statusBar.style.color =
      kind === 'ok' ? 'var(--bw-success-fg)'
      : kind === 'info' ? 'var(--bw-fg-muted)'
      : 'var(--bw-danger-fg)';
  }

  var body = h('div',
    'flex:1;overflow-y:auto;padding:18px 22px 24px;' +
    'scrollbar-width:thin;scrollbar-color:var(--bw-line-strong) transparent;'
  );
  modal.appendChild(body);

  function activeTabStyle(t, isActive) {
    t.style.color = isActive ? 'var(--bw-fg)' : 'var(--bw-fg-subtle)';
    t.style.borderColor = isActive ? 'var(--bw-accent)' : 'transparent';
  }

  function render() {
    activeTabStyle(tabInstalled, state.tab === 'installed');
    activeTabStyle(tabCatalog, state.tab === 'catalog');
    activeTabStyle(tabCreate, state.tab === 'create');
    clearChildren(body);
    if (state.view === 'editor' && state.editing) { renderEditor(); return; }
    if (state.tab === 'installed') renderInstalled();
    else if (state.tab === 'catalog') renderCatalog();
    else renderCreate();
  }

  function emptyNote(text) {
    var n = h('div',
      'color:var(--bw-fg-muted);font-size:12.5px;line-height:1.6;padding:36px 20px;text-align:center;' +
      'border:1px dashed var(--bw-line);border-radius:var(--bw-r-md);white-space:pre-line;background:var(--bw-bg-2);'
    );
    n.textContent = text;
    return n;
  }

  function row(style) {
    return h('div',
      'display:flex;align-items:center;gap:12px;' +
      'padding:12px 14px;background:var(--bw-bg-2);' +
      'border:1px solid var(--bw-line-subtle);border-radius:var(--bw-r-md);' +
      'margin-bottom:8px;transition:background var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease);' +
      (style || '')
    );
  }

  function pillBtn(text, onClick, kind) {
    var c = kind === 'danger'
      ? 'border:1px solid var(--bw-line);color:var(--bw-danger);background:transparent;'
      : kind === 'primary'
      ? 'background:var(--bw-accent);color:#fff;border:1px solid transparent;' +
        'box-shadow:0 1px 0 rgba(255,255,255,0.18) inset, 0 4px 12px rgba(0,47,167,0.22);'
      : 'border:1px solid var(--bw-line);color:var(--bw-fg-muted);background:transparent;';
    var b = h('button',
      'padding:6px 12px;border-radius:var(--bw-r-sm);font:inherit;font-size:11.5px;font-weight:500;' +
      'cursor:pointer;letter-spacing:0.1px;font-family:var(--bw-font-sans);' +
      'transition:background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease);' +
      c
    );
    b.textContent = text;
    b.onmouseenter = function () {
      if (kind === 'primary') { b.style.background = 'var(--bw-accent-hover)'; }
      else if (kind === 'danger') { b.style.background = 'var(--bw-danger-soft)'; b.style.borderColor = 'var(--bw-danger)'; }
      else { b.style.background = 'var(--bw-bg-3)'; b.style.color = 'var(--bw-fg)'; }
    };
    b.onmouseleave = function () {
      if (kind === 'primary') { b.style.background = 'var(--bw-accent)'; }
      else if (kind === 'danger') { b.style.background = 'transparent'; b.style.borderColor = 'var(--bw-line)'; }
      else { b.style.background = 'transparent'; b.style.color = 'var(--bw-fg-muted)'; }
    };
    b.onclick = function (e) { e.stopPropagation(); onClick(); };
    return b;
  }

  function toggle() {
    state.open = !state.open;
    if (state.open) {
      backdrop.style.display = 'flex';
      if (!state.loaded) reload(); else render();
    } else {
      backdrop.style.display = 'none';
      state.editing = null;
      state.view = 'list';
      setStatus('');
    }
  }

  document.addEventListener('keydown', function (e) {
    if (state.open && e.key === 'Escape') { e.preventDefault(); toggle(); }
  });
`;
