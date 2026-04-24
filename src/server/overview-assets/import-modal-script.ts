export const IMPORT_MODAL_JS = String.raw`
(function(){
  var boardModal = document.getElementById('board-modal');
  if (boardModal) {
    var boardBackdrop = boardModal.querySelector('.bw-modal-backdrop');
    var boardName = document.getElementById('board-name');
    var boardFrom = document.getElementById('board-from');
    var boardWidth = document.getElementById('board-width');
    var boardHeight = document.getElementById('board-height');
    var boardErr = document.getElementById('board-error');
    var boardCancel = document.getElementById('board-cancel');
    var boardSubmit = document.getElementById('board-submit');
    function closeBoard(){ boardModal.hidden = true; }
    async function refreshBoardChoices(){
      try {
        var res = await fetch('/__boardwright/boards.json');
        var data = await res.json();
        var boards = data.boards || [];
        boardFrom.innerHTML = '<option value="">Blank</option>' + boards.map(function(b){
          return '<option value="' + String(b.name).replace(/"/g, '&quot;') + '">' + b.name + ' (' + b.width + '×' + b.height + ')</option>';
        }).join('');
      } catch (_) {}
    }
    window.__bwOpenNewBoard = function(){
      boardModal.hidden = false;
      boardModal.classList.remove('loading');
      boardErr.textContent = '';
      boardName.value = '';
      boardWidth.value = '1200';
      boardHeight.value = '630';
      boardSubmit.disabled = false;
      boardCancel.disabled = false;
      refreshBoardChoices();
      setTimeout(function(){ boardName.focus(); }, 40);
    };
    if (boardBackdrop) boardBackdrop.addEventListener('click', function(){ if (!boardModal.classList.contains('loading')) closeBoard(); });
    boardCancel.addEventListener('click', closeBoard);
    boardName.addEventListener('keydown', function(e){ if (e.key === 'Enter') boardSubmit.click(); });
    boardSubmit.addEventListener('click', async function(){
      var name = (boardName.value || '').trim();
      if (!name) { boardErr.textContent = 'enter a board name'; return; }
      boardModal.classList.add('loading');
      boardSubmit.disabled = true;
      boardCancel.disabled = true;
      try {
        var from = boardFrom.value || undefined;
        var payload = {
          name: name,
          from: from,
          width: from ? undefined : (Number(boardWidth.value) || 1200),
          height: from ? undefined : (Number(boardHeight.value) || 630),
        };
        var res = await fetch('/api/boards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        var data = await res.json().catch(function(){ return null; });
        if (data && data.ok) {
          closeBoard();
          window.location.href = '/';
        } else {
          boardErr.textContent = (data && (data.reason || data.error)) || ('HTTP ' + res.status);
          boardModal.classList.remove('loading');
          boardSubmit.disabled = false;
          boardCancel.disabled = false;
        }
      } catch (e) {
        boardErr.textContent = (e && e.message) || String(e);
        boardModal.classList.remove('loading');
        boardSubmit.disabled = false;
        boardCancel.disabled = false;
      }
    });
  }

  var modal = document.getElementById('import-modal');
  if (!modal) return;
  var backdrop = modal.querySelector('.bw-modal-backdrop');
  var urlInput = document.getElementById('import-url');
  var nameInput = document.getElementById('import-name');
  var widthInput = document.getElementById('import-width');
  var errEl = document.getElementById('import-error');
  var cancelBtn = document.getElementById('import-cancel');
  var submitBtn = document.getElementById('import-submit');
  function open(){
    modal.hidden = false;
    modal.classList.remove('loading');
    errEl.textContent = '';
    urlInput.value = '';
    if (nameInput) nameInput.value = '';
    submitBtn.disabled = false;
    cancelBtn.disabled = false;
    setTimeout(function(){ urlInput.focus(); }, 40);
  }
  function close(){ modal.hidden = true; }
  window.__bwOpenImport = open;
  if (backdrop) backdrop.addEventListener('click', function(){ if (!modal.classList.contains('loading')) close(); });
  cancelBtn.addEventListener('click', close);
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape' && !modal.hidden && !modal.classList.contains('loading')) close();
  });
  urlInput.addEventListener('keydown', function(e){
    if (e.key === 'Enter') submitBtn.click();
  });
  submitBtn.addEventListener('click', async function(){
    var u = (urlInput.value || '').trim();
    if (!u) { errEl.textContent = 'enter a URL'; return; }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    errEl.textContent = '';
    modal.classList.add('loading');
    submitBtn.disabled = true;
    cancelBtn.disabled = true;
    try {
      var payload = {
        url: u,
        name: (nameInput.value || '').trim() || undefined,
        width: Number(widthInput.value) || 1440,
      };
      var res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      var data = await res.json().catch(function(){ return null; });
      if (data && data.ok) {
        window.location.href = '/';
      } else {
        var msg = (data && data.error) || ('HTTP ' + res.status);
        errEl.textContent = msg;
        modal.classList.remove('loading');
        submitBtn.disabled = false;
        cancelBtn.disabled = false;
      }
    } catch (e) {
      errEl.textContent = (e && e.message) || String(e);
      modal.classList.remove('loading');
      submitBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });
})();
`;
