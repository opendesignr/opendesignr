export const OVERVIEW_PANEL_EVENTS_SCRIPT = String.raw`
    function renderPanel() {
      panelBody.replaceChildren();
      panelBody.appendChild(makeEl('h3', null, 'Controls'));
      panelBody.appendChild(pickButton());

      if (tweakTarget) {
        var t = tweakTarget;
        var header = makeEl('div', 'board-group');
        var title = makeEl('div', 'board-group-title');
        title.textContent = '<' + t.info.tag + '> · ' + t.info.board;
        header.appendChild(title);
        if (t.info.text) {
          var snip = makeEl('div');
          snip.style.cssText = 'font-size:11px;color:var(--bw-fg-subtle);margin-bottom:10px;' +
            'font-family:var(--bw-font-mono);' +
            'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
          snip.textContent = '"' + t.info.text.slice(0, 60) + (t.info.text.length > 60 ? '…' : '') + '"';
          header.appendChild(snip);
        }
        // Shared-component warning + instance-override toggle. When the pick
        // lives inside a component file, any style Save will mutate the
        // component definition — every other instance on any board changes.
        // If chat-ui surfaced a callerLoc (the Component JSX site in the
        // board entry), we can instead patch the call-site's style prop,
        // affecting only this one instance (scaffold primitives all spread
        // the optional style prop onto their root, so forwarding works out
        // of the box). Toggle flips between "just this one" and "edit all".
        // Two conditions warrant a warning banner:
        //  (1) shared-component pick (loc lives outside the board entry)
        //  (2) repeated instance (multiple DOM nodes stamped with the same
        //      loc — comes from a .map or loop in the source).
        // For (2) we can still isolate per-instance *if* the JSX has a
        // key={...} prop and React gave us the runtime fiber.key value
        // (info.instanceKey). The server then writes a conditional spread
        // keyed on that value, so only the matching copy picks it up.
        var isRepeated = !!t.info.repeatedInstance && (t.info.repeatedInstanceCount || 1) > 1;
        var hasInstanceKey = t.info.instanceKey != null && t.info.instanceKey !== '';
        if (t.info.sharedComponent || isRepeated) {
          var warn = makeEl('div');
          warn.style.cssText = 'font-size:11px;color:var(--bw-accent);background:var(--bw-accent-soft);' +
            'border:1px solid var(--bw-accent);border-radius:var(--bw-r-xs);' +
            'padding:6px 8px;margin:0 0 10px 0;line-height:1.35;';
          var hasCaller = !!t.info.callerLoc && !isRepeated;
          // In the repeated-instance branch, override requires a usable
          // fiber.key. Without one the conditional spread has nothing to
          // pivot on, so we fall back to disabling the toggle.
          var canRepeatedOverride = isRepeated && hasInstanceKey;
          if (isRepeated && !canRepeatedOverride && t.overrideInstance) t.overrideInstance = false;
          var overrideOn = !!t.overrideInstance;
          var head = document.createElement('div');
          head.style.cssText = 'font-weight:700;letter-spacing:0.2px;margin-bottom:3px;display:flex;align-items:center;gap:6px;';
          head.textContent = isRepeated
            ? (canRepeatedOverride && overrideOn
                ? ('⌁ Per-key override · key = ' + JSON.stringify(t.info.instanceKey))
                : ('⚠ Repeated instance (×' + (t.info.repeatedInstanceCount || 2) + ')'))
            : hasCaller
              ? (overrideOn ? '⌁ Instance override' : '⚠ Shared component')
              : '⚠ Shared component';
          warn.appendChild(head);
          var body = document.createElement('div');
          body.style.cssText = 'color:var(--bw-fg);font-weight:500;';
          if (isRepeated) {
            var cnt = t.info.repeatedInstanceCount || 2;
            if (canRepeatedOverride && overrideOn) {
              // Override mode on: saves write a conditional spread keyed by
              // this instance's runtime key. Only this copy is affected.
              body.innerHTML =
                'Edits apply only where <code style="font-family:var(--bw-font-mono);">key === ' +
                escapeText(JSON.stringify(t.info.instanceKey)) +
                '</code>. The other ' + (cnt - 1) + ' copies stay on the base style.';
            } else if (canRepeatedOverride) {
              // Toggle available, currently off.
              body.innerHTML =
                'This element is rendered ' + cnt +
                '× from a single JSX source (likely a <code style="font-family:var(--bw-font-mono);">.map()</code>). ' +
                'Without override, edits change all ' + cnt + ' copies.';
            } else {
              // No usable fiber.key — can't isolate.
              body.innerHTML =
                'This element is rendered ' + cnt +
                '× from a single JSX source, and the JSX has no <code style="font-family:var(--bw-font-mono);">key={…}</code> prop, so per-instance isolation is not available here. ' +
                'Add a key prop, or rewrite the loop to explicit items.';
            }
          } else if (hasCaller) {
            body.innerHTML = overrideOn
              ? 'Edits land at <code style="font-family:var(--bw-font-mono);">' +
                escapeText(t.info.callerLoc) +
                '</code> — only this instance changes.'
              : 'Edits land in <code style="font-family:var(--bw-font-mono);">' +
                escapeText(t.info.sharedComponentFile || '?') +
                '</code> — every instance will change.';
          } else {
            body.innerHTML =
              'Edits land in <code style="font-family:var(--bw-font-mono);">' +
              escapeText(t.info.sharedComponentFile || '?') +
              '</code> — every instance will change. ' +
              'No call-site detected in the board entry, so per-instance override is unavailable here. ' +
              'Alt-click in pick mode to drill into internals.';
          }
          warn.appendChild(body);
          if (hasCaller || canRepeatedOverride) {
            var togRow = document.createElement('label');
            togRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:6px;font-size:11px;cursor:pointer;';
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = overrideOn;
            cb.style.cssText = 'margin:0;cursor:pointer;';
            cb.addEventListener('change', function () {
              if (!tweakTarget) return;
              tweakTarget.overrideInstance = !!cb.checked;
              renderPanel();
            });
            togRow.appendChild(cb);
            var tgLbl = document.createElement('span');
            tgLbl.style.cssText = 'color:var(--bw-fg);font-weight:600;';
            tgLbl.textContent = 'Apply only to this instance';
            togRow.appendChild(tgLbl);
            warn.appendChild(togRow);
          }
          header.appendChild(warn);
        }

        var posHint = makeEl('div');
        posHint.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);margin:-4px 0 8px;letter-spacing:1px;text-transform:uppercase;font-weight:500;';
        posHint.textContent = 'Drag, resize handles, rotate · Shift = lock axis/aspect · arrow = ±1 (shift ±10)';
        header.appendChild(posHint);
        header.appendChild(buildXYRow());
        header.appendChild(buildRotRow());

        // Sectioned Figma-style inspector. Each section has a collapsible
        // header; expanded state persists in localStorage so the panel
        // remembers which groups the user prefers open.
        var propDefByName = {};
        for (var pi = 0; pi < TWEAK_PROPS.length; pi++) propDefByName[TWEAK_PROPS[pi].name] = TWEAK_PROPS[pi];
        for (var si = 0; si < INSPECTOR_SECTIONS.length; si++) {
          var sec = INSPECTOR_SECTIONS[si];
          var secEl = buildInspectorSection(sec, propDefByName);
          if (secEl) header.appendChild(secEl);
        }

        var btnRow = makeEl('div');
        btnRow.style.cssText = 'display:flex;gap:6px;margin-top:10px;';
        var saveBtn = document.createElement('button');
        saveBtn.textContent = 'Save';
        saveBtn.style.cssText = 'flex:1;padding:8px 10px;background:var(--bw-accent);color:#fff;' +
          'border:0;border-radius:var(--bw-r-sm);font-weight:600;font-size:12px;cursor:pointer;' +
          'font-family:var(--bw-font-sans);letter-spacing:0.1px;' +
          'box-shadow:0 1px 0 rgba(255,255,255,0.18) inset, 0 4px 12px rgba(0,47,167,0.22);' +
          'transition:background var(--bw-dur-fast) var(--bw-ease);';
        saveBtn.onmouseenter = function () { if (!saveBtn.disabled) saveBtn.style.background = 'var(--bw-accent-hover)'; };
        saveBtn.onmouseleave = function () { saveBtn.style.background = 'var(--bw-accent)'; };
        var doSave = async function () {
          var t = tweakTarget;
          if (!t) return;
          var diff = {};
          var anyChange = false;
          for (var k in t.current) {
            if (String(t.current[k]) !== String(t.initial[k])) {
              diff[k] = String(t.current[k]);
              anyChange = true;
            }
          }
          if (!anyChange) {
            saveStatus.textContent = 'no changes to save';
            return;
          }
          saveBtn.disabled = true;
          saveStatus.textContent = 'saving…';
          try {
            // Build a batch of patches: primary + any Shift-selected
            // secondaries. Single-element selections still produce a
            // 1-element patches array so the server path is uniform.
            var patches = [{
              hint: buildSaveHint(t),
              styles: diff,
              instanceKey: buildInstanceKey(t),
            }];
            for (var ap = 0; ap < additionalPicks.length; ap++) {
              var sec = additionalPicks[ap];
              patches.push({
                hint: buildSaveHint(sec),
                styles: diff,
                instanceKey: buildInstanceKey(sec),
              });
            }
            var resp = await fetch('/__boardwright/patch-style', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                board: t.info.board,
                patches: patches,
              }),
            });
            var body = await resp.json();
            if (body && body.ok) {
              saveStatus.textContent = '✓ saved to ' + body.file;
              saveStatus.style.color = 'var(--bw-success)';
              // Selection is cleared by the soft-reload handler below; no
              // automatic re-pick (user asked for a clean deselect on save).
            } else {
              saveStatus.textContent = '✗ ' + (body && body.reason || 'save failed');
              saveStatus.style.color = 'var(--bw-danger)';
            }
          } catch (e) {
            saveStatus.textContent = '✗ ' + (e && e.message || 'network error');
            saveStatus.style.color = 'var(--bw-danger)';
          } finally {
            saveBtn.disabled = false;
          }
        };
        saveBtn.addEventListener('click', doSave);
        window.__bwTriggerSave = doSave;
        var chatBtn = document.createElement('button');
        chatBtn.textContent = 'Chat';
        chatBtn.title = 'Send diff to chat instead (use when Save can\'t locate the element)';
        chatBtn.style.cssText = 'padding:8px 12px;background:transparent;color:var(--bw-fg-muted);' +
          'border:1px solid var(--bw-line);border-radius:var(--bw-r-sm);font-size:12px;' +
          'font-family:var(--bw-font-sans);cursor:pointer;' +
          'transition:background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);';
        chatBtn.onmouseenter = function () { chatBtn.style.background = 'var(--bw-bg-3)'; chatBtn.style.color = 'var(--bw-fg)'; };
        chatBtn.onmouseleave = function () { chatBtn.style.background = 'transparent'; chatBtn.style.color = 'var(--bw-fg-muted)'; };
        chatBtn.addEventListener('click', function () {
          var p = buildChatPrompt();
          if (window.__bwTweak && window.__bwTweak.sendToChat) {
            window.__bwTweak.sendToChat(p);
          } else if (navigator.clipboard) {
            navigator.clipboard.writeText(p);
          }
        });
        var clearBtn = document.createElement('button');
        clearBtn.textContent = 'Clear';
        clearBtn.style.cssText = 'padding:8px 12px;background:transparent;color:var(--bw-fg-muted);' +
          'border:1px solid var(--bw-line);border-radius:var(--bw-r-sm);font-size:12px;' +
          'font-family:var(--bw-font-sans);cursor:pointer;' +
          'transition:background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease);';
        clearBtn.onmouseenter = function () { clearBtn.style.background = 'var(--bw-danger-soft)'; clearBtn.style.color = 'var(--bw-danger)'; clearBtn.style.borderColor = 'var(--bw-danger)'; };
        clearBtn.onmouseleave = function () { clearBtn.style.background = 'transparent'; clearBtn.style.color = 'var(--bw-fg-muted)'; clearBtn.style.borderColor = 'var(--bw-line)'; };
        clearBtn.addEventListener('click', function () {
          var elx = tweakTarget.element;
          for (var k in tweakTarget.initial) {
            try { elx.style[k] = ''; } catch (_) {}
          }
          try { elx.style.transform = ''; } catch (_) {}
          try { elx.style.width = ''; elx.style.height = ''; } catch (_) {}
          if (typeof elx.__bwDragCleanup === 'function') elx.__bwDragCleanup();
          if (window.__bwTweak) window.__bwTweak.clearPin();
          destroyGizmo();
          clearAllSecondaries();
          tweakTarget = null;
          renderPanel();
          broadcastSelection();
        });
        btnRow.appendChild(saveBtn);
        btnRow.appendChild(chatBtn);
        btnRow.appendChild(clearBtn);
        header.appendChild(btnRow);
        var saveStatus = makeEl('div');
        saveStatus.style.cssText = 'margin-top:8px;font-size:11px;color:var(--bw-fg-subtle);min-height:14px;font-family:var(--bw-font-mono);';
        header.appendChild(saveStatus);
        panelBody.appendChild(header);
      }

      // BOARD_CONTROLS (power-user, declarative) rendered below the picker.
      var boardsWithCtl = [];
      for (var i = 0; i < currentBoards.length; i++) {
        var nm = currentBoards[i].name;
        var slot = controlsByBoard[nm];
        if (slot && slot.declaration && Object.keys(slot.declaration).length > 0) {
          boardsWithCtl.push({ name: nm, decl: slot.declaration, values: slot.values || {} });
        }
      }

      if (!tweakTarget && boardsWithCtl.length === 0) {
        var note = makeEl('p', 'empty-note');
        note.appendChild(document.createTextNode(
          'Click the button above, then pick any element in the canvas to get live sliders. ' +
          'Power users: declare '
        ));
        note.appendChild(makeEl('code', null, 'window.BOARD_CONTROLS'));
        note.appendChild(document.createTextNode(' in a board for persistent parameterised controls.'));
        panelBody.appendChild(note);
      }

      if (boardsWithCtl.length > 0) {
        var hdr = makeEl('h3', null, 'Declared controls');
        hdr.style.marginTop = '18px';
        panelBody.appendChild(hdr);
      }
      for (var j = 0; j < boardsWithCtl.length; j++) {
        var b = boardsWithCtl[j];
        var group = makeEl('div', 'board-group');
        group.setAttribute('data-board', b.name);
        group.appendChild(makeEl('div', 'board-group-title', b.name));
        for (var key in b.decl) {
          group.appendChild(buildControlRow(b.name, key, b.decl[key], b.values[key]));
        }
        panelBody.appendChild(group);
      }
    }

    window.addEventListener('message', function (ev) {
      var d = ev && ev.data;
      if (!d || typeof d !== 'object' || d.__bw !== 1) return;
      if (d.kind === 'controls' && d.board) {
        controlsByBoard[d.board] = {
          declaration: d.declaration,
          values: d.values || {},
        };
        renderPanel();
      }
    });

    // Initial render (empty state).
    renderPanel();

    // Live reload events from the dev server — the overview is the SINGLE
    // EventSource holder, so iframes don't each eat an HTTP/1.1 connection
    // slot (browsers cap 6 per origin; one SSE per iframe would starve every
    // other fetch). Iframes listen for postMessage from us.
    //   reload        — JSX/token file changed; forward to iframes for soft reload.
    //   boards-updated — config changed; reconcile frames in place.
    //   full-reload   — canvas.html changed; whole overview reloads.
    function postToIframes(kind, keysFilter) {
      // keysFilter: optional array of frame keys ("board:foo" / "video:bar").
      // When present, only matching iframes get the message so unrelated
      // boards/videos don't re-render on every edit.
      for (var name in frameMap) {
        if (keysFilter && keysFilter.indexOf(name) === -1) continue;
        try {
          var w = frameMap[name].iframe.contentWindow;
          if (w) w.postMessage({ __bw: 1, kind: kind }, '*');
        } catch (_) {}
      }
    }

    // On initial frame load, pull controls explicitly (iframe also auto-posts
    // ~200ms after load, but polling covers late-mount boards too).
    for (var nm0 in frameMap) {
      (function (entry) {
        entry.iframe.addEventListener('load', function () {
          setTimeout(function () {
            try {
              entry.iframe.contentWindow.postMessage({ __bw: 1, kind: 'get-controls' }, '*');
            } catch (_) {}
          }, 250);
        });
      })(frameMap[nm0]);
    }
    try {
      var es = new EventSource('/__boardwright/events');
      es.addEventListener('reload', function (ev) {
        // The server may include a scope — {scope:"keys", keys:[...]} — so
        // we only forward to iframes that actually changed. Fall through to
        // unscoped reload on parse failure or scope:"all".
        var keys = null;
        try {
          var data = ev && ev.data ? JSON.parse(ev.data) : null;
          if (data && data.scope === 'keys' && Array.isArray(data.keys)) {
            keys = data.keys;
          }
        } catch (_) {}
        // Soft reload destroys the picked element — drop our reference.
        if (tweakTarget) {
          try {
            var ce = tweakTarget.element;
            if (ce && typeof ce.__bwDragCleanup === 'function') ce.__bwDragCleanup();
          } catch (_) {}
          if (window.__bwTweak) window.__bwTweak.clearPin();
          destroyGizmo();
          clearAllSecondaries();
          tweakTarget = null;
          renderPanel();
          broadcastSelection();
        }
        postToIframes('reload', keys);
      });
      es.addEventListener('boards-updated', async function () {
        try {
          var resp = await fetch('/__boardwright/boards.json', { cache: 'no-store' });
          var payload = await resp.json();
          if (payload && Array.isArray(payload.boards)) {
            // Pass videos too — otherwise render() drops any existing video
            // frames from the DOM (second arg defaults to []). videos was
            // added to boards.json in a later CLI; tolerate its absence.
            var videos = Array.isArray(payload.videos) ? payload.videos : [];
            render(payload.boards, videos);
            // First items arriving after an empty start — run the initial fit.
            if (fitPending && (payload.boards.length > 0 || videos.length > 0)) fit();
          }
          // After reconcile, iframes for already-mounted boards keep their
          // content — kick them so renamed/edited boards refresh.
          postToIframes('reload');
        } catch (err) {
          console.warn('[boardwright] boards-updated failed, doing full reload:', err);
          window.location.reload();
        }
      });
      es.addEventListener('full-reload', function () {
        console.log('[boardwright] full reload (canvas.html changed)');
        window.location.reload();
      });
      es.onerror = function () {};
    } catch (_) {}

    // AI proposal dock — polls /__boardwright/proposals and shows pending
    // change requests from MCP clients (chat / external agents). Each card
    // has Apply/Discard; Apply POSTs to /apply which runs the same source
    // mutation pipeline the user's direct actions use.
    (function () {
      var dock = document.getElementById('bw-proposals-dock');
      if (!dock) return;
      var cards = {};   // id → { el, proposal }
      var seen = {};    // id → true (for ones we've resolved, to stop re-rendering)

      function targetSummary(t) {
        if (!t) return '—';
        if (t.kind === 'selection') return 'selection';
        if (t.kind === 'loc') return (t.board || '?') + ':' + (t.loc || '?');
        if (t.kind === 'text') return (t.board || '?') + ' · "' + ((t.text || '').slice(0, 32)) + '"';
        return JSON.stringify(t);
      }

      function diffSummary(change) {
        if (!change) return '—';
        if (change.kind === 'patch-style') {
          var out = [];
          var s = change.styles || {};
          for (var k in s) out.push(k + ': ' + s[k] + ';');
          return out.length ? out.join('\n') : '(empty style patch)';
        }
        if (change.kind === 'replace-text') {
          return 'text ← "' + (change.newText || '') + '"';
        }
        if (change.kind === 'insert') {
          return 'insert ' + change.position + '\n' + (change.snippet || '');
        }
        if (change.kind === 'remove') return 'remove element';
        return JSON.stringify(change);
      }

      function buildCard(p) {
        var el = document.createElement('div');
        el.className = 'bw-prop-card';
        el.setAttribute('data-bw-prop-id', p.id);

        var head = document.createElement('div');
        head.className = 'bw-prop-head';
        var lbl = document.createElement('span');
        lbl.textContent = 'AI proposal';
        var kind = document.createElement('span');
        kind.className = 'bw-prop-kind';
        kind.textContent = (p.change && p.change.kind) || '?';
        head.appendChild(lbl);
        head.appendChild(kind);
        el.appendChild(head);

        if (p.rationale) {
          var why = document.createElement('div');
          why.className = 'bw-prop-rationale';
          why.textContent = p.rationale;
          el.appendChild(why);
        }
        var tgt = document.createElement('div');
        tgt.className = 'bw-prop-target';
        tgt.textContent = targetSummary(p.target);
        el.appendChild(tgt);
        var diff = document.createElement('div');
        diff.className = 'bw-prop-diff';
        diff.textContent = diffSummary(p.change);
        el.appendChild(diff);

        var actions = document.createElement('div');
        actions.className = 'bw-prop-actions';
        var discard = document.createElement('button');
        discard.className = 'bw-prop-discard';
        discard.textContent = 'Discard';
        var apply = document.createElement('button');
        apply.className = 'bw-prop-apply';
        apply.textContent = 'Apply';
        actions.appendChild(discard);
        actions.appendChild(apply);
        el.appendChild(actions);

        function finish(msg, tone) {
          seen[p.id] = true;
          if (el.parentNode) el.parentNode.removeChild(el);
          delete cards[p.id];
          if (msg) showToast(msg, tone);
        }
        apply.addEventListener('click', function () {
          apply.disabled = true; discard.disabled = true;
          apply.textContent = 'Applying…';
          fetch('/__boardwright/proposals/' + encodeURIComponent(p.id) + '/apply', { method: 'POST' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (j && j.ok) finish('Applied proposal', 'ok');
              else {
                apply.disabled = false; discard.disabled = false;
                apply.textContent = 'Apply';
                showToast('Apply failed: ' + (j && j.reason || 'unknown'), 'err');
              }
            })
            .catch(function (err) {
              apply.disabled = false; discard.disabled = false;
              apply.textContent = 'Apply';
              showToast('Apply error: ' + err.message, 'err');
            });
        });
        discard.addEventListener('click', function () {
          discard.disabled = true; apply.disabled = true;
          fetch('/__boardwright/proposals/' + encodeURIComponent(p.id) + '/discard', { method: 'POST' })
            .then(function () { finish('Discarded', null); })
            .catch(function (err) { showToast('Discard error: ' + err.message, 'err'); });
        });
        return el;
      }

      function poll() {
        fetch('/__boardwright/proposals').then(function (r) { return r.json(); }).then(function (j) {
          var list = (j && j.proposals) || [];
          for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (seen[p.id]) continue;
            if (cards[p.id]) continue;
            var el = buildCard(p);
            cards[p.id] = { el: el, proposal: p };
            dock.appendChild(el);
          }
        }).catch(function () { /* ignore; next tick */ });
      }
      setInterval(poll, 1400);
      poll();
    })();

`;
