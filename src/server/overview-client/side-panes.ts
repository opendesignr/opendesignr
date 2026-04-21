export const OVERVIEW_SIDE_PANES_SCRIPT = String.raw`
    // ---- Layers tree pane -----------------------------------------------
    // Figma-style hierarchical tree of the currently focused board (or all
    // boards if no primary pick). Each row maps to a real DOM node; click
    // selects it via onElementPicked, drag-reorders via the "move" source
    // op. Skipped tags: <script>, <style>, text-only leaves (rendered
    // inline on the parent row).
    // Exclude structural/meta tags AND svg internals — the latter aren't
    // user-manipulable at the layers level and balloon the tree into
    // thousands of rows on imported boards.
    var LAYER_SKIP = /^(script|style|meta|link|head|title|path|polygon|polyline|circle|ellipse|rect|line|defs|clippath|mask|use|stop|lineargradient|radialgradient|pattern|filter|fegaussianblur|feblend|feoffset|fecolormatrix|desc)$/i;
    // Maximum visual indent in the layer pane. Deeper nesting still renders
    // but stops pushing right — prevents 40-deep DOM trees from blowing out
    // the 340px panel with a 400px padding-left.
    var LAYER_MAX_INDENT = 14;
    // Max rows per board. Imported web pages can easily have 2000+ nodes;
    // beyond this we truncate and show a "+N more" hint.
    var LAYER_MAX_ROWS_PER_BOARD = 400;

    function layerText(node) {
      var s = '';
      for (var i = 0; i < node.childNodes.length; i++) {
        var n = node.childNodes[i];
        if (n.nodeType === 3) s += n.textContent;
      }
      s = s.replace(/\s+/g, ' ').trim();
      return s.length > 32 ? s.slice(0, 30) + '…' : s;
    }

    // True when an element is a "meaningful" layer: has a source stamp, a
    // semantic tag, visible text, or multiple children. Plain wrapper divs
    // with a single child and no loc/text collapse away.
    function isInterestingLayer(el) {
      if (el.getAttribute('data-bw-loc')) return true;
      var tag = el.tagName.toLowerCase();
      if (/^(h[1-6]|button|a|img|input|textarea|select|label|p|span|li|article|section|header|footer|nav|main|aside|svg)$/.test(tag)) return true;
      if (layerText(el)) return true;
      if (el.children.length > 1) return true;
      return false;
    }

    function renderLayersPane() {
      if (!paneLayersEl) return;
      paneLayersEl.replaceChildren();
      // Expose after first call so external bootstrap code (leftrail mount)
      // can trigger an initial render once it DOM-moves the pane.
      try { if (!window.__bwRenderLayers) window.__bwRenderLayers = renderLayersPane; } catch (_) {}
      var boards = [];
      // If a primary is picked, prioritize its board at the top but still
      // include all boards so the user can reach siblings.
      if (tweakTarget && tweakTarget.info && tweakTarget.info.board) {
        boards.push(tweakTarget.info.board);
      }
      for (var nm in frameMap) {
        if (boards.indexOf(nm) === -1) boards.push(nm);
      }
      if (boards.length === 0) {
        var none = makeEl('div', 'bw-layer-empty');
        none.textContent = 'No boards loaded yet.';
        paneLayersEl.appendChild(none);
        return;
      }
      for (var bi = 0; bi < boards.length; bi++) {
        var boardName = boards[bi];
        var header = makeEl('div', 'bw-layer-board');
        header.textContent = boardName;
        paneLayersEl.appendChild(header);
        var entry = frameMap[boardName];
        if (!entry) continue;
        var doc;
        try { doc = entry.iframe.contentDocument; } catch (_) { doc = null; }
        if (!doc || !doc.getElementById) {
          var warn = makeEl('div', 'bw-layer-empty');
          warn.textContent = '(iframe not ready)';
          paneLayersEl.appendChild(warn);
          continue;
        }
        var root = doc.getElementById('root') || doc.body;
        if (!root) continue;
        var ctx = { rows: 0 };
        renderLayerNodes(root, 0, boardName, paneLayersEl, ctx);
        if (ctx.rows >= LAYER_MAX_ROWS_PER_BOARD) {
          var more = makeEl('div', 'bw-layer-more');
          more.textContent = '… more than ' + LAYER_MAX_ROWS_PER_BOARD + ' nodes — use selection or Components panel to dig deeper.';
          paneLayersEl.appendChild(more);
        }
      }
    }

    function renderLayerNodes(node, depth, boardName, host, ctx) {
      // Skip over wrapper chains: <div>→<div>→<div> where each has exactly
      // one child and no own text & no loc. Pick the nearest interesting
      // descendant so the tree stays shallow and legible. Depth still bumps
      // once per visible row so the picked element renders at the right
      // indent relative to its siblings.
      for (var i = 0; i < node.children.length; i++) {
        if (ctx.rows >= LAYER_MAX_ROWS_PER_BOARD) return;
        var raw = node.children[i];
        if (LAYER_SKIP.test(raw.tagName)) continue;
        var child = raw;
        // Collapse a single-child non-interesting wrapper chain (max 8 hops
        // to avoid a pathological infinite loop).
        var collapsed = 0;
        while (
          collapsed < 8 &&
          child.children.length === 1 &&
          !isInterestingLayer(child)
        ) {
          child = child.children[0];
          collapsed++;
          if (LAYER_SKIP.test(child.tagName)) break;
        }
        if (LAYER_SKIP.test(child.tagName)) continue;
        (function (el) {
          ctx.rows += 1;
          var row = document.createElement('div');
          row.className = 'bw-layer-row';
          var loc = el.getAttribute('data-bw-loc');
          // Rows without a loc can't be patched or reordered — dim them so
          // the user knows they're structural only.
          if (!loc) row.classList.add('bw-layer-dimmed');
          // Indent as a rendered prefix rather than padding-left so it's
          // hard-capped and never overflows the panel width.
          var visualDepth = Math.min(depth, LAYER_MAX_INDENT);
          var overflow = depth - visualDepth;
          var indent = document.createElement('span');
          indent.className = 'bw-layer-indent';
          var pad = '';
          for (var k = 0; k < visualDepth; k++) pad += '· ';
          if (overflow > 0) pad += '+' + overflow + ' ';
          indent.textContent = pad;
          row.appendChild(indent);
          var hasChildren = el.children.length > 0;
          var chev = document.createElement('span');
          chev.className = 'bw-layer-chev';
          chev.textContent = hasChildren ? '▸' : ' ';
          row.appendChild(chev);
          var tag = document.createElement('span');
          tag.className = 'bw-layer-tag';
          tag.textContent = el.tagName.toLowerCase();
          row.appendChild(tag);
          var text = layerText(el);
          if (text) {
            var tEl = document.createElement('span');
            tEl.className = 'bw-layer-text';
            tEl.textContent = '"' + text + '"';
            row.appendChild(tEl);
          }
          if (loc) row.setAttribute('data-bw-loc', loc);
          row.setAttribute('data-bw-board', boardName);
          if (tweakTarget && tweakTarget.element === el) row.classList.add('is-selected');

          // Click → select this element.
          row.addEventListener('click', function (e) {
            e.stopPropagation();
            if (!el.ownerDocument) return;
            var meta = el.ownerDocument.querySelector('meta[name="boardwright:board"]');
            var bW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
            var bH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
            onElementPicked({
              element: el,
              info: {
                board: boardName,
                boardSize: { w: bW, h: bH },
                tag: el.tagName.toLowerCase(),
                id: el.id || null,
                classes: el.className ? String(el.className).split(' ').filter(Boolean) : [],
                text: text,
                rect: { x: 0, y: 0, w: 0, h: 0 },
                styles: {},
                html: '',
                loc: loc,
              },
            });
            renderLayersPane();
          });

          // Drag-reorder fires the "move" source op.
          row.draggable = !!loc;
          row.addEventListener('dragstart', function (e) {
            if (!loc) { e.preventDefault(); return; }
            e.dataTransfer.setData('text/x-bw-loc', loc);
            e.dataTransfer.setData('text/x-bw-board', boardName);
            e.dataTransfer.effectAllowed = 'move';
          });
          row.addEventListener('dragover', function (e) {
            if (!loc) return;
            e.preventDefault();
            row.classList.add('is-drag-over');
          });
          row.addEventListener('dragleave', function () {
            row.classList.remove('is-drag-over');
          });
          row.addEventListener('drop', function (e) {
            row.classList.remove('is-drag-over');
            var srcLoc = e.dataTransfer.getData('text/x-bw-loc');
            var srcBoard = e.dataTransfer.getData('text/x-bw-board');
            if (!srcLoc || !loc || srcLoc === loc) return;
            if (srcBoard !== boardName) { showToast('Cross-board move not supported', 'err'); return; }
            // Drop position: above midpoint = before, below = after. Alt
            // modifier = drop-into (child-end).
            var r = row.getBoundingClientRect();
            var mid = r.top + r.height / 2;
            var pos = e.altKey ? 'child-end' : (e.clientY < mid ? 'before' : 'after');
            fetch('/__boardwright/source-op', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                board: boardName,
                op: 'move',
                hint: { loc: srcLoc },
                destHint: { loc: loc },
                position: pos,
              }),
            })
              .then(function (r) { return r.json(); })
              .then(function (body) {
                if (body && body.ok) showToast('Moved', 'ok');
                else showToast((body && body.reason) || 'move failed', 'err');
              })
              .catch(function (err) { showToast((err && err.message) || 'network error', 'err'); });
          });

          host.appendChild(row);
          if (hasChildren) renderLayerNodes(el, depth + 1, boardName, host, ctx);
        })(child);
      }
    }

    // Refresh layers pane whenever selection changes so highlight tracks.
    var layersRefreshTimer = 0;
    function scheduleLayersRefresh() {
      if (layersRefreshTimer) clearTimeout(layersRefreshTimer);
      layersRefreshTimer = setTimeout(function () {
        layersRefreshTimer = 0;
        renderLayersPane();
      }, 80);
    }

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
        : fetch('/__boardwright/components.json').then(function (r) { return r.json(); }).then(function (j) {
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
      fetch('/__boardwright/source-op', {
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
    // via /__boardwright/tokens-source.json, flattens to dotted paths for the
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
        fetch('/__boardwright/tokens-source.json')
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
        fetch('/__boardwright/tokens-source.json', {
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
