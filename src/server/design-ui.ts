// Browser-side design-system manager. Adds a pill button to the overview.
// Clicking opens a modal with three tabs: Installed / Catalog / Create — plus
// an inline DESIGN.md editor (textarea + Save). Talks to /__boardwright/ds/*.
// Disabled inside iframes (iframes host boards, not overview chrome).
//
// Styling references /__boardwright/ui-tokens.css so the modal shares the
// overview's dark design system (same surfaces, type scale, accent).

export const DESIGN_UI_SCRIPT = String.raw`
(function () {
  if (window.self !== window.top) return;

  var NAME_RE = /^[a-z0-9][a-z0-9.\-]*$/;
  var state = {
    open: false,
    tab: 'installed',        // 'installed' | 'catalog' | 'create'
    view: 'list',            // 'list' | 'editor'
    editing: null,           // { name, original, content, dirty }
    installed: [],
    catalog: [],
    active: null,            // name of DS injected into every chat turn, or null
    loaded: false,
    loading: false,
    search: '',
    busy: false,             // for import/new/delete — disables buttons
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

  // -------------------- Button ----------------------------------------
  // Styling + hover + rail offset come from .bw-design-pill in ui-tokens.css.
  var btn = document.createElement('div');
  btn.className = 'bw-design-pill';
  btn.title = 'Design systems';
  var icon = h('span', 'font-size:14px;line-height:1;opacity:0.85;letter-spacing:0;');
  icon.textContent = '◈';
  var label = h('span'); label.textContent = 'Design';
  btn.appendChild(icon); btn.appendChild(label);
  btn.onclick = function () { toggle(); };
  document.body.appendChild(btn);

  // -------------------- Modal shell -----------------------------------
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

  // -------------------- Renderers --------------------------------------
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

  function renderInstalled() {
    if (state.loading) {
      body.appendChild(emptyNote('Loading…'));
      return;
    }
    if (state.installed.length === 0) {
      body.appendChild(emptyNote(
        'No DESIGN.md files yet.\n\nUse the Catalog tab to import a curated one, or Create a custom one.'
      ));
      return;
    }
    for (var i = 0; i < state.installed.length; i++) {
      (function (entry) {
        var isActive = state.active === entry.name;
        var r = row(isActive ? 'border-color:var(--bw-accent);background:var(--bw-accent-soft);' : '');
        r.style.cursor = 'pointer';
        r.onmouseenter = function () {
          if (isActive) return;
          r.style.background = 'var(--bw-bg-3)'; r.style.borderColor = 'var(--bw-line)';
        };
        r.onmouseleave = function () {
          if (isActive) {
            r.style.background = 'var(--bw-accent-soft)'; r.style.borderColor = 'var(--bw-accent)';
          } else {
            r.style.background = 'var(--bw-bg-2)'; r.style.borderColor = 'var(--bw-line-subtle)';
          }
        };
        r.onclick = function () { openEditor(entry.name); };
        var left = h('div', 'flex:1;min-width:0;');
        var name = h('div',
          'font-weight:600;font-size:13px;color:var(--bw-fg);letter-spacing:-0.1px;' +
          'display:flex;align-items:center;gap:8px;'
        );
        var tag = h('span',
          'font-size:9.5px;padding:2px 7px;border-radius:var(--bw-r-full);letter-spacing:1px;font-weight:500;' +
          'text-transform:uppercase;font-family:var(--bw-font-sans);' +
          (entry.curated
            ? 'background:var(--bw-accent-soft);color:var(--bw-accent);border:1px solid rgba(0,47,167,0.22);'
            : 'background:var(--bw-bg-1);color:var(--bw-fg-muted);border:1px solid var(--bw-line);')
        );
        tag.textContent = entry.curated ? 'curated' : 'custom';
        var slugSpan = h('span', 'font-family:var(--bw-font-mono);font-size:12.5px;'); slugSpan.textContent = entry.name;
        name.appendChild(slugSpan); name.appendChild(tag);
        if (isActive) {
          var activeTag = h('span',
            'font-size:9.5px;padding:2px 7px;border-radius:var(--bw-r-full);letter-spacing:1px;font-weight:600;' +
            'text-transform:uppercase;font-family:var(--bw-font-sans);' +
            'background:var(--bw-accent);color:#fff;border:1px solid transparent;'
          );
          activeTag.textContent = 'active';
          name.appendChild(activeTag);
        }
        var head = h('div',
          'font-size:12px;color:var(--bw-fg-muted);margin-top:4px;line-height:1.4;' +
          'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
        );
        head.textContent = entry.headline;
        left.appendChild(name); left.appendChild(head);
        r.appendChild(left);
        if (isActive) {
          r.appendChild(pillBtn('Unset', function () { setActive(null); }));
        } else {
          r.appendChild(pillBtn('Use', function () { setActive(entry.name); }, 'primary'));
        }
        r.appendChild(pillBtn('Edit', function () { openEditor(entry.name); }));
        r.appendChild(pillBtn('Delete', function () { confirmDelete(entry.name); }, 'danger'));
        body.appendChild(r);
      })(state.installed[i]);
    }
  }

  function renderCatalog() {
    var wrap = h('div', 'display:flex;flex-direction:column;gap:12px;');
    var search = h('input',
      'background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
      'padding:9px 14px;border-radius:var(--bw-r-md);color:var(--bw-fg);font:inherit;font-size:13px;' +
      'font-family:var(--bw-font-sans);outline:none;' +
      'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
    );
    search.type = 'text';
    search.placeholder = 'Search curated systems…';
    search.value = state.search;
    search.onfocus = function () { search.style.borderColor = 'var(--bw-accent)'; };
    search.onblur = function () { search.style.borderColor = 'var(--bw-line)'; };
    search.oninput = function () { state.search = search.value.toLowerCase(); renderCatalogList(); };
    wrap.appendChild(search);
    var listEl = h('div'); wrap.appendChild(listEl);
    body.appendChild(wrap);

    function renderCatalogList() {
      clearChildren(listEl);
      var q = state.search.trim();
      var filtered = state.catalog.filter(function (e) {
        if (!q) return true;
        return e.slug.toLowerCase().indexOf(q) !== -1
          || e.description.toLowerCase().indexOf(q) !== -1;
      });
      if (filtered.length === 0) {
        listEl.appendChild(emptyNote('No matches.'));
        return;
      }
      for (var i = 0; i < filtered.length; i++) {
        (function (e) {
          var r = row();
          r.onmouseenter = function () { r.style.background = 'var(--bw-bg-3)'; r.style.borderColor = 'var(--bw-line)'; };
          r.onmouseleave = function () { r.style.background = 'var(--bw-bg-2)'; r.style.borderColor = 'var(--bw-line-subtle)'; };
          var left = h('div', 'flex:1;min-width:0;');
          var name = h('div', 'font-weight:600;font-size:13px;color:var(--bw-fg);font-family:var(--bw-font-mono);letter-spacing:-0.1px;');
          name.textContent = e.slug;
          var desc = h('div',
            'font-size:12px;color:var(--bw-fg-muted);margin-top:4px;line-height:1.4;' +
            'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--bw-font-sans);'
          );
          desc.textContent = e.description;
          left.appendChild(name); left.appendChild(desc);
          r.appendChild(left);
          if (e.installed) {
            r.appendChild(pillBtn('Re-import', function () { addFromCatalog(e.slug, true); }));
          } else {
            r.appendChild(pillBtn('Import', function () { addFromCatalog(e.slug, false); }, 'primary'));
          }
          listEl.appendChild(r);
        })(filtered[i]);
      }
    }
    renderCatalogList();
  }

  function renderCreate() {
    var wrap = h('div', 'max-width:480px;');
    var p = h('p', 'color:var(--bw-fg-muted);font-size:13px;line-height:1.6;margin:0 0 20px;');
    p.textContent = 'Scaffold a blank DESIGN.md (9-section Stitch format) under ./design-systems/<name>/. Then edit it here or tell the chat drawer what you want it to look like.';
    wrap.appendChild(p);
    var label2 = h('div', 'font-size:10.5px;color:var(--bw-fg-subtle);text-transform:uppercase;letter-spacing:1.4px;margin-bottom:8px;font-weight:600;');
    label2.textContent = 'Name';
    wrap.appendChild(label2);
    var input = h('input',
      'background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
      'padding:9px 14px;border-radius:var(--bw-r-md);color:var(--bw-fg);font:inherit;font-size:13px;' +
      'font-family:var(--bw-font-mono);outline:none;width:100%;box-sizing:border-box;margin-bottom:8px;' +
      'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
    );
    input.type = 'text';
    input.placeholder = 'my-brand';
    input.autofocus = true;
    input.onfocus = function () { input.style.borderColor = 'var(--bw-accent)'; };
    input.onblur = function () { input.style.borderColor = 'var(--bw-line)'; };
    var hint = h('div', 'font-size:11.5px;color:var(--bw-fg-subtle);margin-bottom:20px;line-height:1.5;');
    hint.textContent = 'Lowercase letters, digits, dots, or dashes. Example: my-brand, acme, team.internal';
    wrap.appendChild(input);
    wrap.appendChild(hint);
    var submit = pillBtn('Create DESIGN.md', function () {
      var v = input.value.trim();
      if (!NAME_RE.test(v)) {
        setStatus('Invalid name — use lowercase letters, digits, dots, or dashes.');
        return;
      }
      createBlank(v);
    }, 'primary');
    submit.style.padding = '10px 20px';
    submit.style.fontSize = '13px';
    wrap.appendChild(submit);
    body.appendChild(wrap);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submit.click();
    });
    setTimeout(function () { input.focus(); }, 0);
  }

  function renderEditor() {
    body.style.padding = '18px 22px 22px';
    var head = h('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;gap:12px;');
    var left = h('div', 'display:flex;align-items:center;gap:10px;min-width:0;flex:1;');
    var back = h('button',
      'padding:6px 12px;border-radius:var(--bw-r-sm);font:inherit;font-size:11.5px;font-weight:500;' +
      'cursor:pointer;background:transparent;border:1px solid var(--bw-line);' +
      'color:var(--bw-fg-muted);font-family:var(--bw-font-sans);flex-shrink:0;' +
      'transition:background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);'
    );
    back.textContent = '← Back';
    back.onmouseenter = function () { back.style.background = 'var(--bw-bg-3)'; back.style.color = 'var(--bw-fg)'; };
    back.onmouseleave = function () { back.style.background = 'transparent'; back.style.color = 'var(--bw-fg-muted)'; };
    back.onclick = function () { closeEditor(); };
    var name = h('span', 'font-weight:500;font-size:12.5px;color:var(--bw-fg);font-family:var(--bw-font-mono);' +
      'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;');
    name.textContent = 'design-systems/' + state.editing.name + '/DESIGN.md';
    left.appendChild(back); left.appendChild(name);
    head.appendChild(left);
    var right = h('div', 'display:flex;gap:10px;align-items:center;flex-shrink:0;');
    var dirty = h('span', 'font-size:10.5px;color:var(--bw-warn);letter-spacing:1.2px;text-transform:uppercase;font-weight:600;');
    dirty.textContent = state.editing.dirty ? 'unsaved' : '';
    var saveBtn = pillBtn('Save', function () { saveEditor(); }, 'primary');
    right.appendChild(dirty);
    right.appendChild(saveBtn);
    head.appendChild(right);
    body.appendChild(head);

    var ta = h('textarea',
      'width:100%;box-sizing:border-box;min-height:calc(86vh - 280px);' +
      'background:var(--bw-bg-0);border:1px solid var(--bw-line);' +
      'border-radius:var(--bw-r-md);padding:16px 18px;color:var(--bw-fg);' +
      'font:13px/1.55 var(--bw-font-mono);' +
      'resize:vertical;outline:none;' +
      'transition:border-color var(--bw-dur-fast) var(--bw-ease);'
    );
    ta.value = state.editing.content;
    ta.spellcheck = false;
    ta.onfocus = function () { ta.style.borderColor = 'var(--bw-accent)'; };
    ta.onblur = function () { ta.style.borderColor = 'var(--bw-line)'; };
    ta.oninput = function () {
      state.editing.content = ta.value;
      var d = state.editing.content !== state.editing.original;
      if (d !== state.editing.dirty) {
        state.editing.dirty = d;
        dirty.textContent = d ? 'unsaved' : '';
      }
    };
    ta.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault(); saveEditor();
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        var s = ta.selectionStart, eSel = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(eSel);
        ta.selectionStart = ta.selectionEnd = s + 2;
        ta.dispatchEvent(new Event('input'));
      }
    });
    body.appendChild(ta);
  }

  // -------------------- API calls -------------------------------------
  function api(method, path, body) {
    var opts = { method: method, headers: { 'Content-Type': 'application/json' } };
    if (body != null) opts.body = JSON.stringify(body);
    return fetch('/__boardwright/ds' + path, opts).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok || j.ok === false) {
          var msg = (j && j.reason) ? j.reason : ('HTTP ' + r.status);
          throw new Error(msg);
        }
        return j;
      });
    });
  }

  function reload() {
    state.loading = true;
    render();
    return api('GET', '/index').then(function (data) {
      state.installed = data.installed || [];
      state.catalog = data.catalog || [];
      state.active = (typeof data.active === 'string' && data.active) ? data.active : null;
      state.loaded = true;
      state.loading = false;
      render();
    }).catch(function (err) {
      state.loading = false;
      setStatus('Load failed: ' + err.message);
    });
  }

  function setActive(name) {
    if (state.busy) return;
    state.busy = true;
    var label = name ? name : '(none)';
    setStatus('Setting active → ' + label + '…', 'info');
    api('PUT', '/active', { name: name })
      .then(function (data) {
        state.active = (data && typeof data.active === 'string') ? data.active : null;
        state.busy = false;
        setStatus(name ? ('Active: ' + name) : 'Cleared active DS.', 'ok');
        render();
        setTimeout(function () { setStatus(''); }, 1500);
      })
      .catch(function (err) {
        state.busy = false;
        setStatus('Set active failed: ' + err.message);
      });
  }

  function openEditor(name) {
    setStatus('');
    api('GET', '/file?name=' + encodeURIComponent(name)).then(function (data) {
      state.editing = { name: name, original: data.content, content: data.content, dirty: false };
      state.view = 'editor';
      render();
    }).catch(function (err) { setStatus('Open failed: ' + err.message); });
  }

  function closeEditor() {
    if (state.editing && state.editing.dirty) {
      if (!window.confirm('Discard unsaved changes?')) return;
    }
    state.editing = null;
    state.view = 'list';
    setStatus('');
    render();
  }

  function saveEditor() {
    if (!state.editing) return;
    var name = state.editing.name;
    var content = state.editing.content;
    setStatus('Saving…', 'info');
    api('PUT', '/file?name=' + encodeURIComponent(name), { content: content })
      .then(function () {
        state.editing.original = content;
        state.editing.dirty = false;
        setStatus('Saved.', 'ok');
        render();
        setTimeout(function () { setStatus(''); }, 1500);
      })
      .catch(function (err) { setStatus('Save failed: ' + err.message); });
  }

  function addFromCatalog(slug, force) {
    if (state.busy) return;
    state.busy = true;
    setStatus('Importing ' + slug + ' via npx getdesign (this may take a few seconds)…', 'info');
    api('POST', '/add', { slug: slug, force: !!force })
      .then(function () {
        setStatus('Imported ' + slug + '.', 'ok');
        state.busy = false;
        state.tab = 'installed';
        return reload().then(function () { setTimeout(function () { setStatus(''); }, 1500); });
      })
      .catch(function (err) {
        state.busy = false;
        setStatus('Import failed: ' + err.message);
      });
  }

  function createBlank(name) {
    if (state.busy) return;
    state.busy = true;
    setStatus('Creating…', 'info');
    api('POST', '/new', { name: name })
      .then(function () {
        state.busy = false;
        return reload().then(function () {
          setStatus('');
          openEditor(name);
        });
      })
      .catch(function (err) {
        state.busy = false;
        setStatus('Create failed: ' + err.message);
      });
  }

  function confirmDelete(name) {
    if (!window.confirm('Delete design-systems/' + name + '/ ? This cannot be undone.')) return;
    setStatus('Deleting…', 'info');
    api('POST', '/remove', { name: name })
      .then(function () { setStatus('Deleted.', 'ok'); return reload(); })
      .then(function () { setTimeout(function () { setStatus(''); }, 1000); })
      .catch(function (err) { setStatus('Delete failed: ' + err.message); });
  }

  // -------------------- Toggle ----------------------------------------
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
})();
`;
