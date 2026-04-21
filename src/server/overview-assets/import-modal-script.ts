export const IMPORT_MODAL_JS = String.raw`
(function(){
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
