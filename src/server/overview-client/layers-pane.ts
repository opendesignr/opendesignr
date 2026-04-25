// Figma-style layers panel: every JSX element in the focused board is one
// row, with rename / hide / lock state persisted to source attributes
// (data-bw-name, data-bw-hidden, data-bw-locked). Drag-reparent, multi-
// select, search, keyboard nav, virtualized scroll. Replaces the
// heuristics-driven tree that used to live in side-panes.ts.
//
// This file is a String.raw template — the contents run inside the
// overview iframe context where `frameMap`, `tweakTarget`, `additionalPicks`,
// `onElementPicked`, `showToast`, `clearAllSecondaries`, and the `__bw*`
// globals from selection-core / boot are all available.

export const OVERVIEW_LAYERS_PANE_SCRIPT = String.raw`
    // ---- Layers v2: full Figma-grade panel ------------------------------
    // Tag set we never want as a row: scripts/styles/SVG internals/<head>
    // contents. The tree shows everything else 1-to-1 with the JSX source.
    var BW_LP_SKIP = /^(script|style|meta|link|head|title|path|polygon|polyline|circle|ellipse|rect|line|defs|clippath|mask|use|stop|lineargradient|radialgradient|pattern|filter|fegaussianblur|feblend|feoffset|fecolormatrix|desc)$/i;
    var BW_LP_ROW_HEIGHT = 24;
    var BW_LP_OVERSCAN = 6;
    var BW_LP_INDENT_PX = 14;

    // Persistent (across renders within a session) state.
    var bwLpExpanded = Object.create(null); // id → true
    var bwLpFlat = [];                       // visible flat list
    var bwLpTrees = [];                      // last-rendered tree set (one per board) — keyboard handler reuses these instead of rebuilding
    var bwLpSearch = '';
    var bwLpRenameTarget = null;             // { id, el, loc, board }
    var bwLpDragging = null;                 // { sourceLoc, board, sourceEl }
    var bwLpScrollEl = null;
    var bwLpRowsEl = null;
    var bwLpSpacerEl = null;
    var bwLpSearchInputEl = null;
    var bwLpDropIndicatorEl = null;
    var bwLpKeyboardWired = false;

    function bwLpId(el, board, parentId, index) {
      var loc = el.getAttribute && el.getAttribute('data-bw-loc');
      if (loc) return 'loc:' + loc;
      return (parentId || ('root:' + board)) + '/' + index;
    }

    // True when the element should be a row in the layers panel.
    function bwLpKeep(el) {
      if (!el || el.nodeType !== 1) return false;
      if (BW_LP_SKIP.test(el.tagName)) return false;
      // Layers panel adds outline elements / overlays at runtime — those
      // carry data-bw-internal so we hide them from the tree.
      if (el.getAttribute && el.getAttribute('data-bw-internal')) return false;
      return true;
    }

    // Auto-display name when the user hasn't set data-bw-name. Mirrors how
    // Figma names auto-generated frames: tag + first class or id, falling
    // back to the (truncated) text content.
    function bwLpAutoName(el) {
      var tag = el.tagName.toLowerCase();
      var cls = el.className && typeof el.className === 'string'
        ? el.className.split(/\s+/).filter(Boolean)[0]
        : null;
      if (el.id) return tag + '#' + el.id;
      if (cls) return tag + '.' + cls;
      var t = '';
      for (var i = 0; i < el.childNodes.length; i++) {
        var n = el.childNodes[i];
        if (n.nodeType === 3 && n.textContent) { t += n.textContent; break; }
      }
      t = t.replace(/\s+/g, ' ').trim();
      if (t) return tag + ' "' + (t.length > 24 ? t.slice(0, 22) + '…' : t) + '"';
      return tag;
    }

    function bwLpDisplayName(el) {
      var custom = el.getAttribute && el.getAttribute('data-bw-name');
      if (custom) return custom;
      return bwLpAutoName(el);
    }

    function bwLpIsComponent(el) {
      // bw-runtime stamps data-bw-component on PascalCase JSX components.
      // Fall back to capitalized tag heuristic for older runtimes.
      if (el.getAttribute && el.getAttribute('data-bw-component')) return true;
      return /^[A-Z]/.test(el.tagName) && el.tagName !== el.tagName.toLowerCase();
    }

    function bwLpBuildTree(boardName) {
      var entry = frameMap['board:' + boardName] || frameMap[boardName];
      if (!entry) return null;
      var doc;
      try { doc = entry.iframe.contentDocument; } catch (_) { return null; }
      if (!doc || !doc.getElementById) return null;
      var root = doc.getElementById('root') || doc.body;
      if (!root) return null;
      var nodes = [];
      var byId = Object.create(null);
      function build(el, depth, parentId, parentNode) {
        var indexInParent = 0;
        for (var i = 0; i < el.children.length; i++) {
          var c = el.children[i];
          if (!bwLpKeep(c)) continue;
          var id = bwLpId(c, boardName, parentId, indexInParent++);
          var node = {
            id: id,
            el: c,
            tag: c.tagName.toLowerCase(),
            loc: c.getAttribute('data-bw-loc') || null,
            board: boardName,
            depth: depth,
            isComponent: bwLpIsComponent(c),
            hidden: c.hasAttribute && c.hasAttribute('data-bw-hidden'),
            locked: c.hasAttribute && c.hasAttribute('data-bw-locked'),
            customName: c.getAttribute('data-bw-name'),
            children: [],
            parentId: parentId,
          };
          if (depth === 0 && bwLpExpanded[id] === undefined) bwLpExpanded[id] = true;
          nodes.push(node);
          byId[id] = node;
          if (parentNode) parentNode.children.push(node);
          build(c, depth + 1, id, node);
        }
      }
      build(root, 0, null, null);
      return { nodes: nodes, roots: nodes.filter(function (n) { return n.depth === 0; }), byId: byId };
    }

    // Filter: for a search query, mark nodes that match and force-expand
    // their ancestors. Returns Set-like of visible IDs.
    function bwLpComputeSearchVisible(tree, query) {
      var q = (query || '').trim().toLowerCase();
      if (!q) return null;
      var visible = Object.create(null);
      for (var i = 0; i < tree.nodes.length; i++) {
        var n = tree.nodes[i];
        var name = (n.customName || bwLpAutoName(n.el)).toLowerCase();
        if (name.indexOf(q) !== -1 || n.tag.indexOf(q) !== -1) {
          visible[n.id] = true;
          // Walk ancestors, force-mark visible + expand them.
          var cursor = n;
          while (cursor && cursor.parentId) {
            var parent = tree.byId[cursor.parentId];
            if (!parent) break;
            visible[parent.id] = true;
            bwLpExpanded[parent.id] = true;
            cursor = parent;
          }
        }
      }
      return visible;
    }

    // Walk visible-flat: respect expanded set + search filter.
    function bwLpFlatten(trees, searchVisible) {
      var out = [];
      function walk(node) {
        if (searchVisible && !searchVisible[node.id]) return;
        out.push(node);
        if (bwLpExpanded[node.id]) {
          for (var i = 0; i < node.children.length; i++) walk(node.children[i]);
        }
      }
      for (var t = 0; t < trees.length; t++) {
        var roots = trees[t].roots;
        for (var i = 0; i < roots.length; i++) walk(roots[i]);
      }
      return out;
    }

    function bwLpIsSelected(node) {
      if (tweakTarget && tweakTarget.element === node.el) return true;
      for (var i = 0; i < additionalPicks.length; i++) {
        if (additionalPicks[i].element === node.el) return true;
      }
      return false;
    }

    function bwLpIsPrimary(node) {
      return tweakTarget && tweakTarget.element === node.el;
    }

    // Build a hint object the source-op route can resolve. Without a loc
    // the element wasn't authored by the user; refuse mutation upstream.
    function bwLpHintFor(node) {
      if (node.loc) return { loc: node.loc };
      return null;
    }

    // Construct the picked.info shape onElementPicked expects. Selection-core
    // re-snapshots computed styles itself, so the rect/styles/html placeholders
    // here just satisfy the contract.
    function bwLpInfoFor(node) {
      var doc = node.el.ownerDocument;
      var meta = doc && doc.querySelector('meta[name="boardwright:board"]');
      var bW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
      var bH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
      var cls = node.el.className && typeof node.el.className === 'string'
        ? node.el.className.split(/\s+/).filter(Boolean)
        : [];
      return {
        board: node.board,
        boardSize: { w: bW, h: bH },
        tag: node.tag,
        id: node.el.id || null,
        classes: cls,
        text: '',
        rect: { x: 0, y: 0, w: 0, h: 0 },
        styles: {},
        html: '',
        loc: node.loc,
      };
    }

    // Send a single or batch op. The 'ops' arg is an array of { op, hint, ... }
    // payloads sharing the same board context. Returns the parsed body.
    function bwLpDispatch(boardName, ops) {
      if (!ops || !ops.length) return Promise.resolve({ ok: false, reason: 'empty' });
      var body = ops.length === 1
        ? Object.assign({ board: boardName }, ops[0])
        : { board: boardName, ops: ops };
      return fetch('/__boardwright/source-op', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then(function (r) { return r.json(); });
    }

    function bwLpHandleResponse(label, body) {
      if (body && body.ok) {
        if (label) showToast(label, 'ok');
        return true;
      }
      var reason = (body && body.reason) || 'failed';
      if (Array.isArray(body && body.results)) {
        var failed = body.results.filter(function (r) { return r && !r.ok; });
        if (failed.length) reason = failed[0].reason || reason;
      }
      showToast((label ? label + ': ' : '') + reason, 'err');
      return false;
    }

    // ---- Bulk op helpers ---------------------------------------------------
    function bwLpSelectedNodes(tree) {
      var out = [];
      var seen = Object.create(null);
      function add(el) {
        for (var i = 0; i < tree.nodes.length; i++) {
          if (tree.nodes[i].el === el && !seen[tree.nodes[i].id]) {
            out.push(tree.nodes[i]);
            seen[tree.nodes[i].id] = true;
            return;
          }
        }
      }
      if (tweakTarget && tweakTarget.element) add(tweakTarget.element);
      for (var i = 0; i < additionalPicks.length; i++) add(additionalPicks[i].element);
      return out;
    }

    // Run the same op shape against every selected node, grouped per board.
    // makeOp(node) returns the per-node payload (or null to skip). label is
    // the toast string. afterAll runs once everything resolves.
    function bwLpBulkOp(tree, label, makeOp, afterAll) {
      var nodes = bwLpSelectedNodes(tree);
      if (!nodes.length) return;
      var byBoard = Object.create(null);
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        var op = makeOp(n);
        if (!op) continue;
        if (!byBoard[n.board]) byBoard[n.board] = [];
        byBoard[n.board].push(op);
      }
      var pending = [];
      for (var b in byBoard) {
        pending.push(bwLpDispatch(b, byBoard[b]).then(function (body) {
          bwLpHandleResponse(label, body);
        }));
      }
      if (afterAll) Promise.all(pending).then(afterAll);
    }

    function bwLpDeleteSelected(tree) {
      bwLpBulkOp(tree, 'Deleted',
        function (n) { var h = bwLpHintFor(n); return h ? { op: 'remove', hint: h } : null; },
        function () {
          try { clearAllSecondaries(); } catch (_) {}
          try { if (typeof window.__bwClearSelection === 'function') window.__bwClearSelection(); } catch (_) {}
        }
      );
    }

    function bwLpDuplicateSelected(tree) {
      bwLpBulkOp(tree, 'Duplicated',
        function (n) { var h = bwLpHintFor(n); return h ? { op: 'duplicate', hint: h } : null; }
      );
    }

    function bwLpToggleHidden(tree) {
      var sel = bwLpSelectedNodes(tree);
      var willHide = sel.some(function (n) { return !n.hidden; });
      bwLpBulkOp(tree, willHide ? 'Hidden' : 'Shown', function (n) {
        var h = bwLpHintFor(n);
        return h ? { op: 'set-attr', hint: h, attrName: 'data-bw-hidden', value: willHide } : null;
      });
    }

    function bwLpToggleLocked(tree) {
      var sel = bwLpSelectedNodes(tree);
      var willLock = sel.some(function (n) { return !n.locked; });
      bwLpBulkOp(tree, willLock ? 'Locked' : 'Unlocked', function (n) {
        var h = bwLpHintFor(n);
        return h ? { op: 'set-attr', hint: h, attrName: 'data-bw-locked', value: willLock } : null;
      });
    }

    // Wraps each selected element in its own <div>. Proper "wrap-many-as-one"
    // needs sibling+contiguity proofs — out of scope for v1.
    function bwLpGroupSelected(tree) {
      bwLpBulkOp(tree, 'Grouped',
        function (n) { var h = bwLpHintFor(n); return h ? { op: 'wrap', hint: h, wrapperName: 'div' } : null; }
      );
    }

    function bwLpRename(node, newName) {
      var hint = bwLpHintFor(node);
      if (!hint) return Promise.resolve({ ok: false, reason: 'no source location' });
      var trimmed = (newName || '').trim();
      var op = {
        op: 'set-attr',
        hint: hint,
        attrName: 'data-bw-name',
        value: trimmed.length > 0 ? trimmed : null,
      };
      return bwLpDispatch(node.board, [op]).then(function (body) {
        bwLpHandleResponse(trimmed ? 'Renamed' : 'Cleared name', body);
        return body;
      });
    }

    // ---- Drag and drop ----------------------------------------------------
    function bwLpEnsureDropIndicator() {
      if (bwLpDropIndicatorEl) return bwLpDropIndicatorEl;
      var ind = document.createElement('div');
      ind.className = 'bw-lp-drop-indicator';
      ind.style.position = 'absolute';
      ind.style.left = '0';
      ind.style.right = '0';
      ind.style.height = '2px';
      ind.style.background = 'var(--bw-accent)';
      ind.style.pointerEvents = 'none';
      ind.style.display = 'none';
      ind.style.zIndex = '5';
      bwLpDropIndicatorEl = ind;
      return ind;
    }

    function bwLpDropPosition(row, e) {
      var r = row.getBoundingClientRect();
      var y = e.clientY - r.top;
      if (y < r.height * 0.25) return 'before';
      if (y > r.height * 0.75) return 'after';
      return 'child-end';
    }

    // Move dispatch: drop onto destination at given position.
    function bwLpHandleDrop(srcLoc, board, destNode, position) {
      if (!destNode || !destNode.loc) {
        showToast('Destination has no source location', 'err');
        return;
      }
      if (srcLoc === destNode.loc) return;
      bwLpDispatch(board, [{
        op: 'move',
        hint: { loc: srcLoc },
        destHint: { loc: destNode.loc },
        position: position,
      }]).then(function (body) { bwLpHandleResponse('Moved', body); });
    }

    // ---- Inline rename ----------------------------------------------------
    function bwLpStartRename(node, nameSpan) {
      if (!node.loc) {
        showToast('No source loc — cannot rename', 'err');
        return;
      }
      bwLpRenameTarget = { id: node.id, board: node.board, loc: node.loc };
      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'bw-lp-rename';
      input.value = node.customName || '';
      input.placeholder = bwLpAutoName(node.el);
      nameSpan.replaceWith(input);
      input.focus();
      input.select();
      var committed = false;
      function commit() {
        if (committed) return;
        committed = true;
        bwLpRenameTarget = null;
        bwLpRename(node, input.value).then(function () {
          // Source change → soft reload → __bwLayersRefresh after iframe load.
        });
      }
      function cancel() {
        if (committed) return;
        committed = true;
        bwLpRenameTarget = null;
        bwLpRefresh();
      }
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
        e.stopPropagation();
      });
      input.addEventListener('blur', commit);
    }

    // ---- Row construction -------------------------------------------------
    function bwLpRowHasChildren(node) {
      return node.children && node.children.length > 0;
    }

    function bwLpBuildRow(node, top) {
      var row = document.createElement('div');
      row.className = 'bw-lp-row';
      row.dataset.id = node.id;
      row.style.top = top + 'px';
      row.style.height = BW_LP_ROW_HEIGHT + 'px';
      if (bwLpIsSelected(node)) row.classList.add('is-selected');
      if (bwLpIsPrimary(node)) row.classList.add('is-primary');
      if (node.hidden) row.classList.add('is-hidden');
      if (node.locked) row.classList.add('is-locked');
      if (!node.loc) row.classList.add('is-dimmed');

      // Indent block.
      var indent = document.createElement('span');
      indent.className = 'bw-lp-indent';
      indent.style.width = (node.depth * BW_LP_INDENT_PX) + 'px';
      row.appendChild(indent);

      // Chevron.
      var chev = document.createElement('button');
      chev.className = 'bw-lp-chev';
      chev.type = 'button';
      var hasKids = bwLpRowHasChildren(node);
      chev.textContent = hasKids ? (bwLpExpanded[node.id] ? '▾' : '▸') : '';
      chev.disabled = !hasKids;
      chev.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!hasKids) return;
        bwLpExpanded[node.id] = !bwLpExpanded[node.id];
        bwLpRefresh();
      });
      row.appendChild(chev);

      // Type icon (component vs html).
      var icon = document.createElement('span');
      icon.className = 'bw-lp-icon';
      icon.textContent = node.isComponent ? '◆' : '▢';
      row.appendChild(icon);

      // Display name.
      var nameSpan = document.createElement('span');
      nameSpan.className = 'bw-lp-name';
      nameSpan.textContent = node.customName || bwLpAutoName(node.el);
      if (!node.customName) nameSpan.classList.add('is-auto');
      nameSpan.addEventListener('dblclick', function (e) {
        e.stopPropagation();
        bwLpStartRename(node, nameSpan);
      });
      row.appendChild(nameSpan);

      // Eye / hidden toggle.
      var eye = document.createElement('button');
      eye.className = 'bw-lp-action bw-lp-eye';
      eye.type = 'button';
      eye.title = node.hidden ? 'Show' : 'Hide';
      eye.textContent = node.hidden ? '⊘' : '◉';
      eye.disabled = !node.loc;
      eye.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!node.loc) return;
        bwLpDispatch(node.board, [{
          op: 'set-attr',
          hint: { loc: node.loc },
          attrName: 'data-bw-hidden',
          value: !node.hidden,
        }]).then(function (body) { bwLpHandleResponse(node.hidden ? 'Shown' : 'Hidden', body); });
      });
      row.appendChild(eye);

      // Lock toggle.
      var lock = document.createElement('button');
      lock.className = 'bw-lp-action bw-lp-lock';
      lock.type = 'button';
      lock.title = node.locked ? 'Unlock' : 'Lock';
      lock.textContent = node.locked ? '⚿' : '⚯';
      lock.disabled = !node.loc;
      lock.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!node.loc) return;
        bwLpDispatch(node.board, [{
          op: 'set-attr',
          hint: { loc: node.loc },
          attrName: 'data-bw-locked',
          value: !node.locked,
        }]).then(function (body) { bwLpHandleResponse(node.locked ? 'Unlocked' : 'Locked', body); });
      });
      row.appendChild(lock);

      // Click → select. Cmd/Ctrl-click adds to selection. Shift-click extends
      // a contiguous range from current primary to clicked.
      row.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!node.el.ownerDocument) return;
        var info = bwLpInfoFor(node);
        if (e.shiftKey && tweakTarget) {
          bwLpRangeSelect(node, info);
        } else if ((e.metaKey || e.ctrlKey) && tweakTarget) {
          onElementPicked({ shiftKey: true, element: node.el, info: info });
        } else {
          onElementPicked({ element: node.el, info: info });
        }
      });

      // Drag.
      row.draggable = !!node.loc && !node.locked;
      row.addEventListener('dragstart', function (e) {
        if (!node.loc) { e.preventDefault(); return; }
        bwLpDragging = { sourceLoc: node.loc, board: node.board, sourceEl: node.el };
        e.dataTransfer.setData('text/x-bw-loc', node.loc);
        e.dataTransfer.setData('text/x-bw-board', node.board);
        e.dataTransfer.effectAllowed = 'move';
      });
      row.addEventListener('dragover', function (e) {
        if (!bwLpDragging || bwLpDragging.board !== node.board) return;
        if (bwLpDragging.sourceLoc === node.loc) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        var pos = bwLpDropPosition(row, e);
        var ind = bwLpEnsureDropIndicator();
        if (!ind.parentNode) bwLpScrollEl.appendChild(ind);
        ind.style.display = 'block';
        var top = parseFloat(row.style.top) || 0;
        if (pos === 'before') {
          ind.style.top = top + 'px';
          ind.style.height = '2px';
          ind.style.background = 'var(--bw-accent)';
        } else if (pos === 'after') {
          ind.style.top = (top + BW_LP_ROW_HEIGHT - 1) + 'px';
          ind.style.height = '2px';
          ind.style.background = 'var(--bw-accent)';
        } else {
          ind.style.top = top + 'px';
          ind.style.height = BW_LP_ROW_HEIGHT + 'px';
          ind.style.background = 'rgba(0,47,167,0.18)';
        }
      });
      row.addEventListener('drop', function (e) {
        if (!bwLpDragging || bwLpDragging.board !== node.board) return;
        e.preventDefault();
        var pos = bwLpDropPosition(row, e);
        var srcLoc = bwLpDragging.sourceLoc;
        bwLpDragging = null;
        if (bwLpDropIndicatorEl) bwLpDropIndicatorEl.style.display = 'none';
        bwLpHandleDrop(srcLoc, node.board, node, pos);
      });

      return row;
    }

    function bwLpRangeSelect(targetNode, targetInfo) {
      // Find primary's index in the visible flat list, range-select to clicked.
      if (!tweakTarget || !tweakTarget.element) {
        onElementPicked({ element: targetNode.el, info: targetInfo });
        return;
      }
      var primaryIdx = -1, targetIdx = -1;
      for (var i = 0; i < bwLpFlat.length; i++) {
        if (bwLpFlat[i].el === tweakTarget.element) primaryIdx = i;
        if (bwLpFlat[i].id === targetNode.id) targetIdx = i;
      }
      if (primaryIdx === -1 || targetIdx === -1) {
        onElementPicked({ shiftKey: true, element: targetNode.el, info: targetInfo });
        return;
      }
      var lo = Math.min(primaryIdx, targetIdx);
      var hi = Math.max(primaryIdx, targetIdx);
      // Clear secondaries first; re-add range. Primary stays.
      try { clearAllSecondaries(); } catch (_) {}
      for (var k = lo; k <= hi; k++) {
        var n = bwLpFlat[k];
        if (n.el === tweakTarget.element) continue;
        onElementPicked({ shiftKey: true, element: n.el, info: bwLpInfoFor(n) });
      }
    }

    // ---- Virtualized render -----------------------------------------------
    function bwLpRender(paneEl) {
      paneEl.replaceChildren();
      // Sticky header with search + collapse-all.
      var head = document.createElement('div');
      head.className = 'bw-lp-head';
      var searchInput = document.createElement('input');
      searchInput.type = 'text';
      searchInput.placeholder = 'Search layers…';
      searchInput.className = 'bw-lp-search';
      searchInput.value = bwLpSearch;
      searchInput.addEventListener('input', function () {
        bwLpSearch = searchInput.value;
        bwLpRefresh({ keepFocus: true });
      });
      bwLpSearchInputEl = searchInput;
      head.appendChild(searchInput);
      var collapseBtn = document.createElement('button');
      collapseBtn.type = 'button';
      collapseBtn.className = 'bw-lp-headbtn';
      collapseBtn.title = 'Collapse all';
      collapseBtn.textContent = '⇲';
      collapseBtn.addEventListener('click', function () {
        bwLpExpanded = Object.create(null);
        bwLpRefresh();
      });
      head.appendChild(collapseBtn);
      paneEl.appendChild(head);

      // Boards we have iframes for. Prioritize the focused (selected) board.
      var boards = [];
      var primaryBoard = (tweakTarget && tweakTarget.info && tweakTarget.info.board) || null;
      if (primaryBoard && (frameMap['board:' + primaryBoard] || frameMap[primaryBoard])) {
        boards.push(primaryBoard);
      }
      for (var k in frameMap) {
        if (k.indexOf('board:') === 0) {
          var bn = k.slice(6);
          if (boards.indexOf(bn) === -1) boards.push(bn);
        } else if (k.indexOf('video:') !== 0) {
          // Legacy unprefixed key — treat as board for back-compat.
          if (boards.indexOf(k) === -1) boards.push(k);
        }
      }

      if (boards.length === 0) {
        var none = document.createElement('div');
        none.className = 'bw-lp-empty';
        none.textContent = 'No boards loaded yet.';
        paneEl.appendChild(none);
        return;
      }

      var trees = [];
      for (var bi = 0; bi < boards.length; bi++) {
        var t = bwLpBuildTree(boards[bi]);
        if (t) trees.push(t);
      }
      if (trees.length === 0) {
        var warn = document.createElement('div');
        warn.className = 'bw-lp-empty';
        warn.textContent = '(iframes not ready)';
        paneEl.appendChild(warn);
        return;
      }

      // Search filter resolves per-tree, then we union the visible IDs.
      var allVisible = null;
      if (bwLpSearch.trim()) {
        allVisible = Object.create(null);
        for (var ti = 0; ti < trees.length; ti++) {
          var v = bwLpComputeSearchVisible(trees[ti], bwLpSearch);
          if (v) {
            for (var key in v) allVisible[key] = true;
          }
        }
      }

      bwLpTrees = trees;
      bwLpFlat = bwLpFlatten(trees, allVisible);

      var scrollEl = document.createElement('div');
      scrollEl.className = 'bw-lp-scroll';
      bwLpScrollEl = scrollEl;
      var spacer = document.createElement('div');
      spacer.className = 'bw-lp-spacer';
      spacer.style.position = 'relative';
      spacer.style.height = (bwLpFlat.length * BW_LP_ROW_HEIGHT) + 'px';
      bwLpSpacerEl = spacer;
      var rowsLayer = document.createElement('div');
      rowsLayer.className = 'bw-lp-rows';
      rowsLayer.style.position = 'absolute';
      rowsLayer.style.left = '0';
      rowsLayer.style.right = '0';
      rowsLayer.style.top = '0';
      bwLpRowsEl = rowsLayer;
      spacer.appendChild(rowsLayer);
      scrollEl.appendChild(spacer);
      paneEl.appendChild(scrollEl);

      // Search highlight retains caret position.
      if (bwLpSearchInputEl && document.activeElement === bwLpSearchInputEl) {
        // already focused — no-op
      }

      function paint() {
        var top = scrollEl.scrollTop;
        var height = scrollEl.clientHeight;
        var firstIdx = Math.max(0, Math.floor(top / BW_LP_ROW_HEIGHT) - BW_LP_OVERSCAN);
        var lastIdx = Math.min(bwLpFlat.length, Math.ceil((top + height) / BW_LP_ROW_HEIGHT) + BW_LP_OVERSCAN);
        rowsLayer.replaceChildren();
        for (var i = firstIdx; i < lastIdx; i++) {
          var n = bwLpFlat[i];
          var row = bwLpBuildRow(n, i * BW_LP_ROW_HEIGHT);
          rowsLayer.appendChild(row);
        }
      }
      scrollEl.addEventListener('scroll', paint, { passive: true });
      paint();
      // Auto-scroll selected primary into view.
      if (tweakTarget && tweakTarget.element) {
        for (var fi = 0; fi < bwLpFlat.length; fi++) {
          if (bwLpFlat[fi].el === tweakTarget.element) {
            var targetTop = fi * BW_LP_ROW_HEIGHT;
            if (targetTop < scrollEl.scrollTop || targetTop + BW_LP_ROW_HEIGHT > scrollEl.scrollTop + scrollEl.clientHeight) {
              scrollEl.scrollTop = Math.max(0, targetTop - 60);
            }
            break;
          }
        }
      }
    }

    // ---- Lifecycle --------------------------------------------------------
    var bwLpRefreshTimer = 0;
    function bwLpRefreshNow() {
      bwLpRefreshTimer = 0;
      var pane = document.getElementById('panel-pane-layers');
      if (!pane) return;
      // Don't blow away rename input mid-edit. (Refreshes can race when the
      // server's soft-reload fires while the input is open.)
      if (bwLpRenameTarget) return;
      var keepFocus = bwLpSearchInputEl && document.activeElement === bwLpSearchInputEl;
      var caret = keepFocus ? [bwLpSearchInputEl.selectionStart, bwLpSearchInputEl.selectionEnd] : null;
      bwLpRender(pane);
      if (keepFocus && bwLpSearchInputEl) {
        bwLpSearchInputEl.focus();
        if (caret) try { bwLpSearchInputEl.setSelectionRange(caret[0], caret[1]); } catch (_) {}
      }
    }
    function bwLpRefresh(opts) {
      if (bwLpRefreshTimer) clearTimeout(bwLpRefreshTimer);
      bwLpRefreshTimer = setTimeout(bwLpRefreshNow, (opts && opts.immediate) ? 0 : 60);
    }

    // ---- Keyboard ---------------------------------------------------------
    function bwLpHandleKey(e) {
      // Only act when the layers pane has visible focus context — primarily
      // when the search input or a row is focused, or when the layers tab
      // is the active leftrail section. Simplest gate: ignore if focus is
      // in any input/textarea unless it's our search input.
      var ae = document.activeElement;
      var inOurSearch = ae === bwLpSearchInputEl;
      var inOtherEdit = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable);
      if (inOtherEdit && !inOurSearch) return;
      if (bwLpRenameTarget) return; // input owns keys

      // Reuse the last-rendered tree set instead of re-walking the iframe DOM
      // on every keypress. Falls back to a fresh build if the panel hasn't
      // rendered yet (key fired before first paint).
      var tree = bwLpTrees[0];
      if (!tree) {
        var primaryBoard = (tweakTarget && tweakTarget.info && tweakTarget.info.board) || null;
        tree = primaryBoard ? bwLpBuildTree(primaryBoard) : null;
        if (!tree) {
          for (var k in frameMap) {
            if (k.indexOf('board:') === 0) { tree = bwLpBuildTree(k.slice(6)); break; }
          }
        }
        if (!tree) return;
      }

      var meta = e.metaKey || e.ctrlKey;
      var key = e.key;
      if ((key === 'Backspace' || key === 'Delete') && tweakTarget && !inOurSearch) {
        e.preventDefault();
        bwLpDeleteSelected(tree);
      } else if (meta && (key === 'd' || key === 'D')) {
        e.preventDefault();
        bwLpDuplicateSelected(tree);
      } else if (meta && (key === 'g' || key === 'G')) {
        e.preventDefault();
        bwLpGroupSelected(tree);
      } else if (meta && (key === 'h' || key === 'H')) {
        e.preventDefault();
        bwLpToggleHidden(tree);
      } else if (meta && (key === 'l' || key === 'L')) {
        e.preventDefault();
        bwLpToggleLocked(tree);
      } else if (key === 'F2' || (key === 'Enter' && !inOurSearch && tweakTarget)) {
        // Trigger rename on the primary selection.
        for (var i = 0; i < bwLpFlat.length; i++) {
          if (tweakTarget && bwLpFlat[i].el === tweakTarget.element) {
            var row = bwLpRowsEl && bwLpRowsEl.querySelector('[data-id="' + bwLpFlat[i].id + '"]');
            var nameSpan = row && row.querySelector('.bw-lp-name');
            if (nameSpan) {
              e.preventDefault();
              bwLpStartRename(bwLpFlat[i], nameSpan);
            }
            break;
          }
        }
      } else if (key === 'ArrowUp' || key === 'ArrowDown') {
        if (!bwLpFlat.length || inOurSearch) return;
        e.preventDefault();
        var idx = -1;
        for (var j = 0; j < bwLpFlat.length; j++) {
          if (tweakTarget && bwLpFlat[j].el === tweakTarget.element) { idx = j; break; }
        }
        var nextIdx = key === 'ArrowDown' ? Math.min(bwLpFlat.length - 1, idx + 1) : Math.max(0, idx - 1);
        if (nextIdx === -1) nextIdx = 0;
        var pick = bwLpFlat[nextIdx];
        if (!pick) return;
        onElementPicked({ element: pick.el, info: bwLpInfoFor(pick) });
      }
    }

    function bwLpWireKeyboard() {
      if (bwLpKeyboardWired) return;
      bwLpKeyboardWired = true;
      window.addEventListener('keydown', bwLpHandleKey);
    }

    // Public global: boot.ts / selection-core / panel-assets call this on
    // iframe load, selection change, and panel tab switch.
    window.__bwLayersRefresh = bwLpRefresh;

    bwLpWireKeyboard();
`;
