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

  function isAskUserTool(name) {
    return name === 'pick_option' ||
      name === 'mcp__bwc__pick_option' ||
      name === 'ask_questions' ||
      name === 'mcp__bwc__ask_questions' ||
      // Legacy names during the transition — older sessions may still emit
      // these on reattach/replay; match them so the plain tool card is
      // still suppressed in favor of the proper card.
      name === 'mcp__boardwright__pick_option' ||
      name === 'ask_user_question' ||
      name === 'mcp__boardwright__ask_user_question';
  }

  // Render the interactive question card. Matches the drawer's dark tokens
  // (bw-bg-*, bw-line-*, bw-accent, bw-fg*). Keyboard: ArrowUp/Down to
  // navigate options, Enter to select the highlighted one, Esc to skip,
  // typing in the freeform input + Enter submits free-text. Clicking an
  // option also selects. Once answered or skipped, the card locks.
  function makeQuestionCard(payload) {
    var state = {
      questionId: payload.questionId,
      options: Array.isArray(payload.options) ? payload.options : [],
      allowSkip: payload.allowSkip !== false,
      allowOther: payload.allowOther !== false,
      highlight: 0,
      locked: false,
    };

    var wrap = el('div',
      'align-self:flex-start;max-width:96%;width:96%;background:var(--bw-bg-2);' +
      'border:1px solid var(--bw-line-subtle);border-radius:var(--bw-r-lg);' +
      'padding:14px 14px 10px;font-size:13px;color:var(--bw-fg);' +
      'display:flex;flex-direction:column;gap:8px;'
    );

    var headRow = el('div',
      'display:flex;align-items:flex-start;justify-content:space-between;gap:10px;'
    );
    var q = el('div',
      'font-weight:600;color:var(--bw-fg);line-height:1.4;font-size:13.5px;flex:1;',
      payload.question || ''
    );
    headRow.appendChild(q);
    var closeBtn = el('button',
      'background:none;border:none;color:var(--bw-fg-subtle);cursor:pointer;' +
      'font-size:16px;line-height:1;padding:2px 4px;border-radius:var(--bw-r-sm);',
      '×'
    );
    closeBtn.title = 'Skip';
    closeBtn.addEventListener('click', function () { submit({ skipped: true }); });
    if (!state.allowSkip) closeBtn.style.visibility = 'hidden';
    headRow.appendChild(closeBtn);
    wrap.appendChild(headRow);

    var rows = [];
    for (var i = 0; i < state.options.length; i++) {
      (function (i, opt) {
        var row = el('div',
          'display:flex;align-items:center;gap:10px;padding:8px 10px;' +
          'border-radius:var(--bw-r-md);cursor:pointer;transition:background 120ms;' +
          'border:1px solid transparent;'
        );
        var num = el('span',
          'width:22px;height:22px;flex-shrink:0;border-radius:var(--bw-r-sm);' +
          'background:var(--bw-bg-0);color:var(--bw-fg-muted);font-size:11.5px;' +
          'font-family:var(--bw-font-mono);display:flex;align-items:center;justify-content:center;',
          String(i + 1)
        );
        var lab = el('span', 'color:var(--bw-fg);font-size:13px;flex:1;', opt.label || opt.id);
        var enterGlyph = el('span',
          'color:var(--bw-fg-subtle);font-size:12px;opacity:0;transition:opacity 120ms;',
          '↵'
        );
        row.appendChild(num);
        row.appendChild(lab);
        row.appendChild(enterGlyph);
        row.addEventListener('mouseenter', function () { setHighlight(i); });
        row.addEventListener('click', function () { submit({ choiceId: opt.id }); });
        wrap.appendChild(row);
        rows.push({ row: row, num: num, lab: lab, enterGlyph: enterGlyph });
      })(i, state.options[i]);
    }

    var otherWrap = null;
    var otherInput = null;
    if (state.allowOther) {
      otherWrap = el('div',
        'display:flex;align-items:center;gap:10px;padding:6px 8px;margin-top:2px;' +
        'border-top:1px solid var(--bw-line-subtle);padding-top:10px;'
      );
      var pencil = el('span',
        'width:22px;height:22px;flex-shrink:0;border-radius:var(--bw-r-sm);' +
        'background:var(--bw-bg-0);color:var(--bw-fg-muted);font-size:12px;' +
        'display:flex;align-items:center;justify-content:center;',
        '✎'
      );
      otherInput = document.createElement('input');
      otherInput.type = 'text';
      otherInput.placeholder = 'Something else…';
      otherInput.style.cssText =
        'flex:1;background:transparent;border:none;outline:none;color:var(--bw-fg);' +
        'font-size:13px;font-family:inherit;padding:2px 0;';
      otherInput.addEventListener('keydown', function (ev) {
        if (state.locked) return;
        if (ev.key === 'Enter') {
          ev.preventDefault();
          var v = otherInput.value.trim();
          if (v) submit({ text: v });
        } else if (ev.key === 'Escape' && state.allowSkip) {
          ev.preventDefault();
          submit({ skipped: true });
        } else {
          ev.stopPropagation();
        }
      });
      otherWrap.appendChild(pencil);
      otherWrap.appendChild(otherInput);
      if (state.allowSkip) {
        var skipBtn = el('button',
          'background:var(--bw-bg-0);border:1px solid var(--bw-line-subtle);color:var(--bw-fg);' +
          'padding:5px 12px;border-radius:var(--bw-r-sm);font-size:12px;cursor:pointer;',
          'Skip'
        );
        skipBtn.addEventListener('click', function () { submit({ skipped: true }); });
        otherWrap.appendChild(skipBtn);
      }
      wrap.appendChild(otherWrap);
    }

    var footer = el('div',
      'color:var(--bw-fg-subtle);font-size:10.5px;font-family:var(--bw-font-mono);' +
      'letter-spacing:0.2px;margin-top:4px;text-align:center;',
      '↑↓ navigate · Enter select' +
        (state.allowOther ? ' · type for freeform' : '') +
        (state.allowSkip ? ' · Esc skip' : '')
    );
    wrap.appendChild(footer);

    function setHighlight(i) {
      if (state.locked) return;
      if (i < 0) i = 0;
      if (i >= rows.length) i = rows.length - 1;
      state.highlight = i;
      for (var k = 0; k < rows.length; k++) {
        var on = k === i;
        rows[k].row.style.background = on ? 'var(--bw-bg-0)' : 'transparent';
        rows[k].row.style.borderColor = on ? 'var(--bw-line-subtle)' : 'transparent';
        rows[k].enterGlyph.style.opacity = on ? '1' : '0';
      }
    }

    function lock(pickedId, pickedText, skipped) {
      state.locked = true;
      for (var k = 0; k < rows.length; k++) {
        var picked =
          pickedId && state.options[k] && state.options[k].id === pickedId;
        rows[k].row.style.cursor = 'default';
        rows[k].row.style.background = picked ? 'var(--bw-accent-soft, var(--bw-bg-0))' : 'transparent';
        rows[k].row.style.borderColor = picked ? 'var(--bw-accent)' : 'transparent';
        if (!picked) {
          rows[k].num.style.opacity = '0.45';
          rows[k].lab.style.opacity = '0.45';
        }
        rows[k].enterGlyph.style.opacity = '0';
      }
      if (otherWrap) otherWrap.style.display = 'none';
      var status = el('div',
        'color:var(--bw-fg-subtle);font-size:11.5px;font-family:var(--bw-font-mono);' +
        'margin-top:2px;',
        skipped
          ? 'Skipped'
          : pickedText
            ? 'Answered: ' + pickedText
            : pickedId
              ? 'Picked: ' + pickedId
              : ''
      );
      if (footer && footer.parentNode) footer.parentNode.removeChild(footer);
      wrap.appendChild(status);
      if (closeBtn && closeBtn.parentNode) closeBtn.style.visibility = 'hidden';
      document.removeEventListener('keydown', onKey, true);
    }

    function submit(ans) {
      if (state.locked) return;
      var body = { questionId: state.questionId };
      if (ans.choiceId) body.choiceId = ans.choiceId;
      else if (ans.text) body.text = ans.text;
      else if (ans.skipped) body.skipped = true;
      lock(ans.choiceId, ans.text, ans.skipped === true);
      fetch('/api/chat/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).catch(function () {
        // If the POST fails, the registry will GC the question after the TTL.
        // The agent sees "aborted" and stops cleanly.
      });
    }

    function onKey(ev) {
      if (state.locked) return;
      // Don't hijack keys while the user is typing in the freeform input.
      if (otherInput && document.activeElement === otherInput) return;
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        setHighlight(state.highlight + 1);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        setHighlight(state.highlight - 1);
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        var picked = state.options[state.highlight];
        if (picked) submit({ choiceId: picked.id });
      } else if (ev.key === 'Escape' && state.allowSkip) {
        ev.preventDefault();
        submit({ skipped: true });
      } else if (ev.key >= '1' && ev.key <= '9') {
        var idx = parseInt(ev.key, 10) - 1;
        if (state.options[idx]) {
          ev.preventDefault();
          submit({ choiceId: state.options[idx].id });
        }
      }
    }

    document.addEventListener('keydown', onKey, true);
    setHighlight(0);
    list.appendChild(wrap);
    scrollDown();
    return {
      wrap: wrap,
      questionId: state.questionId,
      onAnswered: function (ans) {
        if (!ans || state.locked) return;
        if (ans.skipped) lock(null, null, true);
        else if (ans.choiceId) {
          var opt = null;
          for (var k = 0; k < state.options.length; k++) {
            if (state.options[k].id === ans.choiceId) { opt = state.options[k]; break; }
          }
          lock(ans.choiceId, opt ? opt.label : null, false);
        } else if (ans.text) lock(null, ans.text, false);
        else if (ans.aborted) lock(null, null, true);
      },
    };
  }

  // Multi-step variant for the ask_questions batch tool. One card, one
  // active question at a time, progress dots in the header, left arrow to
  // revisit a previous step. On final answer we POST the whole answer array
  // in one shot so the server cannot observe partial state.
  function makeBatchCard(payload) {
    var state = {
      questionId: payload.questionId,
      questions: Array.isArray(payload.questions) ? payload.questions : [],
      answers: [],
      stepIdx: 0,
      highlight: 0,
      locked: false,
    };
    for (var j = 0; j < state.questions.length; j++) state.answers.push(null);

    var wrap = el('div',
      'align-self:flex-start;max-width:96%;width:96%;background:var(--bw-bg-2);' +
      'border:1px solid var(--bw-line-subtle);border-radius:var(--bw-r-lg);' +
      'padding:14px 14px 10px;font-size:13px;color:var(--bw-fg);' +
      'display:flex;flex-direction:column;gap:8px;'
    );

    var headRow = el('div',
      'display:flex;align-items:flex-start;justify-content:space-between;gap:10px;'
    );
    var qEl = el('div',
      'font-weight:600;color:var(--bw-fg);line-height:1.4;font-size:13.5px;flex:1;'
    );
    headRow.appendChild(qEl);

    var dotsWrap = el('div',
      'display:flex;align-items:center;gap:5px;flex-shrink:0;padding-top:4px;'
    );
    var dots = [];
    for (var di = 0; di < state.questions.length; di++) {
      (function (idx) {
        var dot = el('span',
          'width:8px;height:8px;border-radius:var(--bw-r-full);background:var(--bw-bg-0);' +
          'border:1px solid var(--bw-line-subtle);cursor:pointer;transition:background 120ms, border-color 120ms;'
        );
        dot.title = 'Question ' + (idx + 1);
        dot.addEventListener('click', function () {
          if (state.locked) return;
          if (idx <= state.stepIdx || state.answers[idx - 1]) {
            state.stepIdx = idx;
            state.highlight = 0;
            render();
          }
        });
        dots.push(dot);
        dotsWrap.appendChild(dot);
      })(di);
    }
    headRow.appendChild(dotsWrap);

    var closeBtn = el('button',
      'background:none;border:none;color:var(--bw-fg-subtle);cursor:pointer;' +
      'font-size:16px;line-height:1;padding:2px 4px;border-radius:var(--bw-r-sm);',
      '×'
    );
    closeBtn.title = 'Cancel';
    closeBtn.addEventListener('click', function () { abortCard(); });
    headRow.appendChild(closeBtn);
    wrap.appendChild(headRow);

    var stepBody = el('div', 'display:flex;flex-direction:column;gap:6px;');
    wrap.appendChild(stepBody);

    var navRow = el('div',
      'display:flex;align-items:center;justify-content:space-between;gap:8px;' +
      'margin-top:4px;'
    );
    var backBtn = el('button',
      'background:var(--bw-bg-0);border:1px solid var(--bw-line-subtle);color:var(--bw-fg);' +
      'padding:4px 10px;border-radius:var(--bw-r-sm);font-size:11.5px;cursor:pointer;' +
      'font-family:var(--bw-font-mono);',
      '← Previous'
    );
    backBtn.addEventListener('click', function () { goBack(); });
    var footer = el('div',
      'color:var(--bw-fg-subtle);font-size:10.5px;font-family:var(--bw-font-mono);' +
      'letter-spacing:0.2px;flex:1;text-align:right;',
      ''
    );
    navRow.appendChild(backBtn);
    navRow.appendChild(footer);
    wrap.appendChild(navRow);

    var rows = [];
    var otherInput = null;

    function updateDots() {
      for (var k = 0; k < dots.length; k++) {
        var active = k === state.stepIdx;
        var answered = !!state.answers[k];
        dots[k].style.background = active
          ? 'var(--bw-accent)'
          : answered
            ? 'var(--bw-accent-soft, var(--bw-bg-0))'
            : 'var(--bw-bg-0)';
        dots[k].style.borderColor = active || answered
          ? 'var(--bw-accent)'
          : 'var(--bw-line-subtle)';
      }
    }

    function render() {
      var cur = state.questions[state.stepIdx];
      if (!cur) return;
      qEl.textContent = cur.question || '';
      while (stepBody.firstChild) stepBody.removeChild(stepBody.firstChild);
      rows = [];
      var opts = Array.isArray(cur.options) ? cur.options : [];
      var prev = state.answers[state.stepIdx];
      for (var i = 0; i < opts.length; i++) {
        (function (i, opt) {
          var row = el('div',
            'display:flex;align-items:center;gap:10px;padding:8px 10px;' +
            'border-radius:var(--bw-r-md);cursor:pointer;transition:background 120ms;' +
            'border:1px solid transparent;'
          );
          var num = el('span',
            'width:22px;height:22px;flex-shrink:0;border-radius:var(--bw-r-sm);' +
            'background:var(--bw-bg-0);color:var(--bw-fg-muted);font-size:11.5px;' +
            'font-family:var(--bw-font-mono);display:flex;align-items:center;justify-content:center;',
            String(i + 1)
          );
          var lab = el('span', 'color:var(--bw-fg);font-size:13px;flex:1;', opt.label || opt.id);
          var enterGlyph = el('span',
            'color:var(--bw-fg-subtle);font-size:12px;opacity:0;transition:opacity 120ms;',
            '↵'
          );
          row.appendChild(num);
          row.appendChild(lab);
          row.appendChild(enterGlyph);
          row.addEventListener('mouseenter', function () { setHighlight(i); });
          row.addEventListener('click', function () { submitStep({ choiceId: opt.id }); });
          stepBody.appendChild(row);
          rows.push({ row: row, num: num, lab: lab, enterGlyph: enterGlyph });
        })(i, opts[i]);
      }

      otherInput = null;
      if (cur.allowOther !== false) {
        var otherWrap = el('div',
          'display:flex;align-items:center;gap:10px;padding:6px 8px;margin-top:2px;' +
          'border-top:1px solid var(--bw-line-subtle);padding-top:10px;'
        );
        var pencil = el('span',
          'width:22px;height:22px;flex-shrink:0;border-radius:var(--bw-r-sm);' +
          'background:var(--bw-bg-0);color:var(--bw-fg-muted);font-size:12px;' +
          'display:flex;align-items:center;justify-content:center;',
          '✎'
        );
        otherInput = document.createElement('input');
        otherInput.type = 'text';
        otherInput.placeholder = 'Something else…';
        otherInput.style.cssText =
          'flex:1;background:transparent;border:none;outline:none;color:var(--bw-fg);' +
          'font-size:13px;font-family:inherit;padding:2px 0;';
        if (prev && prev.text) otherInput.value = prev.text;
        otherInput.addEventListener('keydown', function (ev) {
          if (state.locked) return;
          if (ev.key === 'Enter') {
            ev.preventDefault();
            var v = otherInput.value.trim();
            if (v) submitStep({ text: v });
          } else {
            ev.stopPropagation();
          }
        });
        otherWrap.appendChild(pencil);
        otherWrap.appendChild(otherInput);
        if (cur.allowSkip !== false) {
          var skipBtn = el('button',
            'background:var(--bw-bg-0);border:1px solid var(--bw-line-subtle);color:var(--bw-fg);' +
            'padding:5px 12px;border-radius:var(--bw-r-sm);font-size:12px;cursor:pointer;',
            'Skip'
          );
          skipBtn.addEventListener('click', function () { submitStep({ skipped: true }); });
          otherWrap.appendChild(skipBtn);
        }
        stepBody.appendChild(otherWrap);
      }

      // Restore prior highlight for this step if the user answered earlier.
      var preHi = 0;
      if (prev && prev.choiceId) {
        for (var h = 0; h < opts.length; h++) {
          if (opts[h].id === prev.choiceId) { preHi = h; break; }
        }
      }
      state.highlight = preHi;
      setHighlight(preHi);

      backBtn.style.visibility = state.stepIdx > 0 ? 'visible' : 'hidden';
      var isLast = state.stepIdx === state.questions.length - 1;
      footer.textContent =
        'Step ' + (state.stepIdx + 1) + '/' + state.questions.length +
        ' · ↑↓ pick · Enter ' + (isLast ? 'submit' : 'next') +
        (state.stepIdx > 0 ? ' · ← back' : '') +
        (cur.allowSkip !== false ? ' · Esc skip' : '');
      updateDots();
    }

    function setHighlight(i) {
      if (state.locked) return;
      if (i < 0) i = 0;
      if (i >= rows.length) i = rows.length - 1;
      state.highlight = i;
      for (var k = 0; k < rows.length; k++) {
        var on = k === i;
        rows[k].row.style.background = on ? 'var(--bw-bg-0)' : 'transparent';
        rows[k].row.style.borderColor = on ? 'var(--bw-line-subtle)' : 'transparent';
        rows[k].enterGlyph.style.opacity = on ? '1' : '0';
      }
    }

    function submitStep(ans) {
      if (state.locked) return;
      state.answers[state.stepIdx] = ans;
      if (state.stepIdx < state.questions.length - 1) {
        state.stepIdx++;
        render();
      } else {
        submitAll();
      }
    }

    function goBack() {
      if (state.locked) return;
      if (state.stepIdx === 0) return;
      state.stepIdx--;
      render();
    }

    function submitAll() {
      if (state.locked) return;
      lockWith('Submitted');
      fetch('/api/chat/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: state.questionId,
          answers: state.answers,
        }),
      }).catch(function () {
        // If the POST fails, the registry will GC the question after the TTL.
      });
    }

    function abortCard() {
      if (state.locked) return;
      lockWith('Cancelled');
      fetch('/api/chat/answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: state.questionId, skipped: true }),
      }).catch(function () {});
    }

    function lockWith(status) {
      state.locked = true;
      document.removeEventListener('keydown', onKey, true);
      while (stepBody.firstChild) stepBody.removeChild(stepBody.firstChild);
      var summary = el('div',
        'display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--bw-fg-subtle);' +
        'font-family:var(--bw-font-mono);padding:2px 0;'
      );
      for (var k = 0; k < state.questions.length; k++) {
        var ans = state.answers[k];
        var txt = 'Q' + (k + 1) + ': ';
        if (!ans) txt += '—';
        else if (ans.skipped) txt += 'skipped';
        else if (ans.text) txt += '"' + ans.text + '"';
        else if (ans.choiceId) {
          var opts2 = state.questions[k].options || [];
          var lbl = null;
          for (var m = 0; m < opts2.length; m++) {
            if (opts2[m].id === ans.choiceId) { lbl = opts2[m].label; break; }
          }
          txt += lbl || ans.choiceId;
        } else txt += '—';
        summary.appendChild(el('div', '', txt));
      }
      stepBody.appendChild(summary);
      closeBtn.style.visibility = 'hidden';
      backBtn.style.visibility = 'hidden';
      footer.textContent = status;
      updateDots();
    }

    function onKey(ev) {
      if (state.locked) return;
      if (otherInput && document.activeElement === otherInput) return;
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        setHighlight(state.highlight + 1);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        setHighlight(state.highlight - 1);
      } else if (ev.key === 'ArrowLeft') {
        if (state.stepIdx > 0) { ev.preventDefault(); goBack(); }
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        var cur = state.questions[state.stepIdx];
        var opt = cur && cur.options && cur.options[state.highlight];
        if (opt) submitStep({ choiceId: opt.id });
      } else if (ev.key === 'Escape') {
        var curE = state.questions[state.stepIdx];
        if (curE && curE.allowSkip !== false) {
          ev.preventDefault();
          submitStep({ skipped: true });
        }
      } else if (ev.key >= '1' && ev.key <= '9') {
        var idx = parseInt(ev.key, 10) - 1;
        var curN = state.questions[state.stepIdx];
        var optN = curN && curN.options && curN.options[idx];
        if (optN) {
          ev.preventDefault();
          submitStep({ choiceId: optN.id });
        }
      }
    }

    document.addEventListener('keydown', onKey, true);
    render();
    list.appendChild(wrap);
    scrollDown();
    return {
      wrap: wrap,
      questionId: state.questionId,
      onAnswered: function (ans) {
        if (!ans || state.locked) return;
        if (Array.isArray(ans.batchAnswers)) {
          // Replay path: server confirms the answers we sent. Hydrate state
          // so the lock summary reflects the real picks.
          for (var k = 0; k < state.questions.length && k < ans.batchAnswers.length; k++) {
            state.answers[k] = ans.batchAnswers[k] || null;
          }
          lockWith('Submitted');
        } else if (ans.aborted) {
          lockWith('Cancelled');
        }
      },
    };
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
    var askCards = {};
    var askByToolId = {};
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
      // Any well-formed frame (event or comment-with-id) means the stream is
      // healthy again — drop the reconnect counter so a future drop gets a
      // full retry budget instead of inheriting the previous one.
      state.reconnectAttempts = 0;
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
        if (isAskUserTool(payload.name)) {
          // The pick_option tool renders a proper interactive card via the
          // ask_question SSE event — suppress the plain tool card so the UI
          // doesn't show the raw {question, options} JSON too.
          askByToolId[payload.id] = true;
          return;
        }
        var card = makeToolCard(payload.name, payload.input);
        toolCards[payload.id] = card;
        scrollDown();
        showThinking();
      } else if (event === 'tool_result') {
        if (askByToolId[payload.id]) {
          delete askByToolId[payload.id];
          return;
        }
        var c = toolCards[payload.id];
        if (!c) return;
        if (payload.error) markToolError(c, payload.error);
        else {
          if (payload.image) attachImage(c, payload.image, payload.mime);
          if (payload.text) markToolOk(c, payload.text);
        }
      } else if (event === 'ask_question') {
        hideThinking();
        if (!askCards[payload.questionId]) {
          askCards[payload.questionId] = makeQuestionCard(payload);
        }
      } else if (event === 'ask_batch') {
        hideThinking();
        if (!askCards[payload.questionId]) {
          askCards[payload.questionId] = makeBatchCard(payload);
        }
      } else if (event === 'ask_answer') {
        var qc = askCards[payload.questionId];
        if (qc) qc.onAnswered(payload.answer || {});
        showThinking();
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
