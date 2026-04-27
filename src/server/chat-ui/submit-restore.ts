export const CHAT_SUBMIT_RESTORE_SCRIPT = String.raw`
  // Render the user's /export line locally, fire the export, surface paths.
  // Does not touch the Claude chat SSE stream — this is a pure side-channel.
  function handleSlashExport(raw) {
    var rest = raw.slice('/export'.length).trim();
    var ALL = ['zip', 'agent', 'html', 'react', 'figma', 'vite', 'next', 'png', 'jpeg', 'pdf', 'frames', 'gif', 'mp4'];
    var DEFAULT_ALL = ['zip', 'agent', 'html', 'react', 'figma', 'vite', 'next', 'png', 'jpeg', 'pdf'];
    // Pull out --responsive=scale|breakpoints or -r scale|breakpoints before format parsing.
    var responsive = undefined;
    rest = rest.replace(/(?:^|\s)--responsive=(off|scale|breakpoints)(?=\s|$)/, function (_m, v) { responsive = v; return ''; });
    rest = rest.replace(/(?:^|\s)-r\s+(off|scale|breakpoints)(?=\s|$)/, function (_m, v) { responsive = v; return ''; });
    rest = rest.trim();
    var formats;
    if (!rest || rest === 'all') {
      formats = rest === 'all' ? DEFAULT_ALL.slice() : ['zip', 'agent'];
    } else {
      var tokens = rest.split(/[,\s]+/).map(function (t) { return t.trim(); }).filter(Boolean);
      formats = tokens.filter(function (t) { return ALL.indexOf(t) >= 0; });
    }
    if (formats.length === 0) {
      appendExportBubble('Unknown formats. Valid: ' + ALL.join(', ') + ', or "all".', true);
      return;
    }
    var userLine = '/export ' + formats.join(',') + (responsive ? ' --responsive=' + responsive : '');
    appendExportBubble(userLine, false, 'user');
    var loader = appendExportBubble('Exporting ' + formats.join(', ') + (responsive ? ' (responsive=' + responsive + ')' : '') + '...', false);
    fetch('/api/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formats: formats, responsive: (responsive === 'scale' || responsive === 'breakpoints') ? responsive : undefined }),
    }).then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (data) {
        if (!data || !data.ok) {
          loader.textContent = 'Export failed: ' + ((data && data.error) || 'unknown error');
          loader.style.background = 'var(--bw-danger-soft)';
          loader.style.color = 'var(--bw-danger-fg)';
          return;
        }
        var lines = [];
        lines.push('\u2713 Export complete:');
        for (var i = 0; i < data.results.length; i++) {
          var r = data.results[i];
          lines.push('  ' + r.board + ' → ' + r.outDir);
          for (var j = 0; j < r.artifacts.length; j++) {
            var a = r.artifacts[j];
            lines.push('    • ' + a.format + ': ' + a.path + (a.summary ? ' — ' + a.summary : ''));
          }
        }
        loader.textContent = lines.join('\n');
      })
      .catch(function (e) {
        loader.textContent = 'Export failed: ' + (e && e.message || String(e));
        loader.style.background = 'var(--bw-danger-soft)';
        loader.style.color = 'var(--bw-danger-fg)';
      });
  }

  function appendExportBubble(text, isError, who) {
    var isUser = who === 'user';
    var style = isUser
      ? 'align-self:flex-end;max-width:94%;background:var(--bw-accent);color:white;padding:10px 14px;border-radius:var(--bw-r-md);font-size:13px;white-space:pre-wrap;font-family:var(--bw-font-mono);'
      : (isError
        ? 'align-self:flex-start;max-width:94%;background:var(--bw-danger-soft);border:1px solid rgba(176,27,62,0.28);color:var(--bw-danger-fg);padding:10px 14px;border-radius:var(--bw-r-md);font-size:13px;white-space:pre-wrap;'
        : 'align-self:flex-start;max-width:94%;background:var(--bw-bg-2);color:var(--bw-fg);padding:10px 14px;border-radius:var(--bw-r-md);font-size:12px;white-space:pre-wrap;font-family:var(--bw-font-mono);');
    var row = el('div', style, text);
    list.appendChild(row);
    scrollDown();
    return row;
  }

  function setSendBtnStop() {
    sendBtn.textContent = 'Stop';
    sendBtn.style.background = 'var(--bw-danger)';
    sendBtn.style.opacity = '1';
    sendBtn.style.pointerEvents = 'auto';
    sendBtn.title = 'Stop Claude (Esc while focused)';
  }
  function setSendBtnSend() {
    sendBtn.textContent = 'Send';
    sendBtn.style.background = 'var(--bw-accent)';
    sendBtn.style.opacity = '1';
    sendBtn.style.pointerEvents = 'auto';
    sendBtn.title = '';
  }

  function abortActiveJob() {
    if (!state.activeJobId) return;
    sendBtn.textContent = 'Stopping…';
    sendBtn.style.pointerEvents = 'none';
    sendBtn.style.opacity = '0.7';
    fetch('/api/chat/abort', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: state.activeJobId }),
    }).catch(function (err) {
      console.warn('[boardwright] abort failed:', err);
      // Re-enable the stop button so the user can try again. The stream is
      // still live; the 'aborted' / 'end' event will reset things on success.
      if (state.sending && state.activeJobId) setSendBtnStop();
    });
  }

  function finishSendButton() {
    state.sending = false;
    setSendBtnSend();
    if (state.open) input.focus();
  }

  function serializableAttachment(a) {
    if (!a) return null;
    var out = {};
    for (var k in a) {
      if (!Object.prototype.hasOwnProperty.call(a, k)) continue;
      if (k === 'pickEl') continue;
      var v = a[k];
      if (typeof v === 'function') continue;
      out[k] = v;
    }
    return out;
  }

  // Resets the drawer to a blank-slate state: clears the resume session so the
  // next turn starts a fresh Claude Code conversation, drops the transcript
  // buffer so F5 won't replay old bubbles, wipes the DOM, and best-effort
  // aborts any in-flight job. Stray 'aborted' frames from that job may paint a
  // notice into the fresh list for a split second — acceptable tradeoff vs.
  // the complexity of a generation-counter guard in consumeChatStream.
  function newChat() {
    if (state.activeJobId) {
      try {
        fetch('/api/chat/abort', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jobId: state.activeJobId }),
        });
      } catch (_) { /* ignore */ }
    }
    state.sessionId = null;
    state.activeJobId = null;
    state.lastSeq = 0;
    state.recentJobs = [];
    state.sending = false;
    state.attachment = null;
    state.fileAttachments = [];
    clearPinnedOverlay();
    renderAttachment();
    setSendBtnSend();
    while (list.firstChild) list.removeChild(list.firstChild);
    renderWelcome();
    resetStats();
    saveStateSoon();
    if (state.open) input.focus();
  }

  function submit() {
    if (state.sending) return;
    if (state.uploading) return;
    var text = input.value.trim();
    if (!text) { input.focus(); return; }

    // Slash-command interception — /export runs locally against /api/export
    // and renders result bubbles inline, without touching the Claude stream.
    if (text.indexOf('/export') === 0) {
      input.value = '';
      handleSlashExport(text);
      return;
    }

    input.value = '';

    state.sending = true;
    setSendBtnStop();

    var sentAttachment = serializableAttachment(state.attachment);
    var sentFiles = state.fileAttachments.slice();
    state.attachment = null;
    state.fileAttachments = [];
    clearPinnedOverlay();
    renderAttachment();

    // Note: the user bubble is NOT rendered locally here. The server emits a
    // 'user_message' SSE event as the second frame, and consumeChatStream
    // renders the bubble from that — ensuring reattach after F5 rebuilds it
    // the same way.
    var payload;
    try {
      payload = JSON.stringify({
        userMessage: text,
        sessionId: state.sessionId,
        attachment: sentAttachment,
        files: sentFiles,
      });
    } catch (err) {
      input.value = text;
      if (sentAttachment) state.attachment = sentAttachment;
      state.fileAttachments = sentFiles;
      renderAttachment();
      showStreamError(err);
      finishSendButton();
      return;
    }

    fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    }).then(consumeWithReconnect)
      .catch(showStreamError)
      .finally(finishSendButton);
  }

  // Cap on consecutive failed reconnects per disconnection. Each successful
  // frame in the stream resets the counter (see stream.ts/handleFrame), so a
  // multi-hour chat with brief drops never exhausts this; a server that's
  // really gone will surface an error after ~30s of failed retries.
  var MAX_RECONNECT = 20;

  // Wrap consumeChatStream so the SSE connection auto-recovers from mid-job
  // disconnects (proxy idle timeouts, network glitches, browser tab throttle).
  // The job runs detached on the server with a 15-min TTL — as long as
  // state.activeJobId is set, we silently reattach and keep streaming. Only
  // when no job is in flight (terminal event already arrived OR we never had
  // one) do we let errors bubble up to the chat UI.
  function consumeWithReconnect(resp) {
    return consumeChatStream(resp).then(reconnectIfNeeded, function (err) {
      if (state.activeJobId) return reconnectIfNeeded();
      throw err;
    });
  }

  function reconnectIfNeeded() {
    if (!state.activeJobId) {
      state.reconnectAttempts = 0;
      return;
    }
    if (state.reconnectAttempts >= MAX_RECONNECT) {
      state.reconnectAttempts = 0;
      var jobId = state.activeJobId;
      clearActiveJobMarker();
      throw new Error('Lost connection to chat (job ' + (jobId ? jobId.slice(0, 6) : '?') + ')');
    }
    state.reconnectAttempts++;
    var delay = Math.min(2000, 200 * state.reconnectAttempts);
    var jobId = state.activeJobId;
    var since = state.lastSeq | 0;
    return new Promise(function (r) { setTimeout(r, delay); }).then(function () {
      return fetch('/api/chat/attach?jobId=' + encodeURIComponent(jobId) +
                   '&since=' + since, { method: 'GET' });
    }).then(function (resp) {
      if (resp.status === 404) {
        // Job expired or was GC'd — give up cleanly.
        clearActiveJobMarker();
        state.reconnectAttempts = 0;
        return;
      }
      return consumeWithReconnect(resp);
    }, function (_err) {
      // Network failure on the reconnect itself — try again. The cap above
      // protects against an infinite spin when the server is truly gone.
      return reconnectIfNeeded();
    });
  }

  // Replay one job's event buffer from the server, rebuilding its bubbles.
  // Completed jobs' streams end on their own; the in-flight job's stream
  // stays open and continues streaming live events.
  function attachJob(jobId, since) {
    return fetch('/api/chat/attach?jobId=' + encodeURIComponent(jobId) +
                 '&since=' + (since | 0), { method: 'GET' })
      .then(function (resp) {
        if (resp.status === 404) {
          // Expired — drop from recentJobs so we don't keep asking.
          var idx = state.recentJobs.indexOf(jobId);
          if (idx >= 0) state.recentJobs.splice(idx, 1);
          saveStateSoon();
          return;
        }
        return consumeWithReconnect(resp);
      })
      .catch(function (err) {
        console.warn('[boardwright] attach', jobId, 'failed:', err);
      });
  }

  // After a page reload, replay each recent job's transcript from the server,
  // in order. The last one (if active) keeps streaming.
  function restoreRecentJobs() {
    if (!state.recentJobs.length) return Promise.resolve();
    state.sending = true;
    // Expose Stop during replay too. For completed jobs the server returns
    // {alreadyFinished:true} on abort — harmless. For the in-flight job
    // (almost always the last one in recentJobs), Stop actually cancels.
    setSendBtnStop();
    var ids = state.recentJobs.slice();
    return ids.reduce(function (p, id) {
      return p.then(function () { return attachJob(id, 0); });
    }, Promise.resolve()).finally(finishSendButton);
  }

  (function restore() {
    var saved = loadSavedState();
    if (!saved) return;
    if (saved.sessionId) state.sessionId = saved.sessionId;
    if (typeof saved.lastSeq === 'number') state.lastSeq = saved.lastSeq;
    if (saved.activeJobId) state.activeJobId = saved.activeJobId;
    if (Array.isArray(saved.recentJobs)) state.recentJobs = saved.recentJobs.slice(0, MAX_RECENT_JOBS);
    if (saved.open) {
      state.open = false; // flip so toggle() turns it on
      toggle();
    }
    if (state.recentJobs.length) restoreRecentJobs();
  })();
})();
`;
