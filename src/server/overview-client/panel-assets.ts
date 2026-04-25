export const OVERVIEW_PANEL_ASSETS_SCRIPT = String.raw`
    // --- Controls panel: reads window.BOARD_CONTROLS from each iframe via
    //     postMessage and renders input widgets here; writes back with
    //     'set-params' which triggers a soft reload inside the iframe.
    var controlsByBoard = {};   // name → { declaration, values }
    var panelBody = document.getElementById('panel-body');
    var panel = document.getElementById('panel');
    var panelTabs = document.querySelectorAll('#panel-tabs .panel-tab');
    var activePane = 'controls';
    function syncPanelState() {
      document.body.classList.toggle('bw-panel-open', panel.classList.contains('open'));
    }
    var paneAssetsEl = document.getElementById('panel-pane-assets');
    var paneLayersEl = document.getElementById('panel-pane-layers');
    var paneComponentsEl = document.getElementById('panel-pane-components');
    var paneVariablesEl = document.getElementById('panel-pane-variables');
    var paneHistoryEl = document.getElementById('panel-pane-history');
    function activatePane(name) {
      activePane = name;
      for (var i = 0; i < panelTabs.length; i++) {
        var t = panelTabs[i];
        t.classList.toggle('is-active', t.getAttribute('data-pane') === name);
      }
      var hideBody = name === 'assets' || name === 'layers' || name === 'components' || name === 'variables' || name === 'history';
      panelBody.classList.toggle('is-hidden', hideBody);
      if (paneAssetsEl) paneAssetsEl.classList.toggle('is-visible', name === 'assets');
      // Layers pane was lifted to #bw-leftrail at boot; keep the legacy class
      // in sync only when the pane is still parented under #panel, otherwise
      // the leftrail's own CSS override drives visibility.
      if (paneLayersEl && paneLayersEl.parentNode && paneLayersEl.parentNode.id === 'panel') {
        paneLayersEl.classList.toggle('is-visible', name === 'layers');
      }
      if (paneComponentsEl) paneComponentsEl.classList.toggle('is-visible', name === 'components');
      if (paneVariablesEl) paneVariablesEl.classList.toggle('is-visible', name === 'variables');
      if (paneHistoryEl) paneHistoryEl.classList.toggle('is-visible', name === 'history');
      // Always re-render layers — the pane now lives in the leftrail and is
      // always visible, so keep it fresh on any tab switch as well.
      try { if (window.__bwLayersRefresh) window.__bwLayersRefresh(); } catch (_) {}
      if (name === 'components') renderComponentsPane();
      if (name === 'variables') renderVariablesPane();
      if (name === 'history' && typeof window.__bwRenderHistoryPane === 'function') {
        try { window.__bwRenderHistoryPane(); } catch (_) {}
      }
    }
    try { window.__bwActivatePane = activatePane; } catch (_) {}
    for (var ti = 0; ti < panelTabs.length; ti++) {
      (function (tab) {
        tab.addEventListener('click', function () {
          var target = tab.getAttribute('data-pane');
          var isOpen = panel.classList.contains('open');
          if (isOpen && activePane === target) {
            panel.classList.remove('open');
          } else {
            panel.classList.add('open');
            activatePane(target);
          }
          syncPanelState();
        });
      })(panelTabs[ti]);
    }
    activatePane('controls');

    // ---- Assets pane -----------------------------------------------------
    // Library UI inside the panel. Uses window.__bwAssets (from assets-ui.js)
    // as the data layer — upload/remove/rename go through there so the chat
    // @-mention menu stays in sync.
    (function wireAssetsPane() {
      var dropEl = document.getElementById('bw-asset-drop');
      var statusEl = document.getElementById('bw-asset-status');
      var gridEl = document.getElementById('bw-asset-grid');
      var paneEl = document.getElementById('panel-pane-assets');
      var overlayEl = document.getElementById('bw-asset-drop-overlay');
      if (!dropEl || !gridEl || !paneEl) return;

      var fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.multiple = true;
      fileInput.accept = 'image/*,application/pdf,.svg';
      fileInput.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;';
      document.body.appendChild(fileInput);
      dropEl.addEventListener('click', function () { fileInput.click(); });
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files.length) doUpload(fileInput.files);
        fileInput.value = '';
      });

      function setStatus(msg, errored) {
        if (!msg) {
          statusEl.style.display = 'none';
          statusEl.textContent = '';
          return;
        }
        statusEl.style.display = 'block';
        statusEl.textContent = msg;
        statusEl.style.color = errored ? 'var(--bw-danger-fg)' : 'var(--bw-fg-subtle)';
      }

      function doUpload(fileList) {
        if (!window.__bwAssets) return;
        setStatus('Uploading ' + fileList.length + ' file' + (fileList.length === 1 ? '' : 's') + '…');
        window.__bwAssets.upload(fileList)
          .then(function (res) {
            var n = (res.files || []).length;
            setStatus('Uploaded ' + n + ' file' + (n === 1 ? '' : 's') + '.');
            setTimeout(function () { setStatus(''); }, 1800);
          })
          .catch(function (err) {
            setStatus('Upload failed: ' + (err && err.message ? err.message : err), true);
          });
      }

      function formatSize(bytes) {
        if (!bytes && bytes !== 0) return '—';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
      }

      function renderGrid(items) {
        gridEl.textContent = '';
        var emptyEl = paneEl.querySelector('.bw-asset-empty');
        if (emptyEl) emptyEl.parentNode.removeChild(emptyEl);
        if (!items.length) {
          var empty = document.createElement('div');
          empty.className = 'bw-asset-empty';
          empty.textContent = 'No assets yet. Drop files above or click to upload.';
          paneEl.insertBefore(empty, gridEl);
          return;
        }
        for (var i = 0; i < items.length; i++) gridEl.appendChild(renderTile(items[i]));
      }

      function renderTile(item) {
        var wrap = document.createElement('div');
        wrap.className = 'bw-asset-tile';
        var prev = document.createElement('div');
        prev.className = 'bw-asset-preview';
        if (/^image\//.test(item.mime)) {
          var img = document.createElement('img');
          img.src = item.url;
          img.alt = item.name;
          prev.appendChild(img);
        } else {
          prev.textContent = (item.mime || '').split('/')[1] || 'file';
        }
        wrap.appendChild(prev);

        var meta = document.createElement('div');
        meta.className = 'bw-asset-meta';
        var nm = document.createElement('div');
        nm.className = 'bw-asset-name';
        nm.title = item.name;
        nm.textContent = item.name;
        meta.appendChild(nm);
        var sub = document.createElement('div');
        sub.className = 'bw-asset-sub';
        sub.textContent = formatSize(item.size) + ' · ' + ((item.mime || '').split('/')[1] || item.mime || '');
        meta.appendChild(sub);

        var actions = document.createElement('div');
        actions.className = 'bw-asset-actions';
        actions.appendChild(makeAction('Copy', function () {
          var abs = location.origin + item.url;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(abs).catch(function () { window.prompt('Copy URL:', abs); });
          } else {
            window.prompt('Copy URL:', abs);
          }
        }));
        actions.appendChild(makeAction('Rename', function () {
          var next = window.prompt('Rename ' + item.name + ' to:', item.name);
          if (!next || next === item.name || !window.__bwAssets) return;
          window.__bwAssets.rename(item.path, next).catch(function (err) { alert('Rename failed: ' + err.message); });
        }));
        actions.appendChild(makeAction('Delete', function () {
          if (!window.confirm('Delete ' + item.name + '?') || !window.__bwAssets) return;
          window.__bwAssets.remove(item.path).catch(function (err) { alert('Delete failed: ' + err.message); });
        }, true));
        meta.appendChild(actions);

        wrap.appendChild(meta);
        return wrap;
      }

      function makeAction(label, onClick, danger) {
        var b = document.createElement('div');
        b.textContent = label;
        if (danger) b.className = 'danger';
        b.addEventListener('click', onClick);
        return b;
      }

      // Drop handler on the entire assets pane so any space accepts files.
      var dragDepth = 0;
      function hasFiles(e) {
        var dt = e.dataTransfer;
        if (!dt || !dt.types) return false;
        for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true;
        return false;
      }
      paneEl.addEventListener('dragenter', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth++;
        overlayEl.style.display = 'flex';
      });
      paneEl.addEventListener('dragover', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      });
      paneEl.addEventListener('dragleave', function (e) {
        if (!hasFiles(e)) return;
        dragDepth--;
        if (dragDepth <= 0) { dragDepth = 0; overlayEl.style.display = 'none'; }
      });
      paneEl.addEventListener('drop', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth = 0;
        overlayEl.style.display = 'none';
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          doUpload(e.dataTransfer.files);
        }
      });

      function waitForAssets() {
        if (window.__bwAssets && typeof window.__bwAssets.subscribe === 'function') {
          window.__bwAssets.subscribe(renderGrid);
        } else {
          setTimeout(waitForAssets, 60);
        }
      }
      waitForAssets();
    })();

    function sendParams(name, values) {
      var entry = frameMap[name];
      if (!entry) return;
      try {
        entry.iframe.contentWindow.postMessage({ __bw: 1, kind: 'set-params', values: values }, '*');
      } catch (_) {}
      var slot = controlsByBoard[name];
      if (slot) slot.values = Object.assign({}, slot.values, values);
    }

    function makeEl(tag, cls, text) {
      var el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text !== undefined && text !== null) el.textContent = String(text);
      return el;
    }

    function buildControlRow(bname, key, spec, current) {
      var type = spec.type || 'text';
      var row = makeEl('div', 'ctl-row');
      var label = makeEl('label');
      label.appendChild(makeEl('span', null, spec.label || key));
      var valSpan = null;
      if (type === 'range' || type === 'number') {
        valSpan = makeEl('span', 'val', current !== undefined ? current : (spec.default ?? ''));
        label.appendChild(valSpan);
      }
      row.appendChild(label);

      var input;
      var def = current !== undefined ? current : spec.default;
      if (type === 'range' || type === 'number') {
        input = document.createElement('input');
        input.type = type === 'range' ? 'range' : 'number';
        if (spec.min !== undefined) input.min = String(spec.min);
        if (spec.max !== undefined) input.max = String(spec.max);
        if (spec.step !== undefined) input.step = String(spec.step);
        input.value = String(def ?? 0);
      } else if (type === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        input.value = String(def ?? '#000000');
      } else if (type === 'boolean' || type === 'bool' || type === 'checkbox') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!def;
      } else if (type === 'select' && Array.isArray(spec.options)) {
        input = document.createElement('select');
        for (var i3 = 0; i3 < spec.options.length; i3++) {
          var opt = spec.options[i3];
          var val = typeof opt === 'object' ? opt.value : opt;
          var lbl = typeof opt === 'object' ? (opt.label || opt.value) : opt;
          var o = document.createElement('option');
          o.value = String(val);
          o.textContent = String(lbl);
          if (String(val) === String(def)) o.selected = true;
          input.appendChild(o);
        }
      } else {
        input = document.createElement('input');
        input.type = 'text';
        input.value = String(def ?? '');
      }
      input.setAttribute('data-ctl', key);
      input.setAttribute('data-board', bname);

      var evName = (type === 'range' || type === 'color') ? 'input' : 'change';
      input.addEventListener(evName, function () {
        var v = input.type === 'checkbox' ? input.checked
              : input.type === 'range' || input.type === 'number' ? Number(input.value)
              : input.value;
        if (valSpan) valSpan.textContent = String(v);
        var patch = {}; patch[key] = v;
        sendParams(bname, patch);
      });
      row.appendChild(input);
      return row;
    }

`;
