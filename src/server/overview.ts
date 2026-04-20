import type { BoardwrightConfig } from "../config.js";
import { UI_FONT_HEAD } from "./ui-tokens.js";

const OVERVIEW_CSS = `
html, body {
  margin: 0; padding: 0; height: 100%; overflow: hidden;
  background: var(--bw-bg-0);
  font-family: var(--bw-font-sans);
  color: var(--bw-fg);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
#viewport {
  position: fixed; inset: 0; overflow: hidden; cursor: grab;
  background-color: var(--bw-bg-0);
  background-image:
    radial-gradient(circle at 1px 1px, var(--bw-grid-major) 1.25px, transparent 1.75px),
    radial-gradient(circle at 1px 1px, var(--bw-grid-minor) 1px, transparent 1.4px);
  background-size: 120px 120px, 24px 24px;
  background-position: 0 0, 0 0;
  user-select: none;
  -webkit-user-select: none;
}
#viewport.dragging { cursor: grabbing; }
#viewport.no-grid { background-image: none; }
#world { position: absolute; top: 0; left: 0; transform-origin: 0 0; will-change: transform; }
.board-frame {
  position: absolute;
  box-shadow: var(--bw-sh-lg);
  background: #fff;
  border-radius: var(--bw-r-sm);
}
.board-frame iframe { display: block; border: 0; background: transparent; pointer-events: none; }
.board-frame.bw-pick-on iframe { pointer-events: auto; }
.board-label {
  position: absolute; left: 0;
  font-family: var(--bw-font-sans);
  font-size: 52px; font-weight: 600; letter-spacing: -1.4px;
  color: var(--bw-fg);
  pointer-events: none;
}
.board-label .dim {
  color: var(--bw-fg-subtle);
  font-weight: 400;
  margin-left: var(--bw-s-4);
  font-size: 32px;
  font-family: var(--bw-font-mono);
  letter-spacing: 0;
}
#hud {
  position: fixed; top: var(--bw-s-3); left: var(--bw-s-3);
  background: rgba(255,253,248,0.82);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  padding: var(--bw-s-2) var(--bw-s-3);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
  font-size: 11.5px;
  font-family: var(--bw-font-mono);
  color: var(--bw-fg);
  letter-spacing: 0.2px;
  pointer-events: none;
  z-index: 10;
  box-shadow: var(--bw-sh-sm);
}
#controls {
  position: fixed; bottom: var(--bw-s-4); left: 50%;
  transform: translateX(-50%);
  display: flex; gap: 2px;
  background: rgba(255,253,248,0.88);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  border: 1px solid var(--bw-line);
  padding: 4px;
  border-radius: var(--bw-r-lg);
  box-shadow: var(--bw-sh-lg);
  z-index: 10;
}
#controls button {
  background: transparent;
  color: var(--bw-fg);
  border: 0;
  padding: 7px var(--bw-s-3);
  border-radius: var(--bw-r-sm);
  cursor: pointer;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  letter-spacing: 0.1px;
  transition: background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
#controls button:hover { background: var(--bw-bg-3); }
#controls button:active { background: var(--bw-accent-soft); color: var(--bw-accent-hover); }
#empty {
  position: fixed; inset: 0;
  display: flex; align-items: center; justify-content: center;
  font-size: 14px;
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-sans);
  letter-spacing: 0.1px;
}
#empty code {
  font-family: var(--bw-font-mono);
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  padding: 2px 7px;
  border-radius: var(--bw-r-xs);
  font-size: 12px;
  color: var(--bw-accent-hover);
}

#panel {
  position: fixed; top: 0; right: 0; bottom: 0;
  width: 340px;
  background: var(--bw-bg-1);
  border-left: 1px solid var(--bw-line);
  transform: translateX(calc(100% - 40px));
  transition: transform var(--bw-dur-slow) var(--bw-ease);
  z-index: 20;
  display: flex; flex-direction: column;
  font-family: var(--bw-font-sans);
  font-size: 13px;
  color: var(--bw-fg);
}
#panel.open { transform: translateX(0); box-shadow: var(--bw-sh-xl); }
#panel-tab {
  position: absolute; left: 0; top: 50%;
  transform: translate(-100%, -50%);
  background: var(--bw-bg-1);
  border: 1px solid var(--bw-line);
  border-right: 0;
  padding: var(--bw-s-3) 10px;
  border-radius: var(--bw-r-md) 0 0 var(--bw-r-md);
  cursor: pointer;
  color: var(--bw-fg);
  writing-mode: vertical-rl;
  font-family: var(--bw-font-sans);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 1.6px;
  text-transform: uppercase;
  user-select: none;
  transition: background var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease);
}
#panel-tab:hover { background: var(--bw-bg-3); border-color: var(--bw-line-strong); }
#panel-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--bw-s-5) var(--bw-s-4) var(--bw-s-6);
  scrollbar-width: thin;
  scrollbar-color: var(--bw-line-strong) transparent;
}
#panel-body::-webkit-scrollbar { width: 8px; }
#panel-body::-webkit-scrollbar-track { background: transparent; }
#panel-body::-webkit-scrollbar-thumb { background: var(--bw-line); border-radius: var(--bw-r-full); }
#panel-body::-webkit-scrollbar-thumb:hover { background: var(--bw-line-strong); }
#panel h3 {
  margin: 0 0 var(--bw-s-2);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  color: var(--bw-fg-subtle);
}
#panel .board-group {
  margin-bottom: var(--bw-s-4);
  padding: var(--bw-s-3);
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
}
#panel .board-group-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--bw-fg);
  margin-bottom: var(--bw-s-3);
  letter-spacing: -0.1px;
}
#panel .ctl-row {
  display: flex; flex-direction: column;
  gap: var(--bw-s-1);
  margin-bottom: var(--bw-s-3);
}
#panel .ctl-row label {
  font-size: 11px;
  color: var(--bw-fg-muted);
  display: flex;
  justify-content: space-between;
  letter-spacing: 0.1px;
}
#panel .ctl-row label .val {
  color: var(--bw-fg);
  font-family: var(--bw-font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
#panel .ctl-row input[type=range] {
  -webkit-appearance: none; appearance: none;
  width: 100%; height: 18px;
  background: transparent; cursor: pointer;
}
#panel .ctl-row input[type=range]::-webkit-slider-runnable-track {
  height: 4px;
  background: var(--bw-bg-3);
  border-radius: var(--bw-r-full);
  border: 1px solid var(--bw-line-subtle);
}
#panel .ctl-row input[type=range]::-moz-range-track {
  height: 4px;
  background: var(--bw-bg-3);
  border-radius: var(--bw-r-full);
  border: 1px solid var(--bw-line-subtle);
}
#panel .ctl-row input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none;
  width: 14px; height: 14px;
  margin-top: -6px;
  background: var(--bw-fg);
  border: 1px solid var(--bw-line-strong);
  border-radius: var(--bw-r-full);
  box-shadow: 0 2px 4px rgba(12,10,8,0.18);
  transition: transform var(--bw-dur-fast) var(--bw-ease), background var(--bw-dur-fast);
}
#panel .ctl-row input[type=range]::-moz-range-thumb {
  width: 14px; height: 14px;
  background: var(--bw-fg);
  border: 1px solid var(--bw-line-strong);
  border-radius: var(--bw-r-full);
  box-shadow: 0 2px 4px rgba(12,10,8,0.18);
}
#panel .ctl-row input[type=range]:hover::-webkit-slider-thumb { transform: scale(1.15); }
#panel .ctl-row input[type=range]:active::-webkit-slider-thumb { background: var(--bw-accent); border-color: var(--bw-accent); }
#panel .ctl-row input[type=color] {
  width: 100%; height: 30px;
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-sm);
  padding: 3px;
  cursor: pointer;
  transition: border-color var(--bw-dur-fast);
}
#panel .ctl-row input[type=color]:hover { border-color: var(--bw-line-strong); }
#panel .ctl-row input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
#panel .ctl-row input[type=color]::-webkit-color-swatch { border: 0; border-radius: var(--bw-r-xs); }
#panel .ctl-row input[type=color]::-moz-color-swatch { border: 0; border-radius: var(--bw-r-xs); }
#panel .ctl-row input[type=text],
#panel .ctl-row input[type=number] {
  width: 100%;
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-sm);
  padding: 7px var(--bw-s-3);
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  font-size: 13px;
  box-sizing: border-box;
  transition: border-color var(--bw-dur-fast), background var(--bw-dur-fast);
}
#panel .ctl-row input[type=text]:focus,
#panel .ctl-row input[type=number]:focus {
  outline: none;
  border-color: var(--bw-accent);
  background: var(--bw-bg-2);
}
#panel .ctl-row input[type=checkbox] {
  width: 16px; height: 16px;
  accent-color: var(--bw-accent);
  cursor: pointer;
}
#panel .empty-note {
  color: var(--bw-fg-muted);
  font-size: 12.5px;
  line-height: 1.6;
}
#panel .empty-note code {
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  padding: 1px 6px;
  border-radius: var(--bw-r-xs);
  font-size: 11.5px;
  font-family: var(--bw-font-mono);
  color: var(--bw-accent-hover);
}

/* Figma-style direct-manipulation gizmo (screen-space, outside #world) */
#bw-gizmo {
  position: fixed; pointer-events: none; z-index: 25;
  outline: 2px solid var(--bw-select);
  outline-offset: -1px; box-sizing: border-box;
}
#bw-gizmo.no-rot { outline-color: var(--bw-select); }
.bw-handle {
  position: absolute; width: 10px; height: 10px;
  background: #fff;
  border: 1.5px solid var(--bw-select);
  box-sizing: border-box;
  pointer-events: auto;
  border-radius: 1px;
}
.bw-handle[data-h="tl"] { top: -5px; left: -5px; cursor: nwse-resize; }
.bw-handle[data-h="tc"] { top: -5px; left: 50%; transform: translateX(-50%); cursor: ns-resize; }
.bw-handle[data-h="tr"] { top: -5px; right: -5px; cursor: nesw-resize; }
.bw-handle[data-h="ml"] { top: 50%; left: -5px; transform: translateY(-50%); cursor: ew-resize; }
.bw-handle[data-h="mr"] { top: 50%; right: -5px; transform: translateY(-50%); cursor: ew-resize; }
.bw-handle[data-h="bl"] { bottom: -5px; left: -5px; cursor: nesw-resize; }
.bw-handle[data-h="bc"] { bottom: -5px; left: 50%; transform: translateX(-50%); cursor: ns-resize; }
.bw-handle[data-h="br"] { bottom: -5px; right: -5px; cursor: nwse-resize; }
.bw-rot-handle {
  position: absolute; top: -26px; left: 50%;
  width: 12px; height: 12px;
  background: #fff;
  border: 1.5px solid var(--bw-select);
  border-radius: 50%;
  transform: translateX(-50%);
  pointer-events: auto;
  cursor: grab;
  box-sizing: border-box;
}
.bw-rot-handle:active { cursor: grabbing; }
.bw-rot-stem {
  position: absolute; top: -14px; left: 50%;
  width: 1.5px; height: 14px;
  background: var(--bw-select);
  transform: translateX(-50%);
  pointer-events: none;
}
.bw-dim-label {
  position: absolute; bottom: -22px; left: 50%;
  transform: translateX(-50%);
  background: var(--bw-select);
  color: #fff;
  font: 600 11px var(--bw-font-mono);
  padding: 2px 6px;
  border-radius: var(--bw-r-xs);
  white-space: nowrap;
  pointer-events: none;
}
#import-modal[hidden] { display: none; }
#import-modal {
  position: fixed; inset: 0; z-index: 100;
  font-family: var(--bw-font-sans);
}
#import-modal .bw-modal-backdrop {
  position: absolute; inset: 0;
  background: rgba(20, 20, 20, 0.32);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}
#import-modal .bw-modal-card {
  position: relative;
  width: 440px; max-width: calc(100vw - 32px);
  margin: 12vh auto 0;
  padding: 24px;
  background: var(--bw-bg-1);
  border: 1px solid var(--bw-line);
  border-radius: 14px;
  box-shadow: var(--bw-sh-xl);
  color: var(--bw-fg);
}
#import-modal h3 {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.2px;
}
#import-modal .bw-modal-hint {
  margin: 0 0 14px;
  color: var(--bw-fg-muted);
  font-size: 12.5px;
  line-height: 1.45;
}
#import-modal input[type="url"],
#import-modal input[type="text"],
#import-modal input[type="number"] {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--bw-line);
  border-radius: 7px;
  font: inherit;
  font-size: 13px;
  background: var(--bw-bg-0, #fff);
  color: var(--bw-fg);
  box-sizing: border-box;
  outline: none;
  transition: border-color var(--bw-dur-fast) var(--bw-ease);
}
#import-modal input:focus { border-color: var(--bw-accent); }
#import-modal .bw-modal-row {
  display: flex; gap: 10px; margin-top: 10px;
}
#import-modal .bw-modal-row label {
  flex: 1;
  font-size: 11px;
  color: var(--bw-fg-muted);
  display: flex; flex-direction: column; gap: 5px;
  text-transform: uppercase;
  letter-spacing: 0.4px;
}
#import-modal .bw-modal-row label input { font-size: 13px; text-transform: none; letter-spacing: 0; }
#import-modal .bw-modal-error {
  margin-top: 12px;
  color: #c84b34;
  font-size: 12px;
  min-height: 16px;
  font-family: var(--bw-font-mono);
  word-break: break-word;
}
#import-modal .bw-modal-actions {
  display: flex; gap: 8px; justify-content: flex-end;
  margin-top: 18px;
}
#import-modal .bw-modal-actions button {
  padding: 8px 16px;
  border: 1px solid var(--bw-line);
  background: var(--bw-bg-2);
  border-radius: 7px;
  cursor: pointer;
  font: inherit;
  font-size: 12.5px;
  color: var(--bw-fg);
  transition: background var(--bw-dur-fast) var(--bw-ease);
}
#import-modal .bw-modal-actions button:hover:not(:disabled) { background: var(--bw-bg-3); }
#import-modal .bw-modal-actions button.primary {
  background: var(--bw-accent, #2b6ef6);
  color: #fff;
  border-color: var(--bw-accent, #2b6ef6);
}
#import-modal .bw-modal-actions button.primary:hover:not(:disabled) {
  background: var(--bw-accent-hover, #1f59d9);
}
#import-modal .bw-modal-actions button:disabled { opacity: 0.55; cursor: not-allowed; }
#import-modal .bw-modal-loading {
  display: none;
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--bw-bg-2);
  border-radius: 7px;
  font-size: 12px;
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-mono);
}
#import-modal.loading .bw-modal-loading { display: block; }
`;

