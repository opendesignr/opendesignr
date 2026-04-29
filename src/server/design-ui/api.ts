export const API_SCRIPT = String.raw`
  function api(method, path, body) {
    var opts = { method: method, headers: { 'Content-Type': 'application/json' } };
    if (body != null) opts.body = JSON.stringify(body);
    return fetch('/__opendesignr/ds' + path, opts).then(function (r) {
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
    setStatus('Creating\u2026', 'info');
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
`;
