export const EXPORT_MODAL_JS = String.raw`
(function(){
  var modal = document.getElementById('export-modal');
  if (!modal) return;
  var backdrop = modal.querySelector('.bw-modal-backdrop');
  var boardSel = document.getElementById('export-board');
  var targetInput = document.getElementById('export-target');
  var errEl = document.getElementById('export-error');
  var resultEl = document.getElementById('export-result');
  var cancelBtn = document.getElementById('export-cancel');
  var submitBtn = document.getElementById('export-submit');
  var fmts = ['zip','agent','png','jpeg','pdf','frames','gif','mp4','html','react','figma','vite','next'];
  var allBoardsToggle = document.getElementById('export-all-boards');
  function getChecked() {
    var out = [];
    for (var i = 0; i < fmts.length; i++) {
      var el = document.getElementById('fmt-' + fmts[i]);
      if (el && el.checked) out.push(fmts[i]);
    }
    return out;
  }
  function syncAllBoardsState() {
    if (!allBoardsToggle) return;
    boardSel.disabled = !!allBoardsToggle.checked;
  }
  async function populateBoards(){
    try {
      var res = await fetch('/__boardwright/boards.json');
      var data = await res.json();
      var boards = (data && data.boards) || [];
      boardSel.innerHTML = '';
      for (var i = 0; i < boards.length; i++) {
        var o = document.createElement('option');
        o.value = boards[i].name;
        o.textContent = boards[i].name + ' (' + boards[i].width + '×' + boards[i].height + ')';
        boardSel.appendChild(o);
      }
    } catch (e) { errEl.textContent = 'could not load boards: ' + (e && e.message || e); }
  }
  function open(boardName){
    modal.hidden = false;
    modal.classList.remove('loading');
    errEl.textContent = '';
    resultEl.style.display = 'none';
    resultEl.innerHTML = '';
    submitBtn.disabled = false;
    cancelBtn.disabled = false;
    if (allBoardsToggle) { allBoardsToggle.checked = false; }
    syncAllBoardsState();
    populateBoards().then(function(){
      if (boardName) boardSel.value = boardName;
    });
  }
  if (allBoardsToggle) allBoardsToggle.addEventListener('change', syncAllBoardsState);
  function close(){ modal.hidden = true; }
  window.__bwOpenExport = open;
  if (backdrop) backdrop.addEventListener('click', function(){ if (!modal.classList.contains('loading')) close(); });
  cancelBtn.addEventListener('click', close);
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape' && !modal.hidden && !modal.classList.contains('loading')) close();
  });
  function escapeHtml(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }
  function renderProgress(progress, results) {
    var lines = [];
    if (results) {
      lines.push('<div style="color:var(--bw-accent,#18a0fb);font-weight:600;margin-bottom:6px;">\u2713 Export complete</div>');
      for (var i = 0; i < results.length; i++) {
        var r = results[i];
        lines.push('<div><b>' + escapeHtml(r.board) + '</b> \u2192 <code>' + escapeHtml(r.outDir) + '</code></div>');
        for (var j = 0; j < r.artifacts.length; j++) {
          var a = r.artifacts[j];
          lines.push('<div style="padding-left:12px;color:var(--bw-fg-muted);">' + escapeHtml(a.format) + ': <code>' + escapeHtml(a.path) + '</code>' + (a.summary ? ' \u2014 ' + escapeHtml(a.summary) : '') + '</div>');
        }
      }
    } else {
      for (var k = 0; k < progress.length; k++) {
        var p = progress[k];
        lines.push('<div style="color:var(--bw-fg-muted);font-family:var(--bw-font-mono);font-size:11px;">' + escapeHtml(p) + '</div>');
      }
    }
    resultEl.innerHTML = lines.join('');
    resultEl.style.display = 'block';
  }
  submitBtn.addEventListener('click', async function(){
    var formats = getChecked();
    if (formats.length === 0) { errEl.textContent = 'pick at least one format'; return; }
    var allBoards = !!(allBoardsToggle && allBoardsToggle.checked);
    var board = allBoards ? undefined : boardSel.value;
    if (!allBoards && !board) { errEl.textContent = 'pick a board'; return; }
    errEl.textContent = '';
    resultEl.style.display = 'none';
    resultEl.innerHTML = '';
    modal.classList.add('loading');
    submitBtn.disabled = true;
    cancelBtn.disabled = true;
    var progressLines = [];
    try {
      var respEl = document.getElementById('export-responsive');
      var responsiveVal = respEl && respEl.value ? respEl.value : 'off';
      var payload = {
        board: board,
        allBoards: allBoards || undefined,
        formats: formats,
        target: (targetInput.value || '').trim() || undefined,
        responsive: (responsiveVal === 'scale' || responsiveVal === 'breakpoints') ? responsiveVal : undefined,
        stream: true,
      };
      var res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
        body: JSON.stringify(payload),
      });
      if (!res.ok || !res.body) {
        var data = await res.json().catch(function(){ return null; });
        errEl.textContent = (data && data.error) || ('HTTP ' + res.status);
        modal.classList.remove('loading');
        submitBtn.disabled = false;
        cancelBtn.disabled = false;
        return;
      }
      var reader = res.body.getReader();
      var decoder = new TextDecoder('utf-8');
      var buf = '';
      var finalResults = null;
      var errorMsg = null;
      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buf += decoder.decode(chunk.value, { stream: true });
        var parts = buf.split('\n\n');
        buf = parts.pop();
        for (var ci = 0; ci < parts.length; ci++) {
          var raw = parts[ci].replace(/^data:\s*/, '');
          if (!raw) continue;
          try {
            var ev = JSON.parse(raw);
            if (ev.kind === 'start') progressLines.push('starting: ' + (ev.formats || []).join(', '));
            else if (ev.kind === 'board:start') progressLines.push('board ' + ev.board + ' (' + (ev.index + 1) + '/' + ev.total + ')');
            else if (ev.kind === 'ir:done') progressLines.push('  IR extracted');
            else if (ev.kind === 'emit:start') progressLines.push('  emitting ' + ev.format + '\u2026');
            else if (ev.kind === 'emit:done') progressLines.push('  \u2713 ' + ev.format);
            else if (ev.kind === 'done') finalResults = ev.results;
            else if (ev.kind === 'error') errorMsg = ev.message;
            renderProgress(progressLines, null);
          } catch (_) { /* skip malformed */ }
        }
      }
      modal.classList.remove('loading');
      submitBtn.disabled = false;
      cancelBtn.disabled = false;
      if (errorMsg) {
        errEl.textContent = errorMsg;
        return;
      }
      if (finalResults) renderProgress(progressLines, finalResults);
    } catch (e) {
      modal.classList.remove('loading');
      submitBtn.disabled = false;
      cancelBtn.disabled = false;
      errEl.textContent = (e && e.message) || String(e);
    }
  });
})();
`;
