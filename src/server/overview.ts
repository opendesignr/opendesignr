import type { BoardwrightConfig } from "../config.js";
import { UI_FONT_HEAD } from "./ui-tokens.js";
import {
  EXPORT_MODAL_HTML,
  EXPORT_MODAL_JS,
  IMPORT_MODAL_HTML,
  IMPORT_MODAL_JS,
  OVERVIEW_CSS,
} from "./overview-assets.js";
import { buildOverviewMainScript } from "./overview-main-script.js";

export interface OverviewOptions {
  projectName?: string;
  hubUrl?: string;
}

export function renderOverviewHtml(
  cfg: BoardwrightConfig,
  opts: OverviewOptions = {},
): string {
  const boards = cfg.boards;
  const videos = cfg.videos ?? [];

  // All layout + DOM mutation happens client-side so that live reloads
  // (new board added, renamed, removed) reconcile in place without a full
  // page reload — the chat drawer and comment pins keep their state.
  const initialBoards = JSON.stringify(
    boards.map((b) => ({ name: b.name, width: b.width, height: b.height })),
  );
  const initialVideos = JSON.stringify(
    videos.map((v) => ({
      name: v.name,
      width: v.width,
      height: v.height,
      duration: v.duration,
      fps: v.fps ?? 30,
      sceneCount: (v.scenes ?? []).length,
    })),
  );

  const script = buildOverviewMainScript(initialBoards, initialVideos);
  const projectName = escapeHtml(opts.projectName ?? "canvas");
  const homeTab = opts.hubUrl
    ? `<a class="bw-file-tab bw-file-tab--home" href="${escapeHtml(opts.hubUrl)}" title="Boardwright Home">⌂</a>`
    : "";
  const addTab = opts.hubUrl
    ? `<a class="bw-file-tab-add" href="${escapeHtml(opts.hubUrl)}" title="Open another canvas">＋</a>`
    : `<button class="bw-file-tab-add" id="bw-file-tab-add" type="button" title="Add board">＋</button>`;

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
    <div id="bw-file-tabs">
      ${homeTab}
      <div class="bw-file-tab is-active" title="${projectName}">
        <span>${projectName}</span>
      </div>
      ${addTab}
    </div>
    <!-- Figma-style topbar: brand + project name + tool strip + action buttons. -->
    <div id="bw-topbar">
      <div class="bw-tb-left">
        <button class="bw-tb-brand" title="Boardwright">✦</button>
        <span class="bw-tb-sep"></span>
        <span class="bw-tb-project" id="bw-tb-project">${projectName}</span>
        <span class="bw-tb-dim" id="bw-tb-count">loading…</span>
      </div>
      <div class="bw-tb-center">
        <button class="bw-tool is-active" data-tool="move" title="Move / Select (V)" aria-label="Move / Select">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3.5 15.5 9 10.8 10.5 8.8 16.5z"/></svg>
        </button>
        <button class="bw-tool" data-tool="hand" title="Hand / Pan (H, hold Space)" aria-label="Hand / Pan">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6.5 9V5.4a1.2 1.2 0 0 1 2.4 0V9"/><path d="M8.9 9V4.4a1.2 1.2 0 0 1 2.4 0V9"/><path d="M11.3 9V5.2a1.2 1.2 0 0 1 2.4 0v4.5"/><path d="M13.7 10V7.4a1.2 1.2 0 0 1 2.4 0v4.1c0 3.3-2 5.5-5.1 5.5H9.5c-2.2 0-3.4-1-4.3-2.6L3.8 12a1.2 1.2 0 0 1 2.1-1.2l.8 1.1"/></svg>
        </button>
        <button class="bw-tool" data-tool="comment" title="Comment" disabled>◎</button>
      </div>
      <div class="bw-tb-right">
        <button class="bw-tb-btn" id="btn-rulers" title="Toggle rulers &amp; guides">┌</button>
        <button class="bw-tb-btn" id="btn-theme" title="Toggle dark mode">☾</button>
        <span class="bw-tb-sep"></span>
        <button class="bw-tb-btn bw-tb-btn--ghost" id="btn-import" title="Scrape a live URL into a new board">+ Import</button>
        <button class="bw-tb-btn bw-tb-btn--primary" id="btn-export" title="Export this canvas">↑ Export</button>
        <span class="bw-tb-sep"></span>
        <button class="bw-panel-toggle" id="bw-panel-toggle" title="Toggle design panel" aria-label="Toggle panel">◨</button>
      </div>
    </div>

    <nav id="bw-app-rail" aria-label="Workspace sections">
      <button class="bw-app-rail-btn is-active" type="button" data-left-pane="files" title="Files" aria-label="Files">
        <svg class="bw-app-rail-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 5.5h5l1.5 2h6.5v7h-13z"/><path d="M3.5 7.5h13"/></svg>
        <span class="bw-app-rail-label">Files</span>
      </button>
      <button class="bw-app-rail-btn" type="button" data-left-pane="assets" title="Assets" aria-label="Assets">
        <svg class="bw-app-rail-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4h5v5H4z"/><path d="M11 4h5v5h-5z"/><path d="M4 11h5v5H4z"/><path d="M11 11h5v5h-5z"/></svg>
        <span class="bw-app-rail-label">Assets</span>
      </button>
      <button class="bw-app-rail-btn" type="button" data-left-pane="layers" title="Layers" aria-label="Layers">
        <svg class="bw-app-rail-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 6 10 9.5 16.5 6 10 2.5z"/><path d="m3.5 10 6.5 3.5L16.5 10"/><path d="m3.5 14 6.5 3.5L16.5 14"/></svg>
        <span class="bw-app-rail-label">Layers</span>
      </button>
      <button class="bw-app-rail-btn" type="button" data-left-pane="find" title="Find" aria-label="Find">
        <svg class="bw-app-rail-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="4.5"/><path d="m12 12 4 4"/></svg>
        <span class="bw-app-rail-label">Find</span>
      </button>
      <button class="bw-app-rail-btn" type="button" data-left-pane="variables" title="Variables" aria-label="Variables">
        <svg class="bw-app-rail-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 5.5 3 10l3 4.5"/><path d="M14 5.5 17 10l-3 4.5"/><path d="M11.5 4.5 8.5 15.5"/></svg>
        <span class="bw-app-rail-label">Variables</span>
      </button>
      <button class="bw-app-rail-toggle" id="bw-app-rail-toggle" type="button" title="Expand sidebar" aria-label="Expand sidebar" aria-expanded="false">
        <span class="bw-app-rail-toggle-icon">→</span>
        <span class="bw-app-rail-label">Expand</span>
      </button>
    </nav>

    <!-- Figma-style leftrail: two stacked sections (Pages/Boards + Layers).
         The Layers subtree is DOM-moved here from the right panel at boot
         time so the existing renderLayersPane() JS keeps working unchanged —
         we only relocate the node. -->
    <aside id="bw-leftrail">
      <div class="bw-left-pane is-active" id="bw-left-files">
        <div class="bw-lr-head">
          <span class="bw-lr-title">Files</span>
          <button class="bw-lr-collapse" id="bw-lr-collapse" title="Hide panel" aria-label="Hide left rail">←</button>
        </div>
        <div class="bw-lr-section bw-lr-section-boards">
          <div class="bw-lr-section-head">
            <span class="bw-lr-section-title">Boards</span>
            <button class="bw-lr-add" id="bw-lr-add" title="Add board" aria-label="Add board">＋</button>
          </div>
          <div class="bw-lr-list" id="bw-lr-list"></div>
        </div>
        <div class="bw-lr-section bw-lr-section-videos">
          <div class="bw-lr-section-head">
            <span class="bw-lr-section-title">Videos</span>
          </div>
          <div class="bw-lr-list" id="bw-lr-videos-list"></div>
        </div>
      </div>
      <div class="bw-left-pane" id="bw-left-layers">
        <div class="bw-lr-head">
          <span class="bw-lr-title">Layers</span>
        </div>
        <div class="bw-lr-layers-mount" id="bw-lr-layers-mount"></div>
      </div>
      <div class="bw-left-pane" id="bw-left-assets"><div class="bw-left-pane-title">Assets</div><div id="bw-lr-assets-mount"></div></div>
      <div class="bw-left-pane" id="bw-left-variables"><div class="bw-left-pane-title">Variables</div><div id="bw-lr-variables-mount"></div></div>
      <div class="bw-left-pane" id="bw-left-find"><div class="bw-left-pane-title">Find</div><div class="bw-lr-empty">Search and command palette hooks will live here. Use ⌘K for now.</div></div>
    </aside>
    <!-- Peek button — the "→" arrow from the Figma reference, shown when leftrail closed. -->
    <button id="bw-leftrail-peek" title="Show boards panel" aria-label="Show boards panel">→</button>

    <div id="ruler-corner"></div>
    <div id="ruler-top"><canvas id="ruler-top-canvas"></canvas></div>
    <div id="ruler-left"><canvas id="ruler-left-canvas"></canvas></div>
    <div id="viewport">
      <div id="world">
        <div id="guide-layer"></div>
      </div>
    </div>
    <div id="hud">loading…</div>
    <div id="empty-hint">
      <div class="bw-empty-inner">
        <span>No boards yet. Run <code>boardwright add &lt;name&gt;</code> or click</span>
        <button class="bw-empty-import" id="empty-hint-import">+ Import URL</button>
      </div>
    </div>
    <!-- Legacy controls bar retained hidden only because its Export button
         contains a JS unicode escape in the source that is awkward to
         rewrite. All real buttons now live in #bw-topbar / #bw-zoom-pill;
         button IDs here are suffixed -legacy so they do not clash with
         the fresh ones above. Hidden by both the HTML hidden attribute
         and the CSS rule that force-hides #controls. -->
    <div id="controls" hidden aria-hidden="true">
      <button id="btn-out-legacy" title="Zoom out">−</button>
      <button id="btn-in-legacy" title="Zoom in">+</button>
      <button id="btn-fit-legacy" title="Fit all">Fit</button>
      <button id="btn-reset-legacy" title="Reset">Reset</button>
      <button id="btn-rulers-legacy" title="Toggle rulers & guides">┌</button>
      <button id="btn-theme-legacy" title="Toggle dark mode">☾</button>
      <button id="btn-import-legacy" title="Scrape a live URL into a new board">+ Import URL</button>
      <button id="btn-export-legacy" title="Legacy (hidden) — topbar hosts real button">\u2191 Export</button>
    </div>
    <!-- Figma-style floating zoom pill at the bottom-right of the viewport.
         The inner buttons use the canonical btn-out/in/fit/reset IDs so
         existing document.getElementById(...) bindings still fire. The
         legacy controls bar above renamed its buttons to -legacy so the
         IDs below are unique. -->
    <div id="bw-zoom-pill">
      <button id="btn-out" title="Zoom out">−</button>
      <span id="bw-zoom-val">100%</span>
      <button id="btn-in" title="Zoom in">+</button>
      <span class="bw-zp-sep"></span>
      <button id="btn-fit" title="Fit all">⊞</button>
      <button id="btn-reset" title="Reset">⟲</button>
    </div>
    <div id="panel">
      <!-- Figma-style design panel tabs. "Layers" was dropped here because
           it now lives in the leftrail (see DOM-move in the bootstrap script
           further down). The remaining tabs mirror Figma's Design / Assets
           side-rail hierarchy. -->
      <div id="panel-tabs">
        <div class="panel-tab is-active" data-pane="controls">Design</div>
        <div class="panel-tab" data-pane="components">Components</div>
        <div class="panel-tab" data-pane="history">History</div>
      </div>
      <div id="panel-body"></div>
      <div id="panel-pane-layers"></div>
      <div id="panel-pane-components"></div>
      <div id="panel-pane-variables"></div>
      <div id="panel-pane-history"></div>
      <div id="panel-pane-assets">
        <div class="bw-asset-drop" id="bw-asset-drop">
          <div class="primary">Drop files or click to upload</div>
          <div class="sub">Images · PDF · SVG · up to 20 MB each</div>
        </div>
        <div class="bw-asset-status" id="bw-asset-status"></div>
        <div class="bw-asset-grid" id="bw-asset-grid"></div>
        <div class="bw-asset-drop-overlay" id="bw-asset-drop-overlay">Drop to upload</div>
      </div>
    </div>
    <div id="bw-proposals-dock"></div>
    ${IMPORT_MODAL_HTML}
    ${EXPORT_MODAL_HTML}
    <!-- Chrome bootstrap — runs BEFORE the main render script so that
         window.__bwOnBoardsChange is live when render() first fires and
         the leftrail can populate on initial load. Handles leftrail list
         + collapse/expand, panel toggle, topbar board-count pill, and
         the add-board affordance. -->
    <script>
      (function () {
        var body = document.body;
        var leftrailList = document.getElementById('bw-lr-list');
        var leftrailVideosList = document.getElementById('bw-lr-videos-list');
        var lrCollapse = document.getElementById('bw-lr-collapse');
        var lrPeek = document.getElementById('bw-leftrail-peek');
        var lrAdd = document.getElementById('bw-lr-add');
        var fileTabAdd = document.getElementById('bw-file-tab-add');
        var panelToggle = document.getElementById('bw-panel-toggle');
        var tbCount = document.getElementById('bw-tb-count');
        var appRailBtns = document.querySelectorAll('#bw-app-rail [data-left-pane]');
        var appRailToggle = document.getElementById('bw-app-rail-toggle');
        var activeName = null;

        // Leftrail collapse/expand — persisted.
        try {
          if (localStorage.getItem('bw:leftrail') === 'closed') body.classList.add('bw-leftrail-closed');
        } catch (_) {}
        function setLeftrail(closed) {
          body.classList.toggle('bw-leftrail-closed', !!closed);
          try { localStorage.setItem('bw:leftrail', closed ? 'closed' : 'open'); } catch (_) {}
        }
        if (lrCollapse) lrCollapse.addEventListener('click', function () { setLeftrail(true); });
        if (lrPeek) lrPeek.addEventListener('click', function () { setLeftrail(false); });

        // App rail width — compact icons by default, optional labels when expanded.
        try {
          if (localStorage.getItem('bw:apprail') === 'expanded') body.classList.add('bw-app-rail-expanded');
        } catch (_) {}
        function syncAppRailToggle() {
          if (!appRailToggle) return;
          var expanded = body.classList.contains('bw-app-rail-expanded');
          var icon = appRailToggle.querySelector('.bw-app-rail-toggle-icon');
          var label = appRailToggle.querySelector('.bw-app-rail-label');
          appRailToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
          appRailToggle.setAttribute('aria-label', expanded ? 'Collapse sidebar' : 'Expand sidebar');
          appRailToggle.setAttribute('title', expanded ? 'Collapse sidebar' : 'Expand sidebar');
          if (icon) icon.textContent = expanded ? '←' : '→';
          if (label) label.textContent = expanded ? 'Collapse' : 'Expand';
        }
        function setAppRailExpanded(expanded) {
          body.classList.toggle('bw-app-rail-expanded', !!expanded);
          try { localStorage.setItem('bw:apprail', expanded ? 'expanded' : 'compact'); } catch (_) {}
          syncAppRailToggle();
        }
        syncAppRailToggle();
        if (appRailToggle) appRailToggle.addEventListener('click', function () {
          setAppRailExpanded(!body.classList.contains('bw-app-rail-expanded'));
        });

        // Panel collapse/expand — persisted. body.bw-panel-closed slides
        // #panel out of view and shifts topbar/zoom-pill to the right edge.
        try {
          if (localStorage.getItem('bw:panel') === 'closed') body.classList.add('bw-panel-closed');
        } catch (_) {}
        if (panelToggle) panelToggle.addEventListener('click', function () {
          var next = !body.classList.contains('bw-panel-closed');
          body.classList.toggle('bw-panel-closed', next);
          try { localStorage.setItem('bw:panel', next ? 'closed' : 'open'); } catch (_) {}
        });

        function escHtml(s) {
          return String(s).replace(/[&<>"]/g, function (c) {
            return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;';
          });
        }

        function renderLeftrail(boards, videos) {
          videos = videos || [];
          if (tbCount) {
            var bc = boards.length + ' board' + (boards.length === 1 ? '' : 's');
            var vc = videos.length > 0 ? ' · ' + videos.length + ' video' + (videos.length === 1 ? '' : 's') : '';
            tbCount.textContent = bc + vc;
          }
          if (leftrailList) {
            if (!boards || boards.length === 0) {
              leftrailList.innerHTML = '<div class="bw-lr-empty">No boards yet</div>';
            } else {
              var html = '';
              for (var i = 0; i < boards.length; i++) {
                var b = boards[i];
                var name = escHtml(b.name);
                var active = b.name === activeName ? ' is-active' : '';
                html += '<div class="bw-lr-row' + active + '" data-name="' + name + '" data-kind="board">' +
                        '<span class="bw-lr-ico"></span>' +
                        '<span class="bw-lr-name">' + name + '</span>' +
                        '<span class="bw-lr-dim">' + b.width + '×' + b.height + '</span>' +
                        '</div>';
              }
              leftrailList.innerHTML = html;
              var rows = leftrailList.querySelectorAll('.bw-lr-row');
              for (var j = 0; j < rows.length; j++) {
                rows[j].addEventListener('click', onLeftrailRowClick);
              }
            }
          }
          if (leftrailVideosList) {
            if (videos.length === 0) {
              leftrailVideosList.innerHTML = '<div class="bw-lr-empty">No videos yet · boardwright video add &lt;name&gt;</div>';
            } else {
              var vhtml = '';
              for (var k = 0; k < videos.length; k++) {
                var v = videos[k];
                var vname = escHtml(v.name);
                var vactive = v.name === activeName ? ' is-active' : '';
                vhtml += '<div class="bw-lr-row' + vactive + '" data-name="' + vname + '" data-kind="video">' +
                         '<span class="bw-lr-ico">▶</span>' +
                         '<span class="bw-lr-name">' + vname + '</span>' +
                         '<span class="bw-lr-dim">' + v.duration + 's</span>' +
                         '</div>';
              }
              leftrailVideosList.innerHTML = vhtml;
              var vrows = leftrailVideosList.querySelectorAll('.bw-lr-row');
              for (var m = 0; m < vrows.length; m++) {
                vrows[m].addEventListener('click', onLeftrailRowClick);
              }
            }
          }
        }

        function onLeftrailRowClick(e) {
          var row = e.currentTarget;
          var name = row.getAttribute('data-name');
          var kind = row.getAttribute('data-kind') || 'board';
          activeName = name;
          var allRows = document.querySelectorAll('#bw-lr-list .bw-lr-row, #bw-lr-videos-list .bw-lr-row');
          for (var i = 0; i < allRows.length; i++) {
            allRows[i].classList.toggle('is-active', allRows[i] === row);
          }
          // Mimic a dblclick on the board/video frame to open the single-item
          // view (preserves the existing navigation path in dev-server.ts).
          var attr = kind === 'video' ? 'data-video-name' : 'data-board-name';
          var selector = '.board-frame[' + attr + '="' + name.replace(/"/g, '\\\\"') + '"]';
          var frame = document.querySelector(selector);
          if (frame) {
            var ev = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
            frame.dispatchEvent(ev);
          }
        }

        // Relocate the Layers pane from the right panel into the leftrail's
        // mount slot. The renderLayersPane() function in the main script
        // already operates via a document.getElementById reference so the
        // move is transparent to it.
        var layersMount = document.getElementById('bw-lr-layers-mount');
        var layersPane = document.getElementById('panel-pane-layers');
        if (layersMount && layersPane) {
          layersMount.appendChild(layersPane);
          layersPane.classList.add('is-visible');
        }
        var assetsMount = document.getElementById('bw-lr-assets-mount');
        var assetsPane = document.getElementById('panel-pane-assets');
        if (assetsMount && assetsPane) {
          assetsMount.appendChild(assetsPane);
        }
        var variablesMount = document.getElementById('bw-lr-variables-mount');
        var variablesPane = document.getElementById('panel-pane-variables');
        if (variablesMount && variablesPane) {
          variablesMount.appendChild(variablesPane);
        }

        function showLeftPane(name) {
          var panes = document.querySelectorAll('.bw-left-pane');
          for (var i = 0; i < panes.length; i++) {
            panes[i].classList.toggle('is-active', panes[i].id === 'bw-left-' + name);
          }
          for (var j = 0; j < appRailBtns.length; j++) {
            appRailBtns[j].classList.toggle('is-active', appRailBtns[j].getAttribute('data-left-pane') === name);
          }
          if (name === 'assets' || name === 'variables') {
            try { if (window.__bwActivatePane) window.__bwActivatePane(name); } catch (_) {}
          } else if (name === 'files') {
            try { if (window.__bwActivatePane) window.__bwActivatePane('controls'); } catch (_) {}
          } else if (name === 'layers') {
            try { if (window.__bwLayersRefresh) window.__bwLayersRefresh({ immediate: true }); } catch (_) {}
          }
        }
        for (var ap = 0; ap < appRailBtns.length; ap++) {
          appRailBtns[ap].addEventListener('click', function () {
            var name = this.getAttribute('data-left-pane') || 'files';
            showLeftPane(name);
          });
        }
        window.__bwShowLeftPane = showLeftPane;

        // Invoked from render() in the main script. Set up BEFORE the main
        // script tag so it's ready on first render.
        window.__bwOnBoardsChange = function (boards, videos) {
          renderLeftrail(boards, videos || []);
          // The main script already kicks the layers pane on iframe load and
          // on every activatePane() call; trigger once more here so the
          // leftrail reflects board-list additions/removals without waiting
          // for a panel switch.
          try { if (window.__bwLayersRefresh) window.__bwLayersRefresh(); } catch (_) {}
        };

        // Add-board affordance: prefer the native new-board modal; older
        // bundles fall back to the import flow.
        if (lrAdd) lrAdd.addEventListener('click', function () {
          if (window.__bwOpenNewBoard) window.__bwOpenNewBoard();
          else if (window.__bwOpenImport) window.__bwOpenImport();
        });
        if (fileTabAdd) fileTabAdd.addEventListener('click', function (ev) {
          ev.preventDefault();
          if (window.__bwOpenNewBoard) window.__bwOpenNewBoard();
          else if (window.__bwOpenImport) window.__bwOpenImport();
        });

        // Keyboard convenience — Space toggles the hand tool hint in the
        // topbar so users know pan is armed. Actual pan override is
        // handled by the main script's space-drag code.
        var tools = document.querySelectorAll('.bw-tool');
        var moveTool = null, handTool = null;
        for (var k = 0; k < tools.length; k++) {
          if (tools[k].getAttribute('data-tool') === 'move') moveTool = tools[k];
          if (tools[k].getAttribute('data-tool') === 'hand') handTool = tools[k];
          tools[k].addEventListener('click', function () {
            var name = this.getAttribute('data-tool') || 'move';
            if (window.__bwSetTool) window.__bwSetTool(name);
          });
        }
        window.addEventListener('keydown', function (ev) {
          var active = document.activeElement;
          var inField = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
          if (inField) return;
          if (!ev.metaKey && !ev.ctrlKey && !ev.altKey && (ev.key === 'v' || ev.key === 'V')) {
            if (window.__bwSetTool) window.__bwSetTool('move');
            return;
          }
          if (!ev.metaKey && !ev.ctrlKey && !ev.altKey && (ev.key === 'h' || ev.key === 'H')) {
            if (window.__bwSetTool) window.__bwSetTool('hand');
            return;
          }
          if (ev.code === 'Space' && !ev.repeat) {
            if (window.__bwSetTemporaryHand) window.__bwSetTemporaryHand(true);
          }
        });
        window.addEventListener('keyup', function (ev) {
          if (ev.code === 'Space') {
            if (window.__bwSetTemporaryHand) window.__bwSetTemporaryHand(false);
          }
        });
      })();
    </script>
    <script>${script}</script>
    <script>${IMPORT_MODAL_JS}</script>
    <script>${EXPORT_MODAL_JS}</script>
    <script>
      (function(){
        var b = document.getElementById('btn-import');
        if (b) b.addEventListener('click', function(){ window.__bwOpenImport && window.__bwOpenImport(); });
        var e = document.getElementById('empty-hint-import');
        if (e) e.addEventListener('click', function(){ window.__bwOpenImport && window.__bwOpenImport(); });
        var x = document.getElementById('btn-export');
        if (x) x.addEventListener('click', function(){ window.__bwOpenExport && window.__bwOpenExport(); });
        // Dark mode — URL param wins on first load, localStorage otherwise.
        var params = new URLSearchParams(location.search);
        var pref = params.get('mode');
        if (!pref) { try { pref = localStorage.getItem('bw:theme'); } catch (_) {} }
        function applyTheme(mode) {
          var dark = mode === 'dark';
          document.body.classList.toggle('bw-theme-dark', dark);
          var btn = document.getElementById('btn-theme');
          if (btn) btn.textContent = dark ? '☀' : '☾';
          try { localStorage.setItem('bw:theme', dark ? 'dark' : 'light'); } catch (_) {}
        }
        applyTheme(pref === 'dark' ? 'dark' : 'light');
        var t = document.getElementById('btn-theme');
        if (t) t.addEventListener('click', function(){
          var dark = document.body.classList.contains('bw-theme-dark');
          applyTheme(dark ? 'light' : 'dark');
        });
      })();
    </script>
    <script src="/__opendesignr/assets-ui.js"></script>
    <script src="/__opendesignr/chat-ui.js"></script>
    <script src="/__opendesignr/design-ui.js"></script>
  </body>
</html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;",
  );
}