const IMPORT_MODAL_HTML = `
<div id="import-modal" hidden>
  <div class="bw-modal-backdrop"></div>
  <div class="bw-modal-card">
    <h3>Import URL</h3>
    <p class="bw-modal-hint">Scrape a live website with Playwright and create a new board. Pixel-perfect, fully editable. Takes 10-30 seconds.</p>
    <input id="import-url" type="url" placeholder="https://example.com" autocomplete="off" />
    <div class="bw-modal-row">
      <label>Name <input id="import-name" type="text" placeholder="auto" autocomplete="off" /></label>
      <label>Width <input id="import-width" type="number" value="1440" min="320" max="3840" /></label>
    </div>
    <div class="bw-modal-error" id="import-error"></div>
    <div class="bw-modal-actions">
      <button id="import-cancel" type="button">Cancel</button>
      <button id="import-submit" class="primary" type="button">Import</button>
    </div>
    <div class="bw-modal-loading">Scraping page, downloading assets... tab must stay open.</div>
  </div>
</div>`;

const IMPORT_MODAL_JS = `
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
    if (!/^https?:\\/\\//i.test(u)) u = 'https://' + u;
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

export function renderOverviewHtml(cfg: BoardwrightConfig): string {
  const boards = cfg.boards;

  if (boards.length === 0) {
    return `<!doctype html><html><head><meta charset="utf-8"><title>Boardwright</title>${UI_FONT_HEAD}<style>${OVERVIEW_CSS}</style></head><body><div id="empty">No boards yet. Run <code>boardwright add &lt;name&gt;</code> or click <button id="empty-import" style="margin-left:6px;padding:6px 12px;border:1px solid var(--bw-line);background:var(--bw-bg-2);border-radius:6px;cursor:pointer;font:inherit;font-size:12px">+ Import URL</button></div>${IMPORT_MODAL_HTML}<script>${IMPORT_MODAL_JS}</script><script>document.getElementById('empty-import').addEventListener('click',function(){window.__bwOpenImport&&window.__bwOpenImport();});</script></body></html>`;
  }

  // All layout + DOM mutation happens client-side so that live reloads
  // (new board added, renamed, removed) reconcile in place without a full
  // page reload — the chat drawer and comment pins keep their state.
  const initialBoards = JSON.stringify(
    boards.map((b) => ({ name: b.name, width: b.width, height: b.height })),
  );

  const script = `
  (function () {
    var viewport = document.getElementById('viewport');
    var world = document.getElementById('world');
    var hud = document.getElementById('hud');

    var GAP = 240;
    var LABEL_HEIGHT = 120;

    var currentBoards = ${initialBoards};
    var total = { w: 0, h: 0 };
    var frameMap = {};  // name → { frame, label, iframe }
    var tx = 0, ty = 0, scale = 1;
    var fitPending = true;   // true until the first successful fit()

    function layoutTotals(boards) {
      var x = 0;
      var maxH = 0;
      for (var i = 0; i < boards.length; i++) {
        x += boards[i].width + GAP;
        if (boards[i].height > maxH) maxH = boards[i].height;
      }
      return { w: x - GAP, h: maxH };
    }

    function escapeText(s) {
      var d = document.createElement('div');
      d.textContent = s;
      return d.innerHTML;
    }

    function buildFrame(b) {
      var label = document.createElement('div');
      label.className = 'board-label';
      label.setAttribute('data-board-name', b.name);
      var nameSpan = document.createElement('span');
      nameSpan.textContent = b.name;
      var dim = document.createElement('span');
      dim.className = 'dim';
      dim.textContent = b.width + '×' + b.height;
      label.appendChild(nameSpan);
      label.appendChild(dim);

      var frame = document.createElement('div');
      frame.className = 'board-frame';
      frame.setAttribute('data-board-name', b.name);

      var iframe = document.createElement('iframe');
      iframe.src = '/?board=' + encodeURIComponent(b.name) + '&_embed=1';
      iframe.width = String(b.width);
      iframe.height = String(b.height);
      iframe.loading = 'eager';
      frame.appendChild(iframe);

      frame.addEventListener('dblclick', function () {
        window.location.href = '/?board=' + encodeURIComponent(b.name);
      });

      return { frame: frame, label: label, iframe: iframe };
    }

    function positionEntry(entry, b, x) {
      entry.frame.style.left = x + 'px';
      entry.frame.style.top = '0px';
      entry.frame.style.width = b.width + 'px';
      entry.frame.style.height = b.height + 'px';
      entry.iframe.width = String(b.width);
      entry.iframe.height = String(b.height);
      entry.label.style.left = x + 'px';
      entry.label.style.top = (0 - LABEL_HEIGHT) + 'px';
      entry.label.style.width = b.width + 'px';
    }

    function render(boards) {
      var nextNames = {};
      var x = 0;
      for (var i = 0; i < boards.length; i++) {
        var b = boards[i];
        nextNames[b.name] = true;
        var entry = frameMap[b.name];
        if (!entry) {
          entry = buildFrame(b);
          world.appendChild(entry.label);
          world.appendChild(entry.frame);
          frameMap[b.name] = entry;
        } else if (entry.iframe.width !== String(b.width) || entry.iframe.height !== String(b.height)) {
          // Dimensions changed for an existing board — reload iframe to apply.
          try { entry.iframe.src = entry.iframe.src; } catch (_) {}
        }
        positionEntry(entry, b, x);
        x += b.width + GAP;
      }
      // Remove frames for boards that no longer exist.
      for (var name in frameMap) {
        if (!nextNames[name]) {
          try { frameMap[name].frame.remove(); } catch (_) {}
          try { frameMap[name].label.remove(); } catch (_) {}
          delete frameMap[name];
        }
      }
      total = layoutTotals(boards);
      world.style.width = total.w + 'px';
      world.style.height = total.h + 'px';
      currentBoards = boards;
      apply();
    }

    function apply() {
      world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      if (hud) hud.textContent = Math.round(scale * 100) + '% · ' + currentBoards.length + ' board' +
        (currentBoards.length === 1 ? '' : 's') + ' · ' + total.w + '×' + total.h;
      // Drafting-grid: dots are pinned to world coordinates, so they pan with
      // content and grow with zoom. Below 0.15× they'd tile into noise, so
      // fade out entirely.
      var minor = 24 * scale;
      var major = 120 * scale;
      viewport.style.backgroundSize =
        major + 'px ' + major + 'px, ' + minor + 'px ' + minor + 'px';
      viewport.style.backgroundPosition =
        tx + 'px ' + ty + 'px, ' + tx + 'px ' + ty + 'px';
      viewport.classList.toggle('no-grid', scale < 0.15);
    }
    function fit() {
      if (total.w === 0 || total.h === 0) return;
      var vw = window.innerWidth;
      var vh = window.innerHeight;
      var pad = 120;
      var s = Math.min((vw - pad * 2) / total.w, (vh - pad * 2) / total.h);
      scale = Math.min(s, 1);
      tx = (vw - total.w * scale) / 2;
      ty = (vh - total.h * scale) / 2;
      fitPending = false;
      apply();
    }
    function reset() { fitPending = true; fit(); }

    render(currentBoards);
    fit();
    window.addEventListener('resize', fit);

    // Wheel zoom (trackpad pinch = ctrl/meta key). Scroll otherwise = pan.
    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        var rect = viewport.getBoundingClientRect();
        var cx = e.clientX - rect.left;
        var cy = e.clientY - rect.top;
        var prev = scale;
        var factor = Math.exp(-e.deltaY * 0.01);
        scale = Math.max(0.05, Math.min(4, scale * factor));
        tx = cx - ((cx - tx) * (scale / prev));
        ty = cy - ((cy - ty) * (scale / prev));
      } else {
        tx -= e.deltaX;
        ty -= e.deltaY;
      }
      apply();
    }, { passive: false });

    // Click-drag pan. Iframes default to pointer-events:none so the drag
    // lands on .board-frame (or world). We defer pan-start until the pointer
    // moves past a small threshold — short clicks on .board-frame still fire
    // their dblclick handler (open single-board view).
    var dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    var pendingPan = null;  // { x, y, ptrId, stx, sty } between pointerdown and threshold cross
    viewport.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      // Don't hijack drags on Boardwright UI chrome.
      if (e.target && e.target.closest && e.target.closest(
        '#panel, #panel-tab, #controls, #hud, #bw-gizmo, .bw-handle, .bw-rot-handle, [data-bw-overlay]'
      )) return;
      pendingPan = { x: e.clientX, y: e.clientY, ptrId: e.pointerId, stx: tx, sty: ty };
    });
    viewport.addEventListener('pointermove', function (e) {
      if (pendingPan && e.pointerId === pendingPan.ptrId && !dragging) {
        var ddx = e.clientX - pendingPan.x;
        var ddy = e.clientY - pendingPan.y;
        if (ddx * ddx + ddy * ddy > 9) {
          dragging = true;
          sx = pendingPan.x; sy = pendingPan.y;
          stx = pendingPan.stx; sty = pendingPan.sty;
          viewport.classList.add('dragging');
          try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
        }
      }
      if (!dragging) return;
      tx = stx + (e.clientX - sx);
      ty = sty + (e.clientY - sy);
      apply();
    });
    viewport.addEventListener('pointerup', function (e) {
      pendingPan = null;
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove('dragging');
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
    });
    viewport.addEventListener('pointercancel', function (e) {
      pendingPan = null;
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove('dragging');
      try { viewport.releasePointerCapture(e.pointerId); } catch (_) {}
    });

    document.getElementById('btn-fit').addEventListener('click', fit);
    document.getElementById('btn-reset').addEventListener('click', reset);
    document.getElementById('btn-in').addEventListener('click', function () { scale = Math.min(4, scale * 1.2); apply(); });
    document.getElementById('btn-out').addEventListener('click', function () { scale = Math.max(0.05, scale / 1.2); apply(); });

    // --- Controls panel: reads window.BOARD_CONTROLS from each iframe via
    //     postMessage and renders input widgets here; writes back with
    //     'set-params' which triggers a soft reload inside the iframe.
    var controlsByBoard = {};   // name → { declaration, values }
    var panelBody = document.getElementById('panel-body');
    var panel = document.getElementById('panel');
    var panelTab = document.getElementById('panel-tab');
    function syncPanelState() {
      document.body.classList.toggle('bw-panel-open', panel.classList.contains('open'));
    }
    panelTab.addEventListener('click', function () {
      panel.classList.toggle('open');
      syncPanelState();
    });

    function sendParams(name, values) {
      var entry = frameMap[name];
      if (!entry) return;
      try {
        entry.iframe.contentWindow.postMessage({ __bw: 1, kind: 'set-params', values: values }, '*');
      } catch (_) {}
      var slot = controlsByBoard[name];
      if (slot) slot.values = Object.assign({}, slot.values, values);
    }

    function makeEl(tag, cls, text) {
      var el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text !== undefined && text !== null) el.textContent = String(text);
      return el;
    }

    function buildControlRow(bname, key, spec, current) {
      var type = spec.type || 'text';
      var row = makeEl('div', 'ctl-row');
      var label = makeEl('label');
      label.appendChild(makeEl('span', null, spec.label || key));
      var valSpan = null;
      if (type === 'range' || type === 'number') {
        valSpan = makeEl('span', 'val', current !== undefined ? current : (spec.default ?? ''));
        label.appendChild(valSpan);
      }
      row.appendChild(label);

      var input;
      var def = current !== undefined ? current : spec.default;
      if (type === 'range' || type === 'number') {
        input = document.createElement('input');
        input.type = type === 'range' ? 'range' : 'number';
        if (spec.min !== undefined) input.min = String(spec.min);
        if (spec.max !== undefined) input.max = String(spec.max);
        if (spec.step !== undefined) input.step = String(spec.step);
        input.value = String(def ?? 0);
      } else if (type === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        input.value = String(def ?? '#000000');
      } else if (type === 'boolean' || type === 'bool' || type === 'checkbox') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!def;
      } else if (type === 'select' && Array.isArray(spec.options)) {
        input = document.createElement('select');
        for (var i3 = 0; i3 < spec.options.length; i3++) {
          var opt = spec.options[i3];
          var val = typeof opt === 'object' ? opt.value : opt;
          var lbl = typeof opt === 'object' ? (opt.label || opt.value) : opt;
          var o = document.createElement('option');
          o.value = String(val);
          o.textContent = String(lbl);
          if (String(val) === String(def)) o.selected = true;
          input.appendChild(o);
        }
      } else {
        input = document.createElement('input');
        input.type = 'text';
        input.value = String(def ?? '');
      }
      input.setAttribute('data-ctl', key);
      input.setAttribute('data-board', bname);

      var evName = (type === 'range' || type === 'color') ? 'input' : 'change';
      input.addEventListener(evName, function () {
        var v = input.type === 'checkbox' ? input.checked
              : input.type === 'range' || input.type === 'number' ? Number(input.value)
              : input.value;
        if (valSpan) valSpan.textContent = String(v);
        var patch = {}; patch[key] = v;
        sendParams(bname, patch);
      });
      row.appendChild(input);
      return row;
    }

    // --- Element-select tweaking: click any element in any board, get
    //     auto-inferred sliders for its visible styles. Changes apply to the
    //     live DOM; "Send to chat" packages the diff into a prompt so Claude
    //     can patch the JSX source. Keeps BOARD_CONTROLS as an advanced opt-in.
    var tweakTarget = null;   // { element, info, initial, current }

    function pickButton() {
      var b = document.createElement('button');
      b.textContent = tweakTarget ? 'Pick different element' : 'Pick element to tweak';
      b.style.cssText =
        'width:100%;padding:10px 14px;background:var(--bw-accent);color:#fff;border:0;' +
        'border-radius:var(--bw-r-md);font-weight:600;font-size:13px;cursor:pointer;' +
        'box-shadow:0 1px 0 rgba(255,255,255,0.18) inset, 0 6px 18px rgba(0,47,167,0.22);' +
        'font-family:var(--bw-font-sans);margin-bottom:12px;letter-spacing:0.1px;' +
        'transition:background var(--bw-dur-fast) var(--bw-ease);';
      b.onmouseenter = function () { b.style.background = 'var(--bw-accent-hover)'; };
      b.onmouseleave = function () { b.style.background = 'var(--bw-accent)'; };
      b.addEventListener('click', function () {
        if (!window.__bwTweak) {
          alert('Selection engine not ready — reload the page.');
          return;
        }
        window.__bwTweak.enter(onElementPicked);
      });
      return b;
    }

    function parseLen(v) {
      if (v == null) return null;
      var m = String(v).match(/^(-?\\d+(?:\\.\\d+)?)(px|em|rem|%)?$/);
      return m ? { num: Number(m[1]), unit: m[2] || '' } : null;
    }
    function rgbToHex(rgb) {
      if (!rgb) return '#000000';
      if (rgb.charAt(0) === '#') return rgb;
      var m = rgb.match(/^rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/);
      if (!m) return '#000000';
      function h(n) { var s = Number(n).toString(16); return s.length === 1 ? '0' + s : s; }
      return '#' + h(m[1]) + h(m[2]) + h(m[3]);
    }

    // Canonical prop definitions — type + default range for sliders.
    var TWEAK_PROPS = [
      { name: 'fontSize',      kind: 'len',   min: 8,  max: 200, step: 1 },
      { name: 'fontWeight',    kind: 'num',   min: 100, max: 900, step: 100 },
      { name: 'lineHeight',    kind: 'num',   min: 0.8, max: 3,   step: 0.05 },
      { name: 'letterSpacing', kind: 'len',   min: -5, max: 20,  step: 0.1 },
      { name: 'color',           kind: 'color' },
      { name: 'backgroundColor', kind: 'color' },
      { name: 'opacity',       kind: 'num',   min: 0,  max: 1,   step: 0.02 },
      { name: 'borderRadius',  kind: 'len',   min: 0,  max: 200, step: 1 },
      { name: 'padding',       kind: 'text' },
      { name: 'margin',        kind: 'text' },
      { name: 'width',         kind: 'text' },
      { name: 'height',        kind: 'text' },
    ];

    function parseTransform(t) {
      var tx = 0, ty = 0, rot = 0, sx = 1, sy = 1;
      var rest = [];
      if (!t || t === 'none') return { tx: 0, ty: 0, rot: 0, sx: 1, sy: 1, rest: '' };
      var matches = String(t).matchAll(/([a-zA-Z]+[a-zA-Z0-9]*)\\(([^)]*)\\)/g);
      var arr = Array.from(matches);
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        var fn = m[1].toLowerCase();
        var args = m[2].split(',').map(function (s) { return s.trim(); });
        if (fn === 'translate') {
          tx = parseFloat(args[0]) || 0;
          ty = args.length > 1 ? (parseFloat(args[1]) || 0) : 0;
        } else if (fn === 'translatex') {
          tx = parseFloat(args[0]) || 0;
        } else if (fn === 'translatey') {
          ty = parseFloat(args[0]) || 0;
        } else if (fn === 'translate3d') {
          tx = parseFloat(args[0]) || 0;
          ty = parseFloat(args[1]) || 0;
        } else if (fn === 'rotate' || fn === 'rotatez') {
          var raw = args[0] || '';
          var num = parseFloat(raw) || 0;
          if (raw.indexOf('rad') !== -1) num = num * 180 / Math.PI;
          rot = num;
        } else if (fn === 'scale') {
          sx = parseFloat(args[0]);
          if (isNaN(sx)) sx = 1;
          sy = args.length > 1 ? parseFloat(args[1]) : sx;
          if (isNaN(sy)) sy = sx;
        } else if (fn === 'scalex') {
          sx = parseFloat(args[0]) || 1;
        } else if (fn === 'scaley') {
          sy = parseFloat(args[0]) || 1;
        } else if (fn === 'matrix' && args.length === 6) {
          var a = parseFloat(args[0]) || 1;
          var b = parseFloat(args[1]) || 0;
          var d = parseFloat(args[3]) || 1;
          tx = parseFloat(args[4]) || 0;
          ty = parseFloat(args[5]) || 0;
          rot = Math.atan2(b, a) * 180 / Math.PI;
          sx = Math.sqrt(a * a + b * b) || 1;
          sy = d;
        } else {
          rest.push(m[0]);
        }
      }
      return { tx: tx, ty: ty, rot: rot, sx: sx, sy: sy, rest: rest.join(' ') };
    }

    function composeTransform(tx, ty, rot, sx, sy, rest) {
      var parts = [];
      if (tx !== 0 || ty !== 0) parts.push('translate(' + tx + 'px, ' + ty + 'px)');
      if (rot !== 0) parts.push('rotate(' + rot + 'deg)');
      if (sx !== 1 || sy !== 1) {
        if (Math.abs(sx - sy) < 0.001) parts.push('scale(' + sx + ')');
        else parts.push('scale(' + sx + ', ' + sy + ')');
      }
      if (rest) parts.push(rest);
      return parts.join(' ');
    }

    function onElementPicked(picked) {
      var el = picked.element;
      var cs = el.ownerDocument.defaultView.getComputedStyle(el);
      var initial = {};
      for (var i = 0; i < TWEAK_PROPS.length; i++) {
        initial[TWEAK_PROPS[i].name] = cs[TWEAK_PROPS[i].name];
      }
      initial.transform = cs.transform;
      var parsed = parseTransform(cs.transform);
      var elRect = el.getBoundingClientRect();
      // Width/height at the moment of pick. Prefer inline style numeric if
      // present, otherwise fall back to computed rect.
      var initW = parseFloat(el.style.width) || elRect.width;
      var initH = parseFloat(el.style.height) || elRect.height;
      initial.width = initW + 'px';
      initial.height = initH + 'px';

      // Drop chat-ui's iframe-local pinned overlay — we're drawing a proper
      // screen-space gizmo in the overview doc instead.
      if (window.__bwTweak) window.__bwTweak.clearPin();

      tweakTarget = {
        element: el,
        info: picked.info,
        initial: initial,
        current: Object.assign({}, initial),
        dx: 0,
        dy: 0,
        drot: 0,
        dsx: 0,
        dsy: 0,
        baseTx: parsed.tx,
        baseTy: parsed.ty,
        baseRot: parsed.rot,
        baseSx: parsed.sx,
        baseSy: parsed.sy,
        baseRest: parsed.rest,
        baseW: initW,
        baseH: initH,
        xInput: null,
        yInput: null,
        xValSpan: null,
        yValSpan: null,
        rotInput: null,
        rotValSpan: null,
        widthInput: null,
        heightInput: null,
      };
      attachDragHandlers(el);
      mountGizmo();
      renderPanel();
      if (!panel.classList.contains('open')) { panel.classList.add('open'); syncPanelState(); }
      if (typeof window.__bwResetHistory === 'function') window.__bwResetHistory();
    }

    function applyTransformState() {
      var t = tweakTarget;
      if (!t) return;
      var tx = t.baseTx + t.dx;
      var ty = t.baseTy + t.dy;
      var rot = t.baseRot + t.drot;
      var sx = t.baseSx + t.dsx;
      var sy = t.baseSy + t.dsy;
      var composed = composeTransform(tx, ty, rot, sx, sy, t.baseRest);
      t.element.style.transform = composed;
      t.current.transform = composed || 'none';
    }

    function attachDragHandlers(el) {
      var dragging = false;
      var startX = 0, startY = 0, startDx = 0, startDy = 0;
      var prevCursor = el.style.cursor;
      el.style.cursor = 'move';

      function onDown(e) {
        if (!tweakTarget || tweakTarget.element !== el) return;
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        startDx = tweakTarget.dx;
        startDy = tweakTarget.dy;
        e.preventDefault();
        e.stopPropagation();
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      }
      function onMove(e) {
        if (!dragging || !tweakTarget) return;
        // Iframe-local coordinates — already board-native.
        var rawDx = e.clientX - startX;
        var rawDy = e.clientY - startY;
        // Shift held → axis-lock to the dominant direction.
        if (e.shiftKey) {
          if (Math.abs(rawDx) >= Math.abs(rawDy)) rawDy = 0;
          else rawDx = 0;
        }
        tweakTarget.dx = startDx + rawDx;
        tweakTarget.dy = startDy + rawDy;
        applyTransformState();
        syncTranslateInputs();
      }
      function onUp(e) {
        if (!dragging) return;
        dragging = false;
        try { el.releasePointerCapture(e.pointerId); } catch (_) {}
        if (typeof window.__bwCommitHistory === 'function') window.__bwCommitHistory();
      }

      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);

      el.__bwDragCleanup = function () {
        try {
          el.removeEventListener('pointerdown', onDown);
          el.removeEventListener('pointermove', onMove);
          el.removeEventListener('pointerup', onUp);
          el.removeEventListener('pointercancel', onUp);
          el.style.cursor = prevCursor;
        } catch (_) {}
      };
    }

    function syncTranslateInputs() {
      var t = tweakTarget;
      if (!t) return;
      var nx = Math.round(t.dx);
      var ny = Math.round(t.dy);
      if (t.xInput) t.xInput.value = String(nx);
      if (t.yInput) t.yInput.value = String(ny);
      if (t.xValSpan) t.xValSpan.textContent = String(nx);
      if (t.yValSpan) t.yValSpan.textContent = String(ny);
    }

    function syncRotInput() {
      var t = tweakTarget;
      if (!t) return;
      var r = Math.round(t.baseRot + t.drot);
      if (t.rotInput) t.rotInput.value = String(r);
      if (t.rotValSpan) t.rotValSpan.textContent = r + '°';
    }

    function syncSizeInputs() {
      var t = tweakTarget;
      if (!t) return;
      var sx = t.baseSx + t.dsx;
      var sy = t.baseSy + t.dsy;
      var w = Math.max(1, Math.round(t.baseW * sx));
      var h = Math.max(1, Math.round(t.baseH * sy));
      if (t.widthInput) t.widthInput.value = w + 'px';
      if (t.heightInput) t.heightInput.value = h + 'px';
    }

    // ---- Figma-style gizmo: screen-space bounding box with 8 resize handles,
    //      rotation handle, and dimension label. Lives in overview doc so it
    //      does NOT scale with the world transform.
    var gizmoEl = null;
    var gizmoLabel = null;
    var gizmoRafId = 0;

    function findIframeForElement(el) {
      for (var nm in frameMap) {
        try {
          if (frameMap[nm].iframe.contentDocument &&
              frameMap[nm].iframe.contentDocument.contains(el)) {
            return frameMap[nm].iframe;
          }
        } catch (_) {}
      }
      return null;
    }

    function positionGizmo() {
      if (!gizmoEl || !tweakTarget) return;
      var el = tweakTarget.element;
      var iframe = findIframeForElement(el);
      if (!iframe || !document.contains(iframe)) { hideGizmo(); return; }
      var ifRect = iframe.getBoundingClientRect();
      var elInRect = el.getBoundingClientRect();
      // iframe dimensions at 1:1 = board size; world transform scales rect.
      var iw = iframe.width ? parseFloat(iframe.width) : iframe.offsetWidth;
      var ih = iframe.height ? parseFloat(iframe.height) : iframe.offsetHeight;
      var sx = iw > 0 ? ifRect.width / iw : 1;
      var sy = ih > 0 ? ifRect.height / ih : 1;
      var left = ifRect.left + elInRect.left * sx;
      var top = ifRect.top + elInRect.top * sy;
      var width = elInRect.width * sx;
      var height = elInRect.height * sy;
      gizmoEl.style.left = left + 'px';
      gizmoEl.style.top = top + 'px';
      gizmoEl.style.width = width + 'px';
      gizmoEl.style.height = height + 'px';
      gizmoEl.style.display = 'block';
      if (gizmoLabel) {
        var sx = tweakTarget.baseSx + tweakTarget.dsx;
        var sy = tweakTarget.baseSy + tweakTarget.dsy;
        var w = Math.max(1, Math.round(tweakTarget.baseW * sx));
        var h = Math.max(1, Math.round(tweakTarget.baseH * sy));
        gizmoLabel.textContent = w + ' × ' + h;
      }
    }

    function hideGizmo() {
      if (gizmoEl) gizmoEl.style.display = 'none';
    }

    function mountGizmo() {
      if (!gizmoEl) {
        gizmoEl = document.createElement('div');
        gizmoEl.id = 'bw-gizmo';

        // 8 resize handles
        var codes = ['tl','tc','tr','ml','mr','bl','bc','br'];
        for (var i = 0; i < codes.length; i++) {
          var h = document.createElement('div');
          h.className = 'bw-handle';
          h.setAttribute('data-h', codes[i]);
          bindResizeHandle(h, codes[i]);
          gizmoEl.appendChild(h);
        }
        // rotation handle + stem
        var stem = document.createElement('div');
        stem.className = 'bw-rot-stem';
        gizmoEl.appendChild(stem);
        var rot = document.createElement('div');
        rot.className = 'bw-rot-handle';
        bindRotationHandle(rot);
        gizmoEl.appendChild(rot);
        // dim label
        gizmoLabel = document.createElement('div');
        gizmoLabel.className = 'bw-dim-label';
        gizmoEl.appendChild(gizmoLabel);

        viewport.appendChild(gizmoEl);
      }
      gizmoEl.style.display = 'block';
      positionGizmo();
      if (!gizmoRafId) {
        var tick = function () {
          gizmoRafId = 0;
          if (!tweakTarget) return;
          positionGizmo();
          gizmoRafId = requestAnimationFrame(tick);
        };
        gizmoRafId = requestAnimationFrame(tick);
      }
    }

    function destroyGizmo() {
      if (gizmoRafId) { cancelAnimationFrame(gizmoRafId); gizmoRafId = 0; }
      if (gizmoEl && gizmoEl.parentNode) gizmoEl.parentNode.removeChild(gizmoEl);
      gizmoEl = null;
      gizmoLabel = null;
    }

    function bindResizeHandle(handleEl, code) {
      var dragging = false;
      var startX = 0, startY = 0;
      var sdsx = 0, sdsy = 0;   // scale deltas at drag start
      var sdx = 0, sdy = 0;     // translate at drag start
      var ratio = 1;

      // Which direction does dW/dH contribute to sx/sy?
      //   r* = right edge → dW positive grows width
      //   l* = left edge  → dW positive shrinks width
      //   *b = bottom edge → dH positive grows height
      //   *t = top edge   → dH positive shrinks height
      var sgnX = 0, sgnY = 0;
      if (code === 'br' || code === 'tr' || code === 'mr') sgnX = 1;
      else if (code === 'bl' || code === 'tl' || code === 'ml') sgnX = -1;
      if (code === 'br' || code === 'bl' || code === 'bc') sgnY = 1;
      else if (code === 'tr' || code === 'tl' || code === 'tc') sgnY = -1;

      // Anchor position (0-1 relative to element, OPPOSITE of handle).
      var anchorX = 0.5, anchorY = 0.5;
      if (code === 'bl' || code === 'tl' || code === 'ml') anchorX = 0;  // Wait — handle on left, anchor on right.
      // Actually: handle-left → we want right side to stay fixed → anchor = 1 (right)
      if (code.charAt(1) === 'l') anchorX = 1;        // 'tl','bl','ml' end with 'l' at index 1
      else if (code.charAt(1) === 'r') anchorX = 0;   // 'tr','br','mr'
      else anchorX = 0.5;
      if (code.charAt(0) === 't') anchorY = 1;
      else if (code.charAt(0) === 'b') anchorY = 0;
      else anchorY = 0.5;

      handleEl.addEventListener('pointerdown', function (e) {
        if (!tweakTarget) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        startX = e.clientX; startY = e.clientY;
        sdsx = tweakTarget.dsx; sdsy = tweakTarget.dsy;
        sdx = tweakTarget.dx; sdy = tweakTarget.dy;
        var curSx = tweakTarget.baseSx + sdsx;
        var curSy = tweakTarget.baseSy + sdsy;
        ratio = curSy > 0 ? curSx / curSy : 1;
        try { handleEl.setPointerCapture(e.pointerId); } catch (_) {}
      });

      handleEl.addEventListener('pointermove', function (e) {
        if (!dragging || !tweakTarget) return;
        var ws = (typeof scale === 'number' && scale > 0) ? scale : 1;
        var dW = (e.clientX - startX) / ws;
        var dH = (e.clientY - startY) / ws;
        var baseW = tweakTarget.baseW;
        var baseH = tweakTarget.baseH;
        if (baseW <= 0 || baseH <= 0) return;

        // Candidate new absolute scales (baseScale + delta).
        var newSx = (tweakTarget.baseSx + sdsx) + sgnX * (dW / baseW);
        var newSy = (tweakTarget.baseSy + sdsy) + sgnY * (dH / baseH);

        // Shift + corner → aspect-lock via dominant axis.
        var isCorner = sgnX !== 0 && sgnY !== 0;
        if (isCorner && e.shiftKey) {
          var magX = Math.abs(newSx - (tweakTarget.baseSx + sdsx));
          var magY = Math.abs(newSy - (tweakTarget.baseSy + sdsy));
          if (magX >= magY) newSy = newSx / ratio;
          else newSx = newSy * ratio;
        }

        if (newSx < 0.02) newSx = 0.02;
        if (newSy < 0.02) newSy = 0.02;

        var newDsx = newSx - tweakTarget.baseSx;
        var newDsy = newSy - tweakTarget.baseSy;

        // Anchor-preserving translate compensation. Transform-origin defaults
        // to center (50% 50%). A point at offset oa from center moves to oa*s
        // after scaling; to keep the anchor stationary, translate by oa*(1-s)
        // relative to where it was at drag-start.
        var anchorOffsetX = (anchorX - 0.5) * baseW;
        var anchorOffsetY = (anchorY - 0.5) * baseH;
        var curSxAtStart = tweakTarget.baseSx + sdsx;
        var curSyAtStart = tweakTarget.baseSy + sdsy;
        tweakTarget.dsx = newDsx;
        tweakTarget.dsy = newDsy;
        tweakTarget.dx = sdx - anchorOffsetX * (newSx - curSxAtStart);
        tweakTarget.dy = sdy - anchorOffsetY * (newSy - curSyAtStart);

        applyTransformState();
        syncTranslateInputs();
        syncSizeInputs();
      });

      var onUp = function (e) {
        if (!dragging) return;
        dragging = false;
        try { handleEl.releasePointerCapture(e.pointerId); } catch (_) {}
        if (typeof window.__bwCommitHistory === 'function') window.__bwCommitHistory();
      };
      handleEl.addEventListener('pointerup', onUp);
      handleEl.addEventListener('pointercancel', onUp);
    }

    function bindRotationHandle(rotEl) {
      var dragging = false;
      var startAngle = 0, startRot = 0;

      function centerOfGizmo() {
        var r = gizmoEl.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }

      rotEl.addEventListener('pointerdown', function (e) {
        if (!tweakTarget) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        var c = centerOfGizmo();
        startAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x) * 180 / Math.PI;
        startRot = tweakTarget.drot;
        try { rotEl.setPointerCapture(e.pointerId); } catch (_) {}
      });

      rotEl.addEventListener('pointermove', function (e) {
        if (!dragging || !tweakTarget) return;
        var c = centerOfGizmo();
        var curAngle = Math.atan2(e.clientY - c.y, e.clientX - c.x) * 180 / Math.PI;
        var delta = curAngle - startAngle;
        var newDrot = startRot + delta;
        if (e.shiftKey) {
          var total = tweakTarget.baseRot + newDrot;
          total = Math.round(total / 15) * 15;
          newDrot = total - tweakTarget.baseRot;
        }
        tweakTarget.drot = newDrot;
        applyTransformState();
        syncRotInput();
      });

      var onUp = function (e) {
        if (!dragging) return;
        dragging = false;
        try { rotEl.releasePointerCapture(e.pointerId); } catch (_) {}
        if (typeof window.__bwCommitHistory === 'function') window.__bwCommitHistory();
      };
      rotEl.addEventListener('pointerup', onUp);
      rotEl.addEventListener('pointercancel', onUp);
    }

    // --- History (per-pick session). Stores snapshots of tweak state +
    //     the element's inline style string. Cmd+Z/Cmd+Shift+Z flows
    //     through this.
    var history = [];
    var historyIdx = -1;

    function snap() {
      if (!tweakTarget) return null;
      var t = tweakTarget;
      return {
        dx: t.dx, dy: t.dy, drot: t.drot, dsx: t.dsx, dsy: t.dsy,
        baseW: t.baseW, baseH: t.baseH,
        style: t.element.getAttribute('style') || '',
        current: Object.assign({}, t.current),
      };
    }
    function restoreSnap(s) {
      if (!tweakTarget || !s) return;
      var t = tweakTarget;
      t.dx = s.dx; t.dy = s.dy; t.drot = s.drot; t.dsx = s.dsx; t.dsy = s.dsy;
      t.baseW = s.baseW; t.baseH = s.baseH;
      if (s.style) t.element.setAttribute('style', s.style);
      else t.element.removeAttribute('style');
      t.current = Object.assign({}, s.current);
      try { syncTranslateInputs(); syncRotInput(); syncSizeInputs(); } catch (_) {}
    }
    function commitHistory() {
      var s = snap();
      if (!s) return;
      if (historyIdx < history.length - 1) history.length = historyIdx + 1;
      history.push(s);
      historyIdx = history.length - 1;
      if (history.length > 100) { history.shift(); historyIdx--; }
    }
    function doUndo() {
      if (historyIdx <= 0) return;
      historyIdx--;
      restoreSnap(history[historyIdx]);
    }
    function doRedo() {
      if (historyIdx >= history.length - 1) return;
      historyIdx++;
      restoreSnap(history[historyIdx]);
    }
    function resetHistory() {
      history = [];
      historyIdx = -1;
      commitHistory();
    }
    window.__bwCommitHistory = commitHistory;
    window.__bwResetHistory = resetHistory;

    // Commit history after any pointer-driven input in the panel (sliders,
    // color pickers, text fields with change events). Debounced so slider
    // drags count as one operation instead of dozens of intermediate frames.
    var panelCommitTimer = 0;
    function schedulePanelCommit() {
      if (!tweakTarget) return;
      if (panelCommitTimer) clearTimeout(panelCommitTimer);
      panelCommitTimer = setTimeout(function () {
        panelCommitTimer = 0;
        commitHistory();
      }, 220);
    }
    panelBody.addEventListener('pointerup', schedulePanelCommit);
    panelBody.addEventListener('change', schedulePanelCommit);

    // Space-drag pan override: while Space is held, iframes stop receiving
    // pointer events so clicks pass through to the viewport's own pan handler.
    var spaceHeld = false;
    function setPanOverride(on) {
      for (var nm in frameMap) {
        try { frameMap[nm].iframe.style.pointerEvents = on ? 'none' : ''; } catch (_) {}
      }
      viewport.style.cursor = on ? 'grab' : '';
    }

    // After save, we try to re-pick the same element so selection survives
    // the soft-reload (Figma-like persistence).
    var pendingRepickText = null;
    var pendingRepickBoard = null;

    function tryRepickByText(board, text) {
      if (!text || !board) return false;
      var entry = frameMap[board];
      if (!entry) return false;
      var doc;
      try { doc = entry.iframe.contentDocument; } catch (_) { return false; }
      if (!doc || !doc.body) return false;
      var needle = text.trim().replace(/\s+/g, ' ');
      // Depth-first scan for an element whose own direct text matches.
      function directText(node) {
        var s = '';
        for (var i = 0; i < node.childNodes.length; i++) {
          var n = node.childNodes[i];
          if (n.nodeType === 3) s += n.textContent;
        }
        return s.replace(/\s+/g, ' ').trim();
      }
      var stack = [doc.body];
      while (stack.length) {
        var node = stack.shift();
        if (node.nodeType === 1 && directText(node) === needle) {
          // Simulate the select-mode pick result shape expected by
          // onElementPicked. Reuse chat-ui's extractElementInfo is not
          // exported — rebuild the minimal info shape locally.
          var meta = doc.querySelector('meta[name="boardwright:board"]');
          var bW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
          var bH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
          onElementPicked({
            element: node,
            info: {
              board: board,
              boardSize: { w: bW, h: bH },
              tag: node.tagName.toLowerCase(),
              id: node.id || null,
              classes: [],
              text: needle,
              rect: { x: 0, y: 0, w: 0, h: 0 },
              styles: {},
              html: '',
            },
          });
          return true;
        }
        for (var j = 0; j < node.childNodes.length; j++) stack.push(node.childNodes[j]);
      }
      return false;
    }

    // Transient status toast at the top-center (mirrors panel Save status).
    var toastEl = null, toastTimer = 0;
    function showToast(msg, tone) {
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.style.cssText =
          'position:fixed;top:60px;left:50%;transform:translateX(-50%);z-index:30;' +
          'padding:8px 14px;border-radius:var(--bw-r-full);font-size:12px;font-weight:600;' +
          'letter-spacing:0.3px;box-shadow:var(--bw-sh-lg);font-family:var(--bw-font-sans);' +
          'pointer-events:none;opacity:0;transition:opacity 180ms ease;';
        document.body.appendChild(toastEl);
      }
      toastEl.style.background = tone === 'err' ? 'var(--bw-danger)' : tone === 'ok' ? 'var(--bw-success)' : 'var(--bw-bg-0)';
      toastEl.style.color = tone === 'ok' || tone === 'err' ? '#fff' : 'var(--bw-fg)';
      toastEl.style.border = tone === 'ok' || tone === 'err' ? '0' : '1px solid var(--bw-line)';
      toastEl.textContent = msg;
      toastEl.style.opacity = '1';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        if (toastEl) toastEl.style.opacity = '0';
      }, 1400);
    }

    // In-memory clipboard for copy/paste (Cmd+C / Cmd+V). Stores raw JSX
    // snippet fetched from the server so paste can round-trip into any board.
    var clipboardSnippet = '';

    async function runSourceOp(op, extra) {
      if (!tweakTarget) { showToast('No element picked', 'err'); return null; }
      var t = tweakTarget;
      var hintText = getSaveHintText(t.element, t.info.text);
      try {
        var resp = await fetch('/__boardwright/source-op', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            board: t.info.board,
            op: op,
            hint: { text: hintText },
          }, extra || {})),
        });
        var body = await resp.json();
        return body;
      } catch (e) {
        showToast('Network error: ' + (e && e.message || e), 'err');
        return null;
      }
    }

    function zoomAt(vx, vy, factor) {
      var prev = scale;
      scale = Math.max(0.05, Math.min(4, scale * factor));
      tx = vx - ((vx - tx) * (scale / prev));
      ty = vy - ((vy - ty) * (scale / prev));
      apply();
    }

    document.addEventListener('keydown', function (e) {
      var a = document.activeElement;
      var inField = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
      var mod = e.metaKey || e.ctrlKey;

      // --- Cmd+Z / Cmd+Shift+Z — undo/redo (only when a tweak is active)
      if (!inField && mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (tweakTarget) { e.shiftKey ? doRedo() : doUndo(); }
        return;
      }
      // --- Cmd+S — save the current tweak
      if (!inField && mod && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        if (tweakTarget && typeof window.__bwTriggerSave === 'function') {
          window.__bwTriggerSave();
        }
        return;
      }
      // --- Cmd+0 / Shift+1 — fit all boards
      if (!inField && ((mod && e.key === '0') || (e.shiftKey && e.key === '1'))) {
        e.preventDefault();
        fit();
        return;
      }
      // --- Cmd+= / Cmd+- — zoom in / out at viewport center
      if (!inField && mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1.2);
        return;
      }
      if (!inField && mod && e.key === '-') {
        e.preventDefault();
        zoomAt(window.innerWidth / 2, window.innerHeight / 2, 1 / 1.2);
        return;
      }
      // --- Space — hold for pan mode
      if (!inField && e.code === 'Space' && !spaceHeld && !e.repeat) {
        spaceHeld = true;
        setPanOverride(true);
        e.preventDefault();
        return;
      }

      // --- Delete / Backspace — remove picked element from JSX
      if (!inField && tweakTarget && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        runSourceOp('remove').then(function (body) {
          if (body && body.ok) showToast('Deleted · ' + body.file, 'ok');
          else if (body) showToast(body.reason || 'delete failed', 'err');
        });
        return;
      }

      // --- Cmd+D — duplicate picked element as a following sibling
      if (!inField && tweakTarget && mod && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        runSourceOp('duplicate').then(function (body) {
          if (body && body.ok) showToast('Duplicated', 'ok');
          else if (body) showToast(body.reason || 'duplicate failed', 'err');
        });
        return;
      }

      // --- Cmd+C — read element's JSX snippet into the in-memory clipboard
      if (!inField && tweakTarget && mod && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        runSourceOp('read').then(function (body) {
          if (body && body.ok && body.snippet) {
            clipboardSnippet = body.snippet;
            showToast('Copied (' + body.snippet.length + ' chars)', 'ok');
          } else if (body) {
            showToast(body.reason || 'copy failed', 'err');
          }
        });
        return;
      }

      // --- Cmd+V — paste clipboard snippet as a sibling after picked element
      if (!inField && tweakTarget && mod && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        if (!clipboardSnippet) { showToast('Clipboard is empty', 'err'); return; }
        runSourceOp('paste', { snippet: clipboardSnippet }).then(function (body) {
          if (body && body.ok) showToast('Pasted', 'ok');
          else if (body) showToast(body.reason || 'paste failed', 'err');
        });
        return;
      }

      // --- Cmd+G — wrap picked element in <Box>
      if (!inField && tweakTarget && mod && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        runSourceOp('wrap', { wrapperName: 'Box' }).then(function (body) {
          if (body && body.ok) showToast('Grouped in <Box>', 'ok');
          else if (body) showToast(body.reason || 'group failed', 'err');
        });
        return;
      }

      // --- Arrow nudge (tweak required, no mod keys for cmd/ctrl to avoid
      //     conflicting with browser history navigation).
      if (!tweakTarget || inField || mod) return;
      var step = e.shiftKey ? 10 : 1;
      var ddx = 0, ddy = 0;
      if (e.key === 'ArrowLeft') ddx = -step;
      else if (e.key === 'ArrowRight') ddx = step;
      else if (e.key === 'ArrowUp') ddy = -step;
      else if (e.key === 'ArrowDown') ddy = step;
      else return;
      e.preventDefault();
      tweakTarget.dx += ddx;
      tweakTarget.dy += ddy;
      applyTransformState();
      syncTranslateInputs();
      commitHistory();
    });

    document.addEventListener('keyup', function (e) {
      if (e.code === 'Space' && spaceHeld) {
        spaceHeld = false;
        setPanOverride(false);
      }
    });

    function buildXYRow() {
      var wrap = document.createElement('div');
      wrap.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;';

      function makeAxisRow(axis) {
        var row = makeEl('div');
        var lbl = makeEl('label');
        lbl.style.cssText = 'display:flex;justify-content:space-between;font-size:11px;color:var(--bw-fg-muted);';
        lbl.appendChild(makeEl('span', null, axis.toUpperCase()));
        var val = makeEl('span', 'val');
        val.textContent = String(Math.round(axis === 'x' ? tweakTarget.dx : tweakTarget.dy));
        lbl.appendChild(val);
        row.appendChild(lbl);

        var input = document.createElement('input');
        input.type = 'range';
        input.min = '-500';
        input.max = '500';
        input.step = '1';
        input.value = String(Math.round(axis === 'x' ? tweakTarget.dx : tweakTarget.dy));
        input.style.width = '100%';
        input.addEventListener('input', function () {
          var v = Number(input.value);
          if (axis === 'x') tweakTarget.dx = v;
          else tweakTarget.dy = v;
          val.textContent = String(v);
          applyTransformState();
        });
        row.appendChild(input);

        if (axis === 'x') { tweakTarget.xInput = input; tweakTarget.xValSpan = val; }
        else { tweakTarget.yInput = input; tweakTarget.yValSpan = val; }
        return row;
      }

      wrap.appendChild(makeAxisRow('x'));
      wrap.appendChild(makeAxisRow('y'));
      return wrap;
    }

    function buildTweakRow(propDef) {
      var row = makeEl('div', 'ctl-row');
      var label = makeEl('label');
      var nameSpan = makeEl('span', null, propDef.name);
      var valSpan = makeEl('span', 'val');
      label.appendChild(nameSpan);
      label.appendChild(valSpan);
      row.appendChild(label);

      var current = tweakTarget.current[propDef.name];
      var input;
      if (propDef.kind === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        input.value = rgbToHex(current);
        valSpan.textContent = rgbToHex(current);
        input.addEventListener('input', function () {
          tweakTarget.element.style[propDef.name] = input.value;
          tweakTarget.current[propDef.name] = input.value;
          valSpan.textContent = input.value;
        });
      } else if (propDef.kind === 'len') {
        var parsed = parseLen(current);
        input = document.createElement('input');
        input.type = 'range';
        input.min = String(propDef.min);
        input.max = String(propDef.max);
        input.step = String(propDef.step);
        input.value = String(parsed ? parsed.num : propDef.min);
        valSpan.textContent = current || '';
        input.addEventListener('input', function () {
          var v = Number(input.value) + 'px';
          tweakTarget.element.style[propDef.name] = v;
          tweakTarget.current[propDef.name] = v;
          valSpan.textContent = v;
        });
      } else if (propDef.kind === 'num') {
        var numVal = Number(String(current).replace(/[^\d.-]/g, '')) || propDef.min;
        input = document.createElement('input');
        input.type = 'range';
        input.min = String(propDef.min);
        input.max = String(propDef.max);
        input.step = String(propDef.step);
        input.value = String(numVal);
        valSpan.textContent = String(numVal);
        input.addEventListener('input', function () {
          tweakTarget.element.style[propDef.name] = input.value;
          tweakTarget.current[propDef.name] = input.value;
          valSpan.textContent = input.value;
        });
      } else {
        input = document.createElement('input');
        input.type = 'text';
        input.value = String(current || '');
        valSpan.textContent = '';
        input.addEventListener('change', function () {
          tweakTarget.element.style[propDef.name] = input.value;
          tweakTarget.current[propDef.name] = input.value;
          // Typing width/height = "frame-only" resize (doesn't touch scale).
          // Reseed baseW/baseH so the next handle-drag computes scale factors
          // against the updated frame.
          if (propDef.name === 'width' || propDef.name === 'height') {
            var px = parseFloat(input.value);
            if (!isNaN(px)) {
              if (propDef.name === 'width') tweakTarget.baseW = px;
              else tweakTarget.baseH = px;
            }
          }
        });
        if (propDef.name === 'width') tweakTarget.widthInput = input;
        if (propDef.name === 'height') tweakTarget.heightInput = input;
      }
      row.appendChild(input);
      return row;
    }

    // Derive a hint text that's likely to match the JSX source as a single
    // literal. Picked element's OWN direct text nodes (not descendants) —
    // avoids "concat-of-children" strings that never appear in source.
    // Fallback: walk descendants for the first meaningful text-leaf.
    function getSaveHintText(el, fallbackText) {
      function directText(node) {
        var s = '';
        for (var i = 0; i < node.childNodes.length; i++) {
          var n = node.childNodes[i];
          if (n.nodeType === 3) s += n.textContent;
        }
        return s.replace(/\\s+/g, ' ').trim();
      }
      var own = directText(el);
      if (own.length >= 2) return own;
      // No direct text → find first descendant with non-trivial direct text.
      var stack = [];
      for (var j = 0; j < el.childNodes.length; j++) stack.push(el.childNodes[j]);
      while (stack.length) {
        var node = stack.shift();
        if (node.nodeType !== 1) continue;
        var t = directText(node);
        if (t.length >= 2) return t;
        for (var k = 0; k < node.childNodes.length; k++) stack.push(node.childNodes[k]);
      }
      return (fallbackText || '').replace(/\\s+/g, ' ').trim();
    }

    function buildRotRow() {
      var row = makeEl('div', 'ctl-row');
      var label = makeEl('label');
      label.appendChild(makeEl('span', null, 'rotation'));
      var val = makeEl('span', 'val');
      val.textContent = Math.round(tweakTarget.baseRot) + '°';
      label.appendChild(val);
      row.appendChild(label);

      var input = document.createElement('input');
      input.type = 'range';
      input.min = '-180';
      input.max = '180';
      input.step = '1';
      input.value = String(Math.round(tweakTarget.baseRot + tweakTarget.drot));
      input.style.width = '100%';
      input.addEventListener('input', function () {
        var v = Number(input.value);
        tweakTarget.drot = v - tweakTarget.baseRot;
        val.textContent = v + '°';
        applyTransformState();
      });
      row.appendChild(input);
      tweakTarget.rotInput = input;
      tweakTarget.rotValSpan = val;
      return row;
    }

    function buildChatPrompt() {
      var t = tweakTarget;
      if (!t) return '';
      var diff = [];
      for (var k in t.current) {
        if (String(t.current[k]) !== String(t.initial[k])) {
          diff.push('  - ' + k + ': ' + t.initial[k] + ' → ' + t.current[k]);
        }
      }
      if (diff.length === 0) return 'No style changes to apply.';
      var info = t.info;
      var descParts = ['<' + info.tag + '>'];
      if (info.id) descParts.push('#' + info.id);
      if (info.classes && info.classes.length) descParts.push('.' + info.classes.join('.'));
      var textHint = info.text ? ' with text "' + info.text.slice(0, 60) + '"' : '';
      return [
        'Apply these style changes to the ' + descParts.join('') + textHint +
          ' element in board "' + info.board + '":',
        diff.join('\\n'),
        '',
        'Update boards/' + info.board + '.jsx — replace inline style literals or refactor to tokens where sensible.',
      ].join('\\n');
    }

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

        var posHint = makeEl('div');
        posHint.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);margin:-4px 0 8px;letter-spacing:1px;text-transform:uppercase;font-weight:500;';
        posHint.textContent = 'Drag, resize handles, rotate · Shift = lock axis/aspect · arrow = ±1 (shift ±10)';
        header.appendChild(posHint);
        header.appendChild(buildXYRow());
        header.appendChild(buildRotRow());

        for (var i = 0; i < TWEAK_PROPS.length; i++) {
          header.appendChild(buildTweakRow(TWEAK_PROPS[i]));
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
            var resp = await fetch('/__boardwright/patch-style', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                board: t.info.board,
                hint: { text: getSaveHintText(t.element, t.info.text) },
                styles: diff,
              }),
            });
            var body = await resp.json();
            if (body && body.ok) {
              saveStatus.textContent = '✓ saved to ' + body.file;
              saveStatus.style.color = 'var(--bw-success)';
              // Remember the text hint so we can re-pick the same element
              // after the upcoming soft-reload (Figma-like: save keeps the
              // element selected). The reload handler will tear down the
              // current gizmo + state; the re-pick attempt runs once iframes
              // have finished remounting.
              pendingRepickText = getSaveHintText(tweakTarget.element, tweakTarget.info.text);
              pendingRepickBoard = tweakTarget.info.board;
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
        chatBtn.title = 'Send diff to chat instead (use when Save can\\'t locate the element)';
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
          tweakTarget = null;
          renderPanel();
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
    function postToIframes(kind) {
      for (var name in frameMap) {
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
      es.addEventListener('reload', function () {
        // Soft reload destroys the picked element — drop our reference.
        if (tweakTarget) {
          try {
            var ce = tweakTarget.element;
            if (ce && typeof ce.__bwDragCleanup === 'function') ce.__bwDragCleanup();
          } catch (_) {}
          if (window.__bwTweak) window.__bwTweak.clearPin();
          destroyGizmo();
          tweakTarget = null;
          renderPanel();
        }
        postToIframes('reload');
        // If a save just fired, try to re-pick the same element after the
        // iframe remounts so the Figma-style selection survives the reload.
        if (pendingRepickText) {
          var tryAt = [150, 300, 600, 1200];
          var i = 0;
          var text = pendingRepickText, board = pendingRepickBoard;
          pendingRepickText = null;
          pendingRepickBoard = null;
          var attempt = function () {
            if (tryRepickByText(board, text)) return;
            if (++i < tryAt.length) setTimeout(attempt, tryAt[i] - tryAt[i - 1]);
          };
          setTimeout(attempt, tryAt[0]);
        }
      });
      es.addEventListener('boards-updated', async function () {
        try {
          var resp = await fetch('/__boardwright/boards.json', { cache: 'no-store' });
          var payload = await resp.json();
          if (payload && Array.isArray(payload.boards)) render(payload.boards);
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
  })();
  `;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Boardwright · Overview</title>
    ${UI_FONT_HEAD}
    <style>${OVERVIEW_CSS}</style>
  </head>
  <body class="bw-root">
    <div id="viewport">
      <div id="world"></div>
    </div>
    <div id="hud">loading…</div>
    <div id="controls">
      <button id="btn-out" title="Zoom out">−</button>
      <button id="btn-in" title="Zoom in">+</button>
      <button id="btn-fit" title="Fit all">Fit</button>
      <button id="btn-reset" title="Reset">Reset</button>
      <button id="btn-import" title="Scrape a live URL into a new board">+ Import URL</button>
    </div>
    <div id="panel">
      <div id="panel-tab">Controls</div>
      <div id="panel-body"></div>
    </div>
    ${IMPORT_MODAL_HTML}
    <script>${script}</script>
    <script>${IMPORT_MODAL_JS}</script>
    <script>
      (function(){
        var b = document.getElementById('btn-import');
        if (b) b.addEventListener('click', function(){ window.__bwOpenImport && window.__bwOpenImport(); });
      })();
    </script>
    <script src="/__boardwright/chat-ui.js"></script>
    <script src="/__boardwright/design-ui.js"></script>
  </body>
</html>`;
}
