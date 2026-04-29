// History panel — the drawer UI for file-level undo/redo.
//
// Responsibilities:
//   * Render the timeline of saves/reverts per file inside #panel-pane-history.
//   * Keep __bwHistoryCursor up to date so Cmd+Z / Cmd+Y / toast Undo button
//     know what to target across oscillations of Undo → Redo → Undo.
//   * Expose __bwRevertLastSavedFile / __bwRedoLastRevert / __bwHasRedo /
//     __bwHistoryResetCursor for selection-core.ts and command-palette.ts.
//
// Append-only snapshot log semantics: every revert itself goes through the
// server's snapshotBeforeWrite, which produces a `source:"revert"` entry
// whose snapshotFile is the pre-revert state. Redo = revert to a previously
// pushed marker. The client keeps a redoStack so consecutive Undos walk
// BACKWARDS through real-edit entries — without the stack, "latest
// non-revert" always resolved to the same most-recent real edit and Undo
// looped on the same frame.
export const OVERVIEW_HISTORY_PANEL_SCRIPT = String.raw`
    // ---- History cursor (client-side) -----------------------------------
    //
    // rel          : file the cursor currently tracks; reset on any new save
    // redoStack    : markers produced by each Undo (LIFO). length == how
    //                many steps we're currently back from the newest save.
    // undoTargets  : real-edit entries (ts+seq) already consumed by Undos,
    //                parallel to redoStack. Used only to assert correctness
    //                in debug logs — not load-bearing.
    window.__bwHistoryCursor = window.__bwHistoryCursor || {
      rel: null,
      redoStack: [],
      undoTargets: [],
    };
    function historyResetCursor(rel) {
      window.__bwHistoryCursor = { rel: rel || null, redoStack: [], undoTargets: [] };
    }
    window.__bwHistoryResetCursor = historyResetCursor;
    window.__bwHasRedo = function () {
      var c = window.__bwHistoryCursor;
      return !!(c && c.rel && c.redoStack && c.redoStack.length > 0);
    };

    function callRevert(rel, ts, seq) {
      var body = { rel: rel };
      if (typeof ts === 'number') body.ts = ts;
      if (typeof seq === 'number') body.seq = seq;
      return fetch('/__opendesignr/history/revert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then(function (r) { return r.json(); });
    }

    function fetchEntries(rel) {
      return fetch('/__opendesignr/history/file?rel=' + encodeURIComponent(rel))
        .then(function (r) { return r.json(); })
        .then(function (body) {
          if (!body || !body.ok || !Array.isArray(body.entries)) return [];
          return body.entries; // server returns newest-first
        });
    }

    window.__bwRevertLastSavedFile = function () {
      var cur = window.__bwHistoryCursor || { rel: null, redoStack: [], undoTargets: [] };
      var rel = cur.rel || window.__bwLastSavedFile || null;
      if (!rel) {
        try { if (window.__bwShowToast) window.__bwShowToast('Nothing to undo', 'muted'); } catch (_) {}
        return;
      }
      if (cur.rel !== rel) {
        cur = { rel: rel, redoStack: [], undoTargets: [] };
        window.__bwHistoryCursor = cur;
      }
      return fetchEntries(rel).then(function (entries) {
        // Real edits = every write that wasn't itself an Undo/Redo.
        var realEntries = entries.filter(function (e) { return e.source !== 'revert'; });
        var depth = cur.redoStack.length; // steps already undone
        var target = realEntries[depth];
        if (!target) {
          try { if (window.__bwShowToast) window.__bwShowToast('Nothing further to undo', 'muted'); } catch (_) {}
          return null;
        }
        return callRevert(rel, target.ts, target.seq).then(function (body) {
          if (!body || !body.ok) {
            var reason = (body && body.reason) || 'revert failed';
            try { if (window.__bwShowToast) window.__bwShowToast('✗ ' + reason, 'err'); } catch (_) {}
            return body;
          }
          cur.redoStack.push(body.newEntry);
          cur.undoTargets.push({ ts: target.ts, seq: target.seq });
          window.__bwHistoryCursor = cur;
          try {
            if (window.__bwShowToast) window.__bwShowToast('↺ Reverted · ' + rel, 'ok', {
              actionLabel: 'Redo',
              onAction: function () {
                if (typeof window.__bwRedoLastRevert === 'function') window.__bwRedoLastRevert();
              },
            });
          } catch (_) {}
          return body;
        });
      });
    };

    window.__bwRedoLastRevert = function () {
      var cur = window.__bwHistoryCursor || {};
      if (!cur.rel || !cur.redoStack || cur.redoStack.length === 0) {
        try { if (window.__bwShowToast) window.__bwShowToast('Nothing to redo', 'muted'); } catch (_) {}
        return;
      }
      var rel = cur.rel;
      var marker = cur.redoStack[cur.redoStack.length - 1];
      return callRevert(rel, marker.ts, marker.seq).then(function (body) {
        if (!body || !body.ok) {
          var reason = (body && body.reason) || 'redo failed';
          try { if (window.__bwShowToast) window.__bwShowToast('✗ ' + reason, 'err'); } catch (_) {}
          return body;
        }
        cur.redoStack.pop();
        if (cur.undoTargets && cur.undoTargets.length) cur.undoTargets.pop();
        window.__bwHistoryCursor = cur;
        try {
          if (window.__bwShowToast) window.__bwShowToast('↻ Redid · ' + rel, 'ok', {
            actionLabel: 'Undo',
            onAction: function () {
              if (typeof window.__bwRevertLastSavedFile === 'function') window.__bwRevertLastSavedFile();
            },
          });
        } catch (_) {}
        return body;
      });
    };

    // ---- Panel rendering ------------------------------------------------
    var historyPane = document.getElementById('panel-pane-history');
    if (historyPane) {
      historyPane.style.cssText =
        'display:none;padding:12px 14px;overflow:auto;' +
        'font-family:var(--bw-font-sans);color:var(--bw-fg);font-size:12px;';
      var css = document.createElement('style');
      css.textContent =
        '#panel-pane-history.is-visible{display:block}\n' +
        '#panel-pane-history .bw-hist-empty{color:var(--bw-fg-subtle);font-style:italic;padding:12px 2px}\n' +
        '#panel-pane-history .bw-hist-group{margin-bottom:14px}\n' +
        '#panel-pane-history .bw-hist-group-head{display:flex;align-items:center;justify-content:space-between;' +
          'font-weight:600;font-size:11px;letter-spacing:0.3px;text-transform:uppercase;' +
          'color:var(--bw-fg-subtle);padding:4px 0;margin-bottom:4px}\n' +
        '#panel-pane-history .bw-hist-row{display:flex;align-items:center;gap:8px;padding:6px 4px;' +
          'border-top:1px solid var(--bw-line);font-size:12px}\n' +
        '#panel-pane-history .bw-hist-row:first-child{border-top:0}\n' +
        '#panel-pane-history .bw-hist-row.src-revert{opacity:0.75}\n' +
        '#panel-pane-history .bw-hist-badge{display:inline-block;padding:1px 6px;border-radius:999px;' +
          'font-size:10px;font-weight:600;letter-spacing:0.2px;background:var(--bw-bg-1);' +
          'border:1px solid var(--bw-line);color:var(--bw-fg-subtle);white-space:nowrap}\n' +
        '#panel-pane-history .bw-hist-badge.src-agent-write,#panel-pane-history .bw-hist-badge.src-agent-edit{' +
          'background:rgba(138,75,255,0.12);border-color:rgba(138,75,255,0.35);color:#8a4bff}\n' +
        '#panel-pane-history .bw-hist-badge.src-revert{border-style:dashed}\n' +
        '#panel-pane-history .bw-hist-when{color:var(--bw-fg-subtle);white-space:nowrap}\n' +
        '#panel-pane-history .bw-hist-hint{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--bw-fg-subtle)}\n' +
        '#panel-pane-history .bw-hist-btn{border:1px solid var(--bw-line);background:var(--bw-bg-0);color:var(--bw-fg);' +
          'border-radius:4px;padding:2px 8px;cursor:pointer;font-size:11px;font-weight:500}\n' +
        '#panel-pane-history .bw-hist-btn:hover{background:var(--bw-bg-1)}\n' +
        '#panel-pane-history .bw-hist-btn.primary{background:var(--bw-accent);color:#fff;border-color:var(--bw-accent)}\n' +
        '#panel-pane-history .bw-hist-btn.primary:hover{background:var(--bw-accent-hover)}\n';
      document.head.appendChild(css);
    }

    function relativeTime(ts) {
      var diff = Math.max(0, Date.now() - ts);
      var s = Math.floor(diff / 1000);
      if (s < 60) return s + 's ago';
      var m = Math.floor(s / 60);
      if (m < 60) return m + 'm ago';
      var h = Math.floor(m / 60);
      if (h < 24) return h + 'h ago';
      var d = Math.floor(h / 24);
      return d + 'd ago';
    }

    function sourceLabel(src) {
      if (src === 'agent-write') return 'ai wrote';
      if (src === 'agent-edit')  return 'ai edited';
      if (src === 'source-op')   return 'edit';
      if (src === 'drag')        return 'drag';
      if (src === 'revert')      return 'revert';
      return src;
    }

    function buildLineDiff(oldText, newText) {
      var oldLines = String(oldText || '').split('\n');
      var newLines = String(newText || '').split('\n');
      var n = oldLines.length;
      var m = newLines.length;
      // LCS DP (small JSX files; n·m stays trivial).
      var dp = new Array(n + 1);
      for (var i = 0; i <= n; i++) {
        dp[i] = new Int32Array(m + 1);
      }
      for (var i2 = n - 1; i2 >= 0; i2--) {
        for (var j2 = m - 1; j2 >= 0; j2--) {
          if (oldLines[i2] === newLines[j2]) dp[i2][j2] = dp[i2 + 1][j2 + 1] + 1;
          else dp[i2][j2] = Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
        }
      }
      var out = [];
      var i3 = 0, j3 = 0;
      while (i3 < n && j3 < m) {
        if (oldLines[i3] === newLines[j3]) {
          out.push({ kind: ' ', text: oldLines[i3] });
          i3++; j3++;
        } else if (dp[i3 + 1][j3] >= dp[i3][j3 + 1]) {
          out.push({ kind: '-', text: oldLines[i3] });
          i3++;
        } else {
          out.push({ kind: '+', text: newLines[j3] });
          j3++;
        }
      }
      while (i3 < n) out.push({ kind: '-', text: oldLines[i3++] });
      while (j3 < m) out.push({ kind: '+', text: newLines[j3++] });
      return out;
    }

    function openDiffModal(rel, entry, oldText, newText) {
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:210;' +
        'display:flex;align-items:center;justify-content:center;padding:40px;';
      var box = document.createElement('div');
      box.style.cssText = 'background:var(--bw-bg-0);border:1px solid var(--bw-line);border-radius:10px;' +
        'max-width:900px;width:100%;max-height:80vh;display:flex;flex-direction:column;overflow:hidden;' +
        'font-family:var(--bw-font-sans);color:var(--bw-fg);';
      var head = document.createElement('div');
      head.style.cssText = 'padding:12px 16px;border-bottom:1px solid var(--bw-line);' +
        'display:flex;align-items:center;justify-content:space-between;font-size:13px;';
      head.innerHTML = '<span><strong>' + rel + '</strong> · ' + sourceLabel(entry.source) + ' · ' + relativeTime(entry.ts) + '</span>';
      var closeBtn = document.createElement('button');
      closeBtn.textContent = 'Close';
      closeBtn.className = 'bw-hist-btn';
      closeBtn.addEventListener('click', function () { wrap.remove(); });
      head.appendChild(closeBtn);
      var pre = document.createElement('pre');
      pre.style.cssText = 'margin:0;padding:12px 16px;overflow:auto;flex:1;font-size:11px;line-height:1.45;' +
        'font-family:var(--bw-font-mono);white-space:pre;';
      var diff = buildLineDiff(oldText, newText);
      for (var i = 0; i < diff.length; i++) {
        var ln = diff[i];
        var row = document.createElement('div');
        row.textContent = ln.kind + ' ' + ln.text;
        if (ln.kind === '+') row.style.cssText = 'background:rgba(0,160,80,0.12);color:#067d3b';
        else if (ln.kind === '-') row.style.cssText = 'background:rgba(220,60,60,0.12);color:#b02020';
        pre.appendChild(row);
      }
      var foot = document.createElement('div');
      foot.style.cssText = 'padding:10px 16px;border-top:1px solid var(--bw-line);display:flex;justify-content:flex-end;gap:8px;';
      var revertBtn = document.createElement('button');
      revertBtn.textContent = 'Revert to this version';
      revertBtn.className = 'bw-hist-btn primary';
      revertBtn.addEventListener('click', function () {
        revertBtn.disabled = true;
        callRevert(rel, entry.ts, entry.seq).then(function (body) {
          if (body && body.ok) {
            // Direct-pick revert from the drawer — treat as a fresh state
            // so Cmd+Z starts from this snapshot forward.
            historyResetCursor(rel);
            try { if (window.__bwShowToast) window.__bwShowToast('↺ Reverted · ' + rel, 'ok'); } catch (_) {}
            wrap.remove();
          } else {
            try { if (window.__bwShowToast) window.__bwShowToast('✗ ' + ((body && body.reason) || 'revert failed'), 'err'); } catch (_) {}
            revertBtn.disabled = false;
          }
        });
      });
      foot.appendChild(revertBtn);
      box.appendChild(head); box.appendChild(pre); box.appendChild(foot);
      wrap.appendChild(box);
      wrap.addEventListener('mousedown', function (e) { if (e.target === wrap) wrap.remove(); });
      document.body.appendChild(wrap);
    }

    function previewDiff(rel, entry) {
      var snapUrl = '/__opendesignr/history/snapshot?rel=' + encodeURIComponent(rel) +
        '&ts=' + entry.ts + '&seq=' + entry.seq;
      var liveUrl = '/' + rel;
      Promise.all([
        fetch(snapUrl).then(function (r) { return r.ok ? r.text() : ''; }),
        fetch(liveUrl).then(function (r) { return r.ok ? r.text() : ''; }),
      ]).then(function (parts) {
        openDiffModal(rel, entry, parts[0], parts[1]);
      });
    }

    function renderHistoryPane() {
      if (!historyPane) return;
      historyPane.replaceChildren();
      var status = document.createElement('div');
      status.className = 'bw-hist-empty';
      status.textContent = 'Loading history…';
      historyPane.appendChild(status);
      fetch('/__opendesignr/history/list').then(function (r) { return r.json(); }).then(function (body) {
        historyPane.replaceChildren();
        if (!body || !body.ok || !body.groups || body.groups.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'bw-hist-empty';
          empty.textContent = 'No history yet. Drag an element, save, or ask the chat drawer to edit a file — saved snapshots appear here.';
          historyPane.appendChild(empty);
          return;
        }
        for (var gi = 0; gi < body.groups.length; gi++) {
          var g = body.groups[gi];
          var group = document.createElement('div');
          group.className = 'bw-hist-group';
          var head = document.createElement('div');
          head.className = 'bw-hist-group-head';
          var ht = document.createElement('span');
          ht.textContent = g.rel;
          var cnt = document.createElement('span');
          cnt.textContent = '(' + (g.entries ? g.entries.length : 0) + ')';
          head.appendChild(ht); head.appendChild(cnt);
          group.appendChild(head);
          var entries = g.entries || [];
          for (var ei = 0; ei < entries.length; ei++) {
            (function (rel, entry) {
              var row = document.createElement('div');
              row.className = 'bw-hist-row src-' + entry.source;
              var when = document.createElement('span');
              when.className = 'bw-hist-when';
              when.textContent = relativeTime(entry.ts);
              var badge = document.createElement('span');
              badge.className = 'bw-hist-badge src-' + entry.source;
              badge.textContent = sourceLabel(entry.source);
              var hint = document.createElement('span');
              hint.className = 'bw-hist-hint';
              hint.textContent = entry.hintText || '';
              var revertBtn = document.createElement('button');
              revertBtn.className = 'bw-hist-btn';
              revertBtn.textContent = 'Revert';
              revertBtn.title = 'Revert file to this version';
              revertBtn.addEventListener('click', function () {
                revertBtn.disabled = true;
                callRevert(rel, entry.ts, entry.seq).then(function (b) {
                  if (b && b.ok) {
                    historyResetCursor(rel);
                    try { if (window.__bwShowToast) window.__bwShowToast('↺ Reverted · ' + rel, 'ok'); } catch (_) {}
                  } else {
                    try { if (window.__bwShowToast) window.__bwShowToast('✗ ' + ((b && b.reason) || 'revert failed'), 'err'); } catch (_) {}
                  }
                  revertBtn.disabled = false;
                });
              });
              var diffBtn = document.createElement('button');
              diffBtn.className = 'bw-hist-btn';
              diffBtn.textContent = 'Diff';
              diffBtn.disabled = !entry.snapshotFile;
              diffBtn.title = entry.snapshotFile ? 'Preview diff' : 'No snapshot (new-file marker)';
              diffBtn.addEventListener('click', function () {
                if (entry.snapshotFile) previewDiff(rel, entry);
              });
              row.appendChild(when);
              row.appendChild(badge);
              row.appendChild(hint);
              row.appendChild(diffBtn);
              row.appendChild(revertBtn);
              group.appendChild(row);
            })(g.rel, entries[ei]);
          }
          historyPane.appendChild(group);
        }
      }).catch(function (err) {
        historyPane.replaceChildren();
        var e = document.createElement('div');
        e.className = 'bw-hist-empty';
        e.textContent = 'Failed to load history: ' + (err && err.message || err);
        historyPane.appendChild(e);
      });
    }
    window.__bwRenderHistoryPane = renderHistoryPane;

    // Refresh the list whenever the server reloads — picks up AI edits live.
    try {
      var es = window.__bwOverviewEvents;
      if (es && typeof es.addEventListener === 'function') {
        es.addEventListener('reload', function () {
          if (historyPane && historyPane.classList.contains('is-visible')) {
            renderHistoryPane();
          }
        });
      }
    } catch (_) {}
`;
