export const CHAT_STREAM_SCRIPT = String.raw`
  function addUserBubble(text, att, files) {
    var row = el('div', 'display:flex;justify-content:flex-end;flex-direction:column;align-items:flex-end;gap:4px;');
    if (att) {
      var preview = el('div',
        'max-width:80%;font-size:11px;color:rgba(255,255,255,0.95);' +
        'background:var(--bw-accent-press);padding:5px 10px;border-radius:10px;' +
        'font-family:var(--bw-font-mono);'
      );
      preview.textContent = '📎 <' + att.tag + '>' +
        (att.text ? ' "' + att.text.slice(0, 40) + (att.text.length > 40 ? '…' : '') + '"' : '') +
        ' · ' + att.board;
      row.appendChild(preview);
    }
    if (files && files.length) {
      var filesRow = el('div',
        'display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end;max-width:90%;'
      );
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        var tile = el('div',
          'display:flex;align-items:center;gap:6px;padding:3px 8px 3px 3px;' +
          'background:var(--bw-accent-press);color:#fff;border-radius:10px;' +
          'font-size:11px;font-family:var(--bw-font-mono);max-width:180px;'
        );
        if (f.mime && f.mime.indexOf('image/') === 0) {
          var t = document.createElement('img');
          t.src = f.url;
          t.alt = f.name;
          t.style.cssText = 'width:20px;height:20px;object-fit:cover;border-radius:4px;';
          tile.appendChild(t);
        } else {
          var badge = el('span',
            'width:20px;height:20px;border-radius:4px;background:rgba(255,255,255,0.18);' +
            'display:flex;align-items:center;justify-content:center;font-size:8px;',
            ((f.mime || '').split('/')[1] || 'file').slice(0, 4).toUpperCase()
          );
          tile.appendChild(badge);
        }
        var nm = el('span', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
        nm.textContent = f.name;
        tile.appendChild(nm);
        filesRow.appendChild(tile);
      }
      row.appendChild(filesRow);
    }
    var b = el('div',
      'max-width:84%;background:var(--bw-accent);color:#fff;padding:10px 14px;border-radius:var(--bw-r-lg);' +
      'border-bottom-right-radius:var(--bw-r-xs);font-size:13.5px;line-height:1.5;' +
      'white-space:pre-wrap;word-wrap:break-word;' +
      'box-shadow:0 2px 10px rgba(0,47,167,0.24);',
      text
    );
    row.appendChild(b);
    list.appendChild(row);
    scrollDown();
  }

  function makeAssistantBubble() {
    var row = el('div', 'display:flex;flex-direction:column;gap:8px;');
    var b = el('div',
      'max-width:92%;background:var(--bw-bg-2);border:1px solid var(--bw-line-subtle);' +
      'color:var(--bw-fg);padding:10px 14px;border-radius:var(--bw-r-lg);' +
      'border-bottom-left-radius:var(--bw-r-xs);font-size:13.5px;line-height:1.55;' +
      'white-space:pre-wrap;word-wrap:break-word;'
    );
    row.appendChild(b);
    list.appendChild(row);
    return { row: row, text: b };
  }

  function makeReviewBubble(files) {
    var wrap = el('div',
      'align-self:flex-start;max-width:94%;background:var(--bw-warn-soft);' +
      'border:1px solid rgba(232,179,57,0.35);border-radius:var(--bw-r-md);' +
      'padding:10px 14px;color:var(--bw-fg);font-size:13px;line-height:1.5;'
    );
    var head = el('div', 'font-size:10.5px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;' +
      'color:var(--bw-warn-fg);margin-bottom:8px;display:flex;align-items:center;gap:8px;');
    var dot = el('span', 'width:8px;height:8px;border-radius:var(--bw-r-full);background:var(--bw-warn);' +
      'display:inline-block;animation:bw-pulse 1.4s ease-in-out infinite;flex-shrink:0;');
    head.appendChild(dot);
    head.appendChild(document.createTextNode('Review — ' + files.length + ' file' +
      (files.length === 1 ? '' : 's') + ' edited'));
    wrap.appendChild(head);
    var body = el('div', 'white-space:pre-wrap;word-wrap:break-word;color:var(--bw-fg);');
    wrap.appendChild(body);
    list.appendChild(wrap);
    scrollDown();
    return { wrap: wrap, head: head, dot: dot, body: body };
  }

  function finalizeReviewBubble(rb, lgtm) {
    if (!rb) return;
    rb.dot.style.animation = 'none';
    if (lgtm) {
      rb.dot.style.background = 'var(--bw-success)';
      rb.head.childNodes[1].nodeValue = 'Review — LGTM';
      rb.wrap.style.background = 'var(--bw-success-soft)';
      rb.wrap.style.borderColor = 'rgba(79,211,138,0.35)';
      rb.head.style.color = 'var(--bw-success-fg)';
    } else {
      rb.dot.style.background = 'var(--bw-danger)';
      rb.head.childNodes[1].nodeValue = 'Review — Issues found';
      rb.wrap.style.background = 'var(--bw-danger-soft)';
      rb.wrap.style.borderColor = 'rgba(176,27,62,0.28)';
      rb.head.style.color = 'var(--bw-danger-fg)';
    }
  }

  function makeFixNotice() {
    var notice = el('div',
      'align-self:flex-start;display:flex;align-items:center;gap:8px;' +
      'font-size:10.5px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;' +
      'color:var(--bw-warn-fg);padding:5px 12px;background:var(--bw-warn-soft);' +
      'border:1px solid rgba(232,179,57,0.35);border-radius:var(--bw-r-full);'
    );
    var ar = el('span', 'font-size:12px;letter-spacing:0;', '↻');
    notice.appendChild(ar);
    notice.appendChild(document.createTextNode('Auto-fix — addressing review findings'));
    list.appendChild(notice);
    scrollDown();
    return notice;
  }

  function makeToolCard(name, input) {
    var card = el('div',
      'align-self:flex-start;max-width:94%;background:var(--bw-bg-0);border:1px solid var(--bw-line-subtle);' +
      'border-radius:var(--bw-r-md);padding:10px 12px;font-size:11.5px;color:var(--bw-fg-muted);' +
      'font-family:var(--bw-font-mono);'
    );
    var head = el('div', 'font-weight:600;color:var(--bw-fg);margin-bottom:4px;letter-spacing:0.1px;', name);
    card.appendChild(head);
    var preview = JSON.stringify(input || {});
    if (preview.length > 140) preview = preview.slice(0, 140) + '…';
    var body = el('div', 'color:var(--bw-fg-muted);word-break:break-word;opacity:0.85;', preview);
    card.appendChild(body);
    list.appendChild(card);
    return card;
  }

  function attachImage(card, b64, mime) {
    var img = el('img',
      'display:block;margin-top:8px;max-width:100%;max-height:320px;width:auto;height:auto;' +
      'object-fit:contain;border-radius:var(--bw-r-sm);' +
      'border:1px solid var(--bw-line-subtle);background:var(--bw-bg-2);cursor:zoom-in;'
    );
    img.src = 'data:' + (mime || 'image/png') + ';base64,' + b64;
    img.title = 'Click to open full-size in a new tab';
    img.addEventListener('click', function () {
      try {
        var w = window.open('', '_blank');
        if (!w) return;
        var full = w.document.createElement('img');
        full.src = img.src;
        full.style.maxWidth = '100%';
        full.style.display = 'block';
        full.style.margin = '0 auto';
        w.document.body.style.margin = '0';
        w.document.body.style.background = '#111';
        w.document.body.appendChild(full);
      } catch (_e) {}
    });
    card.appendChild(img);
    scrollDown();
  }

  function markToolError(card, msg) {
    var e = el('div',
      'margin-top:6px;color:var(--bw-danger);font-weight:600;white-space:pre-wrap;font-family:var(--bw-font-mono);',
      'Error: ' + msg
    );
    card.appendChild(e);
  }

  function markToolOk(card, text) {
    if (!text) return;
    var t = el('div', 'margin-top:6px;color:var(--bw-fg);white-space:pre-wrap;', text);
    card.appendChild(t);
  }

  function scrollDown() {
    requestAnimationFrame(function () { list.scrollTop = list.scrollHeight; });
  }

  // Consume an SSE stream (from POST /api/chat or GET /api/chat/attach).
  // Each invocation owns its own per-stream locals so concurrent reattach
  // calls don't interfere with each other.
  function consumeChatStream(resp) {
    if (!resp.ok) {
      return resp.text().then(function (t) {
        throw new Error(t || ('HTTP ' + resp.status));
      });
    }
    var asst = null;
    var toolCards = {};
    var thinkingEl = null;
    var reviewBubble = null;

    function showThinking() {
      if (thinkingEl) return;
      thinkingEl = el('div',
        'align-self:flex-start;display:flex;align-items:center;gap:8px;' +
        'color:var(--bw-fg-subtle);font-size:12px;padding:4px 2px;'
      );
      var dots = el('span',
        'display:inline-block;width:8px;height:8px;border-radius:var(--bw-r-full);' +
        'background:var(--bw-accent);animation:bw-pulse 1.4s ease-in-out infinite;'
      );
      thinkingEl.appendChild(dots);
      thinkingEl.appendChild(document.createTextNode('Claude thinking…'));
      list.appendChild(thinkingEl);
      scrollDown();
    }
    function hideThinking() {
      if (thinkingEl && thinkingEl.parentNode) thinkingEl.parentNode.removeChild(thinkingEl);
      thinkingEl = null;
    }

    var reader = resp.body.getReader();
    var decoder = new TextDecoder();
    var buf = '';

    function pump() {
      return reader.read().then(function (step) {
        if (step.done) return;
        buf += decoder.decode(step.value, { stream: true });
        var idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          var frame = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          handleFrame(frame);
        }
        return pump();
      });
    }

    function handleFrame(frame) {
      var lines = frame.split('\n');
      var id = '';
      var event = '';
      var data = '';
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.indexOf('id:') === 0) id = line.slice(3).trim();
        else if (line.indexOf('event:') === 0) event = line.slice(6).trim();
        else if (line.indexOf('data:') === 0) data += line.slice(5).trim();
      }
      if (id) {
        var n = parseInt(id, 10);
        // lastSeq tracks the LIVE (currently-running) job only. Replay of
        // earlier completed jobs during restore shouldn't clobber it.
        if (!isNaN(n) && state.activeJobId && n > state.lastSeq) state.lastSeq = n;
      }
      if (!event || !data) { saveStateSoon(); return; }
      var payload;
      try { payload = JSON.parse(data); } catch (e) { return; }

      if (event === 'job') {
        if (state.recentJobs.indexOf(payload.jobId) < 0) {
          recordNewJob(payload.jobId);
        } else {
          // Reattach replays the 'job' event; id already recorded.
          state.activeJobId = payload.jobId;
        }
      } else if (event === 'user_message') {
        addUserBubble(payload.text, payload.attachment, payload.files);
      } else if (event === 'session') {
        state.sessionId = payload.sessionId;
        showThinking();
      } else if (event === 'text') {
        hideThinking();
        if (!asst) asst = makeAssistantBubble();
        asst.text.appendChild(document.createTextNode(payload.text));
        scrollDown();
        showThinking();
      } else if (event === 'tool_use') {
        hideThinking();
        var card = makeToolCard(payload.name, payload.input);
        toolCards[payload.id] = card;
        scrollDown();
        showThinking();
      } else if (event === 'tool_result') {
        var c = toolCards[payload.id];
        if (!c) return;
        if (payload.error) markToolError(c, payload.error);
        else {
          if (payload.image) attachImage(c, payload.image, payload.mime);
          if (payload.text) markToolOk(c, payload.text);
        }
      } else if (event === 'review_start') {
        hideThinking();
        asst = null;
        reviewBubble = makeReviewBubble(payload.files || []);
      } else if (event === 'review_text') {
        if (!reviewBubble) reviewBubble = makeReviewBubble([]);
        reviewBubble.body.appendChild(document.createTextNode(payload.text));
        scrollDown();
      } else if (event === 'review_tool_use') {
        if (reviewBubble) {
          var hint2 = el('div',
            'font-size:11px;color:var(--bw-warn-fg);font-family:var(--bw-font-mono);' +
            'margin-top:4px;opacity:0.8;',
            '→ ' + payload.name + (payload.input && payload.input.command
              ? ' ' + String(payload.input.command).slice(0, 60)
              : '')
          );
          reviewBubble.body.appendChild(hint2);
          scrollDown();
        }
      } else if (event === 'review_end') {
        finalizeReviewBubble(reviewBubble, !!payload.lgtm);
        reviewBubble = null;
      } else if (event === 'fix_start') {
        asst = null;
        makeFixNotice();
        showThinking();
      } else if (event === 'end') {
        hideThinking();
        asst = null;
        if (payload && payload.turns) {
          var metaParts = [
            payload.turns + ' turn' + (payload.turns === 1 ? '' : 's'),
            (payload.duration_ms / 1000).toFixed(1) + 's',
          ];
          var u = payload.usage;
          if (u && (u.input || u.output || u.cacheRead || u.cacheCreate)) {
            var freshIn = u.input || 0;
            var cachedIn = u.cacheRead || 0;
            var cacheWrite = u.cacheCreate || 0;
            var totalIn = freshIn + cachedIn + cacheWrite;
            var cachePct = totalIn > 0 ? Math.round((100 * cachedIn) / totalIn) : 0;
            metaParts.push(
              fmtTokens(totalIn) + ' in (' + cachePct + '% cached) · ' +
              fmtTokens(u.output || 0) + ' out'
            );
          }
          var meta = el('div',
            'font-size:10.5px;color:var(--bw-fg-subtle);align-self:flex-start;margin-top:-2px;' +
            'font-family:var(--bw-font-mono);letter-spacing:0.2px;',
            metaParts.join(' · ')
          );
          list.appendChild(meta);
        }
        if (payload && payload.usage) {
          recordTurnUsage(payload.usage, payload.cost_usd);
        }
        clearActiveJobMarker();
      } else if (event === 'aborted') {
        hideThinking();
        asst = null;
        // Close any in-progress review bubble so it doesn't look stuck
        // pulsing forever.
        if (reviewBubble) {
          finalizeReviewBubble(reviewBubble, false);
          reviewBubble = null;
        }
        var stopNotice = el('div',
          'align-self:flex-start;font-size:10.5px;font-weight:600;letter-spacing:1.2px;' +
          'text-transform:uppercase;color:var(--bw-fg-subtle);padding:5px 12px;' +
          'background:var(--bw-bg-2);border:1px solid var(--bw-line-subtle);' +
          'border-radius:var(--bw-r-full);font-family:var(--bw-font-mono);',
          'Stopped'
        );
        list.appendChild(stopNotice);
        scrollDown();
        clearActiveJobMarker();
      } else if (event === 'error') {
        hideThinking();
        var er = el('div',
          'align-self:flex-start;max-width:94%;background:var(--bw-danger-soft);' +
          'border:1px solid rgba(176,27,62,0.28);' +
          'color:var(--bw-danger-fg);padding:10px 14px;border-radius:var(--bw-r-md);font-size:13px;' +
          'white-space:pre-wrap;',
          'Error: ' + payload.message
        );
        list.appendChild(er);
        scrollDown();
        clearActiveJobMarker();
      }
      saveStateSoon();
    }

    return pump().finally(function () {
      hideThinking();
    });
  }

  function showStreamError(err) {
    var row = el('div',
      'align-self:flex-start;max-width:94%;background:var(--bw-danger-soft);' +
      'border:1px solid rgba(176,27,62,0.28);' +
      'color:var(--bw-danger-fg);padding:10px 14px;border-radius:var(--bw-r-md);font-size:13px;' +
      'white-space:pre-wrap;',
      'Error: ' + (err && err.message ? err.message : String(err))
    );
    list.appendChild(row);
    scrollDown();
    clearActiveJobMarker();
  }

`;
