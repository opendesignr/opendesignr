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

export function renderOverviewHtml(cfg: BoardwrightConfig): string {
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
    <!-- Figma-style topbar: brand + project name + tool strip + action buttons. -->
    <div id="bw-topbar">
      <div class="bw-tb-left">
        <button class="bw-tb-brand" title="Boardwright">✦</button>
        <span class="bw-tb-sep"></span>
        <span class="bw-tb-project" id="bw-tb-project">canvas</span>
        <span class="bw-tb-dim" id="bw-tb-count">loading…</span>
      </div>
      <div class="bw-tb-center">
        <button class="bw-tool is-active" data-tool="move" title="Move (V)">▲</button>
        <button class="bw-tool" data-tool="hand" title="Hand (Space)">✋</button>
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

    <!-- Figma-style leftrail: two stacked sections (Pages/Boards + Layers).
         The Layers subtree is DOM-moved here from the right panel at boot
         time so the existing renderLayersPane() JS keeps working unchanged —
         we only relocate the node. -->
    <aside id="bw-leftrail">
      <div class="bw-lr-head">
        <span class="bw-lr-title">Canvas</span>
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
      <div class="bw-lr-section bw-lr-section-layers">
        <div class="bw-lr-section-head">
          <span class="bw-lr-section-title">Layers</span>
        </div>
        <div class="bw-lr-layers-mount" id="bw-lr-layers-mount"></div>
      </div>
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
        <div class="panel-tab" data-pane="variables">Variables</div>
        <div class="panel-tab" data-pane="assets">Assets</div>
      </div>
      <div id="panel-body"></div>
      <div id="panel-pane-layers"></div>
      <div id="panel-pane-components"></div>
      <div id="panel-pane-variables"></div>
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
        var panelToggle = document.getElementById('bw-panel-toggle');
        var tbCount = document.getElementById('bw-tb-count');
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

        // Invoked from render() in the main script. Set up BEFORE the main
        // script tag so it's ready on first render.
        window.__bwOnBoardsChange = function (boards, videos) {
          renderLeftrail(boards, videos || []);
          // The main script already kicks renderLayersPane on iframe load
          // and on every activatePane() call; trigger once more here so the
          // leftrail reflects board-list additions/removals without waiting
          // for a panel switch.
          try { if (window.__bwRenderLayers) window.__bwRenderLayers(); } catch (_) {}
        };

        // Add-board affordance — the CLI has an add subcommand; in the
        // browser the fastest path is the existing import-URL flow.
        if (lrAdd) lrAdd.addEventListener('click', function () {
          if (window.__bwOpenImport) window.__bwOpenImport();
        });

        // Keyboard convenience — Space toggles the hand tool hint in the
        // topbar so users know pan is armed. Actual pan override is
        // handled by the main script's space-drag code.
        var tools = document.querySelectorAll('.bw-tool');
        var moveTool = null, handTool = null;
        for (var k = 0; k < tools.length; k++) {
          if (tools[k].getAttribute('data-tool') === 'move') moveTool = tools[k];
          if (tools[k].getAttribute('data-tool') === 'hand') handTool = tools[k];
        }
        window.addEventListener('keydown', function (ev) {
          if (ev.code === 'Space' && !ev.repeat && document.activeElement && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
            if (handTool && moveTool) {
              handTool.classList.add('is-active');
              moveTool.classList.remove('is-active');
            }
          }
        });
        window.addEventListener('keyup', function (ev) {
          if (ev.code === 'Space') {
            if (handTool && moveTool) {
              handTool.classList.remove('is-active');
              moveTool.classList.add('is-active');
            }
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
    <script src="/__boardwright/assets-ui.js"></script>
    <script src="/__boardwright/chat-ui.js"></script>
    <script src="/__boardwright/design-ui.js"></script>
  </body>
</html>`;
}
