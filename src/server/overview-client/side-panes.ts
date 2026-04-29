export const OVERVIEW_SIDE_PANES_SCRIPT = String.raw`
    // The Layers pane has moved to layers-pane.ts. Components + Variables
    // remain here because they share the same global helpers (paneXxxEl
    // refs, frameMap, makeEl) and have no overlap with the layer tree.

    // ---- Components pane ------------------------------------------------
    // Lists components/*.jsx from the scaffold and inserts them into the
    // current selection (after, by default; Alt-drop = child-end). Requires
    // an active selection; prompts the user otherwise.
    var componentsCache = null;
    function renderComponentsPane() {
      if (!paneComponentsEl) return;
      paneComponentsEl.replaceChildren();
      var load = componentsCache
        ? Promise.resolve(componentsCache)
        : fetch('/__opendesignr/components.json').then(function (r) { return r.json(); }).then(function (j) {
            componentsCache = (j && j.components) || [];
            return componentsCache;
          });
      var loading = document.createElement('div');
      loading.className = 'bw-comp-empty';
      loading.textContent = 'Loading components…';
      paneComponentsEl.appendChild(loading);
      load.then(function (list) {
        paneComponentsEl.replaceChildren();
        if (!list || list.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'bw-comp-empty';
          empty.textContent = 'No components found. Add files under components/*.jsx.';
          paneComponentsEl.appendChild(empty);
          return;
        }
        for (var i = 0; i < list.length; i++) {
          (function (comp) {
            var row = document.createElement('div');
            row.className = 'bw-comp-row';
            row.draggable = true;
            var name = document.createElement('span');
            name.className = 'bw-comp-name';
            name.textContent = '<' + comp.name + ' />';
            var file = document.createElement('span');
            file.className = 'bw-comp-file';
            file.textContent = comp.file;
            row.appendChild(name);
            row.appendChild(file);
            row.addEventListener('click', function () { insertComponentAtSelection(comp, 'after'); });
            row.addEventListener('dragstart', function (e) {
              e.dataTransfer.setData('text/x-bw-component', comp.snippet);
              e.dataTransfer.effectAllowed = 'copy';
            });
            paneComponentsEl.appendChild(row);
          })(list[i]);
        }
      }).catch(function (err) {
        paneComponentsEl.replaceChildren();
        var e = document.createElement('div');
        e.className = 'bw-comp-empty';
        e.textContent = 'Failed to load: ' + (err && err.message || 'unknown');
        paneComponentsEl.appendChild(e);
      });
    }

    function insertComponentAtSelection(comp, position) {
      if (!tweakTarget || !tweakTarget.info || !tweakTarget.info.board) {
        showToast('Pick an element first', 'err');
        return;
      }
      var hint = {
        loc: tweakTarget.info.loc || null,
        text: tweakTarget.info.loc ? null : tweakTarget.info.text || null,
      };
      fetch('/__opendesignr/source-op', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: tweakTarget.info.board,
          op: 'insert',
          destHint: hint,
          position: position || 'after',
          snippet: comp.snippet,
        }),
      })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.ok) showToast('Inserted ' + comp.name, 'ok');
          else showToast('Insert failed: ' + (j && j.reason || 'unknown'), 'err');
        })
        .catch(function (err) { showToast('Network: ' + err.message, 'err'); });
    }

    // ---- Variables (design tokens) pane ─────────────────────────────────────
    // Live-edit tokens.json from the panel. Reads the Style Dictionary shape
    // via /__opendesignr/tokens-source.json, flattens to dotted paths for the
    // editor, and writes back the nested shape on save. The chokidar watcher
    // on tokens.json handles sync → tokens.js → soft reload automatically.
    var variablesState = { tree: null, dirty: false, status: '' };

    function flattenTokenTree(input, prefix, out) {
      if (!input || typeof input !== 'object') return;
      for (var k in input) {
        if (!Object.prototype.hasOwnProperty.call(input, k)) continue;
        var v = input[k];
        var path = prefix ? prefix + '.' + k : k;
        if (v && typeof v === 'object' && 'value' in v && (typeof v.value !== 'object' || v.value === null)) {
          out.push({ path: path, value: v.value, raw: v });
        } else if (v && typeof v === 'object') {
          flattenTokenTree(v, path, out);
        }
      }
    }

    function setTokenValueAtPath(tree, path, value) {
      var parts = path.split('.');
      var node = tree;
      for (var i = 0; i < parts.length - 1; i++) {
        if (!node[parts[i]] || typeof node[parts[i]] !== 'object') return false;
        node = node[parts[i]];
      }
      var leaf = node[parts[parts.length - 1]];
      if (!leaf || typeof leaf !== 'object' || !('value' in leaf)) return false;
      leaf.value = value;
      return true;
    }

    function isColorValue(v) {
      if (typeof v !== 'string') return false;
      return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v) ||
             /^rgb(a)?\s*\(/i.test(v);
    }

    function normalizeColorForInput(v) {
      if (typeof v !== 'string') return '#000000';
      if (/^#[0-9a-fA-F]{3}$/.test(v)) {
        return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
      }
      if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
      if (/^#[0-9a-fA-F]{8}$/.test(v)) return v.slice(0, 7);
      return '#000000';
    }

    function renderVariablesPane() {
      if (!paneVariablesEl) return;
      paneVariablesEl.replaceChildren();

      // Sticky header with Save button + status.
      var head = document.createElement('div');
      head.className = 'bw-var-head';
      var h = document.createElement('h4');
      h.textContent = 'Variables';
      var reloadBtn = document.createElement('button');
      reloadBtn.textContent = 'Reload';
      var saveBtn = document.createElement('button');
      saveBtn.textContent = 'Save';
      saveBtn.disabled = true;
      head.appendChild(h);
      head.appendChild(reloadBtn);
      head.appendChild(saveBtn);
      paneVariablesEl.appendChild(head);

      var status = document.createElement('div');
      status.className = 'bw-var-status';
      status.textContent = 'Loading tokens.json…';
      paneVariablesEl.appendChild(status);

      function setStatus(msg, isErr) {
        status.textContent = msg;
        status.classList.toggle('bw-var-err', !!isErr);
      }

      function markDirty() {
        variablesState.dirty = true;
        saveBtn.disabled = false;
        setStatus('Unsaved changes', false);
      }

      function loadAndRender() {
        fetch('/__opendesignr/tokens-source.json')
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j || !j.exists) {
              setStatus('No tokens/tokens.json. Create one with a token, then reload.', true);
              variablesState.tree = {};
              return;
            }
            variablesState.tree = j.tokens || {};
            variablesState.dirty = false;
            saveBtn.disabled = true;
            setStatus('', false);
            renderGroups();
          })
          .catch(function (err) { setStatus('Load failed: ' + err.message, true); });
      }

      function renderGroups() {
        // Strip any existing group nodes (keep head + status).
        var kids = Array.prototype.slice.call(paneVariablesEl.children);
        for (var i = 0; i < kids.length; i++) {
          if (kids[i] === head || kids[i] === status) continue;
          paneVariablesEl.removeChild(kids[i]);
        }
        var flat = [];
        flattenTokenTree(variablesState.tree, '', flat);
        if (flat.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'bw-var-empty';
          empty.textContent = 'tokens.json has no editable leaves. Expected shape: { color: { primary: { value: "#..." } } }';
          paneVariablesEl.appendChild(empty);
          return;
        }
        // Group by top-level key.
        var groups = {};
        for (var g = 0; g < flat.length; g++) {
          var top = flat[g].path.split('.')[0];
          if (!groups[top]) groups[top] = [];
          groups[top].push(flat[g]);
        }
        for (var key in groups) {
          var wrap = document.createElement('div');
          wrap.className = 'bw-var-group';
          var t = document.createElement('div');
          t.className = 'bw-var-group-title';
          t.textContent = key;
          wrap.appendChild(t);
          var rows = groups[key];
          for (var r = 0; r < rows.length; r++) {
            (function (row) {
              var rowEl = document.createElement('div');
              rowEl.className = 'bw-var-row';
              var name = document.createElement('span');
              name.className = 'bw-var-name';
              name.textContent = row.path;
              name.title = row.path;
              rowEl.appendChild(name);

              if (isColorValue(row.value)) {
                var sw = document.createElement('span');
                sw.className = 'bw-var-swatch';
                sw.style.background = row.value;
                rowEl.appendChild(sw);
                var color = document.createElement('input');
                color.type = 'color';
                color.className = 'bw-var-input';
                color.style.flex = '0 0 40px';
                color.style.padding = '0';
                color.style.height = '22px';
                color.value = normalizeColorForInput(row.value);
                var text = document.createElement('input');
                text.type = 'text';
                text.className = 'bw-var-input';
                text.value = row.value;
                function commit(nv) {
                  if (setTokenValueAtPath(variablesState.tree, row.path, nv)) {
                    row.value = nv;
                    sw.style.background = nv;
                    markDirty();
                  }
                }
                color.addEventListener('input', function () {
                  text.value = color.value;
                  commit(color.value);
                });
                text.addEventListener('change', function () {
                  if (isColorValue(text.value)) color.value = normalizeColorForInput(text.value);
                  commit(text.value);
                });
                rowEl.appendChild(color);
                rowEl.appendChild(text);
              } else {
                var input = document.createElement('input');
                input.type = 'text';
                input.className = 'bw-var-input';
                input.value = typeof row.value === 'string' ? row.value : String(row.value);
                input.addEventListener('change', function () {
                  var v = input.value;
                  // Auto-coerce numeric-looking strings back to number.
                  if (typeof row.value === 'number' && /^-?\d+(\.\d+)?$/.test(v)) v = parseFloat(v);
                  if (setTokenValueAtPath(variablesState.tree, row.path, v)) {
                    row.value = v;
                    markDirty();
                  }
                });
                rowEl.appendChild(input);
              }
              wrap.appendChild(rowEl);
            })(rows[r]);
          }
          paneVariablesEl.appendChild(wrap);
        }
      }

      saveBtn.addEventListener('click', function () {
        if (!variablesState.tree || !variablesState.dirty) return;
        setStatus('Saving…', false);
        fetch('/__opendesignr/tokens-source.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tokens: variablesState.tree }),
        })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j && j.ok) {
              variablesState.dirty = false;
              saveBtn.disabled = true;
              setStatus('Saved. Canvas will reload.', false);
            } else {
              setStatus('Save failed: ' + (j && j.reason || 'unknown'), true);
            }
          })
          .catch(function (err) { setStatus('Save error: ' + err.message, true); });
      });
      reloadBtn.addEventListener('click', loadAndRender);
      loadAndRender();
    }

`;
