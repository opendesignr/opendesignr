export const CHAT_ATTACHMENTS_SCRIPT = String.raw`
  function renderAttachment() {
    while (attachSlot.firstChild) attachSlot.removeChild(attachSlot.firstChild);
    if (state.attachment) attachSlot.appendChild(renderElementChip(state.attachment));
    for (var i = 0; i < state.fileAttachments.length; i++) {
      attachSlot.appendChild(renderFileChip(state.fileAttachments[i], i));
    }
    if (state.uploading) {
      attachSlot.appendChild(el('div',
        'font-size:11px;color:var(--bw-fg-subtle);padding:6px 10px;align-self:center;' +
        'font-family:var(--bw-font-mono);letter-spacing:0.1px;',
        'Uploading…'
      ));
    }
  }

  function renderElementChip(a) {
    var chip = el('div',
      'display:flex;align-items:center;gap:var(--bw-s-2);padding:8px 12px;' +
      'background:var(--bw-accent-soft);border:1px solid rgba(0,47,167,0.28);border-radius:var(--bw-r-md);' +
      'font-size:12px;color:var(--bw-fg);max-width:100%;'
    );
    var swatch = el('span',
      'width:10px;height:10px;border-radius:2px;flex-shrink:0;box-shadow:0 0 0 1px rgba(12,10,8,0.14);background:' +
      (a.styles && a.styles.color ? a.styles.color : 'var(--bw-accent)') + ';'
    );
    var label = el('span', 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
    var tagSpan = el('span', 'font-family:var(--bw-font-mono);color:var(--bw-accent);font-weight:600;');
    tagSpan.textContent = '<' + a.tag + '>';
    label.appendChild(tagSpan);
    if (a.text) {
      label.appendChild(document.createTextNode(' "' + a.text.slice(0, 60) + (a.text.length > 60 ? '…' : '') + '"'));
    }
    var boardHint = el('span', 'color:var(--bw-fg-subtle);font-size:11px;margin-left:6px;font-family:var(--bw-font-mono);', '· ' + a.board);
    label.appendChild(boardHint);
    chip.appendChild(swatch);
    chip.appendChild(label);
    chip.appendChild(makeChipClose(function () {
      state.attachment = null;
      clearPinnedOverlay();
      renderAttachment();
    }));
    return chip;
  }

  function renderFileChip(f, idx) {
    var chip = el('div',
      'display:flex;align-items:center;gap:8px;padding:4px 10px 4px 4px;' +
      'background:var(--bw-bg-2);border:1px solid var(--bw-line);border-radius:var(--bw-r-md);' +
      'font-size:12px;color:var(--bw-fg);max-width:100%;'
    );
    if (f.mime && f.mime.indexOf('image/') === 0) {
      var img = document.createElement('img');
      img.src = f.url;
      img.alt = f.name;
      img.style.cssText =
        'width:28px;height:28px;object-fit:cover;border-radius:var(--bw-r-xs);flex-shrink:0;' +
        'background:var(--bw-bg-0);';
      chip.appendChild(img);
    } else {
      var badge = el('span',
        'width:28px;height:28px;border-radius:var(--bw-r-xs);background:var(--bw-bg-0);' +
        'display:flex;align-items:center;justify-content:center;font-family:var(--bw-font-mono);' +
        'font-size:9px;color:var(--bw-fg-subtle);letter-spacing:0.2px;flex-shrink:0;',
        ((f.mime || '').split('/')[1] || 'file').slice(0, 4).toUpperCase()
      );
      chip.appendChild(badge);
    }
    var label = el('span',
      'min-width:0;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
    );
    label.title = f.name;
    label.textContent = f.name;
    chip.appendChild(label);
    chip.appendChild(makeChipClose(function () {
      state.fileAttachments.splice(idx, 1);
      renderAttachment();
    }));
    return chip;
  }

  function makeChipClose(onClick) {
    var close = el('span',
      'cursor:pointer;color:var(--bw-fg-subtle);font-size:16px;line-height:1;padding:0 2px;flex-shrink:0;' +
      'transition:color var(--bw-dur-fast) var(--bw-ease);',
      '×'
    );
    close.onmouseenter = function () { close.style.color = 'var(--bw-fg)'; };
    close.onmouseleave = function () { close.style.color = 'var(--bw-fg-subtle)'; };
    close.onclick = onClick;
    return close;
  }

  // Shared entry point for +/paste/drop. Uploads each file to /api/upload,
  // appends the response entries to state.fileAttachments. All three callers
  // end up here so behavior stays consistent.
  function addFiles(fileList) {
    var files = [];
    for (var i = 0; i < fileList.length; i++) files.push(fileList[i]);
    if (!files.length) return;
    var fd = new FormData();
    for (var j = 0; j < files.length; j++) fd.append('file', files[j], files[j].name || 'pasted');
    state.uploading = true;
    renderAttachment();
    fetch('/api/upload', { method: 'POST', body: fd })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, json: j }; }); })
      .then(function (res) {
        state.uploading = false;
        if (!res.ok || !res.json || res.json.ok === false) {
          var msg = (res.json && res.json.error) || ('HTTP ' + res.ok);
          pushUploadError('Upload failed: ' + msg);
          renderAttachment();
          return;
        }
        var uploaded = res.json.files || [];
        for (var k = 0; k < uploaded.length; k++) state.fileAttachments.push(uploaded[k]);
        if (res.json.errors && res.json.errors.length) {
          pushUploadError(
            'Some files were rejected: ' +
            res.json.errors.map(function (e) { return e.filename + ' (' + e.reason + ')'; }).join(', ')
          );
        }
        renderAttachment();
        if (window.__bwAssets && typeof window.__bwAssets.refresh === 'function') {
          try { window.__bwAssets.refresh(); } catch (_) {}
        }
      })
      .catch(function (err) {
        state.uploading = false;
        pushUploadError('Upload failed: ' + (err && err.message ? err.message : err));
        renderAttachment();
      });
  }

  function pushUploadError(msg) {
    var row = el('div',
      'align-self:flex-start;max-width:94%;background:var(--bw-danger-soft);' +
      'border:1px solid rgba(176,27,62,0.28);' +
      'color:var(--bw-danger-fg);padding:8px 12px;border-radius:var(--bw-r-md);font-size:12px;' +
      'white-space:pre-wrap;',
      msg
    );
    list.appendChild(row);
    scrollDown();
  }

`;
