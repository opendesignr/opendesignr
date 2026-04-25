export const OVERVIEW_CANVAS_CSS = String.raw`
html, body {
  margin: 0; padding: 0; height: 100%; overflow: hidden;
  background: var(--bw-bg-0);
  font-family: var(--bw-font-sans);
  color: var(--bw-fg);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
/* Viewport — offsets reserve room for tabs/topbar, app rail, leftrail, panel.
   Body classes collapse these reservations: bw-leftrail-closed, bw-panel-closed. */
#viewport {
  position: fixed; top: 78px; left: calc(var(--bw-app-rail-w) + var(--bw-leftrail-w)); right: 300px; bottom: 0;
  overflow: hidden; cursor: default;
  background-color: var(--bw-bg-0);
  background-image:
    radial-gradient(circle at 1px 1px, var(--bw-grid-major) 1.25px, transparent 1.75px),
    radial-gradient(circle at 1px 1px, var(--bw-grid-minor) 1px, transparent 1.4px);
  background-size: 120px 120px, 24px 24px;
  background-position: 0 0, 0 0;
  user-select: none;
  -webkit-user-select: none;
  transition: left var(--bw-dur-slow) var(--bw-ease), right var(--bw-dur-slow) var(--bw-ease), top var(--bw-dur-slow) var(--bw-ease);
}
body.bw-leftrail-closed #viewport { left: var(--bw-app-rail-w); }
body.bw-panel-closed #viewport { right: 0; }
body.bw-workspace-embedded #viewport { top: 44px; }
body.bw-tool-hand #viewport, #viewport.is-hand-tool { cursor: grab; }
#viewport.dragging { cursor: grabbing; }
#viewport.no-grid { background-image: none; }
/* Rulers live at the viewport's inner edges — the viewport itself is inset, so
   rulers anchor to the viewport box (not the full window). */
body.bw-rulers-on #viewport { padding: 24px 0 0 24px; box-sizing: border-box; }
#ruler-top, #ruler-left, #ruler-corner {
  position: fixed;
  background: var(--bw-bg-1);
  border: 1px solid var(--bw-line-subtle);
  z-index: 12;
  display: none;
  pointer-events: auto;
  user-select: none;
  -webkit-user-select: none;
}
body.bw-rulers-on #ruler-top, body.bw-rulers-on #ruler-left, body.bw-rulers-on #ruler-corner { display: block; }
#ruler-top { top: 78px; left: calc(var(--bw-app-rail-w) + var(--bw-leftrail-w) + 24px); right: 300px; height: 24px; cursor: ns-resize; transition: left var(--bw-dur-slow) var(--bw-ease), right var(--bw-dur-slow) var(--bw-ease); }
#ruler-left { top: 102px; left: calc(var(--bw-app-rail-w) + var(--bw-leftrail-w)); bottom: 0; width: 24px; cursor: ew-resize; transition: left var(--bw-dur-slow) var(--bw-ease); }
#ruler-corner { top: 78px; left: calc(var(--bw-app-rail-w) + var(--bw-leftrail-w)); width: 24px; height: 24px; transition: left var(--bw-dur-slow) var(--bw-ease); }
body.bw-workspace-embedded #ruler-top { top: 44px; }
body.bw-workspace-embedded #ruler-left { top: 68px; }
body.bw-workspace-embedded #ruler-corner { top: 44px; }
body.bw-leftrail-closed #ruler-top { left: calc(var(--bw-app-rail-w) + 24px); }
body.bw-leftrail-closed #ruler-left { left: var(--bw-app-rail-w); }
body.bw-leftrail-closed #ruler-corner { left: var(--bw-app-rail-w); }
body.bw-panel-closed #ruler-top { right: 0; }
#ruler-top canvas, #ruler-left canvas { display: block; width: 100%; height: 100%; }
#guide-layer {
  position: absolute; top: 0; left: 0;
  width: 0; height: 0;
  pointer-events: none;
  z-index: 1;
}
.bw-guide {
  position: absolute;
  background: rgba(255, 69, 138, 0.9);
  pointer-events: auto;
  z-index: 2;
}
.bw-guide.axis-x { top: -10000px; bottom: -10000px; width: 1px; cursor: ew-resize; }
.bw-guide.axis-y { left: -10000px; right: -10000px; height: 1px; cursor: ns-resize; }
.bw-guide.is-active { background: rgba(255, 20, 110, 1); box-shadow: 0 0 0 3px rgba(255, 20, 110, 0.2); }
.bw-guide-ghost {
  position: fixed;
  background: rgba(255, 69, 138, 0.7);
  pointer-events: none;
  z-index: 999;
}
.bw-guide-ghost.axis-x { top: 24px; bottom: 0; width: 1px; }
.bw-guide-ghost.axis-y { left: 24px; right: 0; height: 1px; }
.bw-guide-readout {
  position: fixed;
  background: rgba(255, 20, 110, 0.95);
  color: #fff;
  font-family: var(--bw-font-mono);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 3px;
  z-index: 1000;
  pointer-events: none;
}
#world { position: absolute; top: 0; left: 0; transform-origin: 0 0; will-change: transform; }
/* Board frame — Figma frame aesthetic: crisp 4px corners, firm shadow, white fill. */
.board-frame {
  position: absolute;
  box-shadow: 0 4px 18px rgba(12,10,8,0.10), 0 0 0 1px rgba(12,10,8,0.06);
  background: #fff;
  border-radius: 4px;
}
body.bw-theme-dark .board-frame { box-shadow: 0 6px 22px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.06); }
.board-frame iframe { display: block; border: 0; background: transparent; pointer-events: none; }
body.bw-tool-move .board-frame iframe { pointer-events: auto; }
body.bw-tool-hand .board-frame iframe { pointer-events: none; }
.board-frame.bw-pick-on iframe { pointer-events: auto; }
#bw-marquee {
  position: fixed;
  z-index: 24;
  pointer-events: none;
  box-sizing: border-box;
  border: 1px solid var(--bw-accent);
  background: rgba(0, 47, 167, 0.10);
  box-shadow: 0 0 0 1px rgba(255,255,255,0.45) inset;
}
/* Overflow signal — surfaces when a board's rendered content exceeds its
   declared height (iframes measure themselves and postMessage up). */
.bw-ofl-line {
  position: absolute; left: 0; right: 0; bottom: 0;
  height: 0; border-top: 2px dashed #e1341e;
  pointer-events: none;
}
.bw-ofl-badge {
  position: absolute; top: 8px; right: 8px;
  padding: 4px 8px;
  background: #e1341e; color: #fff;
  font-family: var(--bw-font-mono);
  font-size: 11px; font-weight: 600; letter-spacing: 0.2px;
  border-radius: 4px;
  box-shadow: 0 1px 4px rgba(225,52,30,0.35);
  pointer-events: none;
  white-space: nowrap;
}
/* Board label — Figma frame title: small, muted, mono dim suffix. */
.board-label {
  position: absolute; left: 0;
  font-family: var(--bw-font-sans);
  font-size: 13px; font-weight: 500; letter-spacing: -0.1px;
  color: var(--bw-fg-muted);
  pointer-events: none;
  display: flex; align-items: center; gap: 10px;
  line-height: 1;
}
.board-label .dim {
  color: var(--bw-fg-subtle);
  font-weight: 400;
  font-size: 11px;
  font-family: var(--bw-font-mono);
  letter-spacing: 0;
}
/* HUD — coordinate/scale readout at bottom-left of the viewport. Lives
   above the leftrail so it stays in reach when panning. */
#hud {
  position: fixed; bottom: var(--bw-s-3); left: calc(var(--bw-app-rail-w) + var(--bw-leftrail-w) + var(--bw-s-3));
  background: rgba(255,253,248,0.82);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  padding: 6px var(--bw-s-3);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
  font-size: 11px;
  font-family: var(--bw-font-mono);
  color: var(--bw-fg-muted);
  letter-spacing: 0.2px;
  pointer-events: none;
  z-index: 10;
  box-shadow: var(--bw-sh-sm);
  transition: left var(--bw-dur-slow) var(--bw-ease);
}
body.bw-leftrail-closed #hud { left: calc(var(--bw-app-rail-w) + var(--bw-s-3)); }
body.bw-theme-dark #hud { background: rgba(23,22,28,0.82); border-color: var(--bw-line); }
/* Old bottom-center #controls bar retired — its buttons live in #bw-topbar
   (Import/Export/rulers/theme) and #bw-zoom-pill (in/out/fit/reset). The
   container is force-hidden in case some code path still renders it. */
#controls { display: none !important; }
#empty-hint {
  position: fixed; top: 78px; left: calc(var(--bw-app-rail-w) + var(--bw-leftrail-w)); right: 300px; bottom: 0;
  display: none; align-items: center; justify-content: center;
  font-size: 14px;
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-sans);
  letter-spacing: 0.1px;
  pointer-events: none;
  z-index: 5;
  transition: left var(--bw-dur-slow) var(--bw-ease), right var(--bw-dur-slow) var(--bw-ease);
}
body.bw-workspace-embedded #empty-hint { top: 44px; }
body.bw-leftrail-closed #empty-hint { left: var(--bw-app-rail-w); }
body.bw-panel-closed #empty-hint { right: 0; }
body.bw-empty #empty-hint { display: flex; }
#empty-hint .bw-empty-inner {
  pointer-events: auto;
  background: rgba(255,253,248,0.88);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
  padding: var(--bw-s-3) var(--bw-s-4);
  box-shadow: var(--bw-sh-sm);
  display: flex; align-items: center; gap: var(--bw-s-2);
}
#empty-hint code {
  font-family: var(--bw-font-mono);
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  padding: 2px 7px;
  border-radius: var(--bw-r-xs);
  font-size: 12px;
  color: var(--bw-accent-hover);
}
#empty-hint .bw-empty-import {
  margin-left: 4px;
  padding: 6px 12px;
  border: 1px solid var(--bw-line);
  background: var(--bw-bg-2);
  border-radius: 6px;
  cursor: pointer;
  font: inherit; font-size: 12px;
}

/* Right panel — Figma-style fixed rail (always "open"). Collapses only via
   body.bw-panel-closed, controlled by a chevron in #bw-topbar. The 40px
   translate-behind-the-screen from the old design is gone — it's either
   open or fully hidden to the right. */
#panel {
  position: fixed; top: 34px; right: 0; bottom: 0;
  width: 300px;
  background: var(--bw-bg-1);
  border-left: 1px solid var(--bw-line);
  transform: translateX(0);
  transition: transform var(--bw-dur-slow) var(--bw-ease);
  z-index: 20;
  display: flex; flex-direction: column;
  font-family: var(--bw-font-sans);
  font-size: 13px;
  color: var(--bw-fg);
}
body.bw-panel-closed #panel { transform: translateX(100%); }
#panel.open { transform: translateX(0); }
/* Horizontal tab strip at the top of the panel, Figma "Design | Prototype | Inspect" style. */
#panel-tabs {
  position: static;
  display: flex; flex-direction: row; gap: 0;
  padding: 0 var(--bw-s-2);
  border-bottom: 1px solid var(--bw-line-subtle);
  background: var(--bw-bg-1);
  flex: 0 0 auto;
  overflow-x: auto;
  scrollbar-width: none;
}
#panel-tabs::-webkit-scrollbar { display: none; }
.panel-tab {
  background: transparent;
  border: 0;
  border-bottom: 2px solid transparent;
  padding: 10px 10px;
  border-radius: 0;
  cursor: pointer;
  color: var(--bw-fg-subtle);
  writing-mode: horizontal-tb;
  font-family: var(--bw-font-sans);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.8px;
  text-transform: uppercase;
  user-select: none;
  white-space: nowrap;
  transition: color var(--bw-dur-fast) var(--bw-ease),
              border-color var(--bw-dur-fast) var(--bw-ease);
}
.panel-tab:hover { color: var(--bw-fg); }
.panel-tab.is-active {
  background: transparent;
  color: var(--bw-accent);
  border-bottom-color: var(--bw-accent);
}
body.bw-theme-dark .panel-tab.is-active { color: #8AA0FF; border-bottom-color: #8AA0FF; }
#panel-pane-assets {
  display: none;
  flex: 1; min-height: 0; flex-direction: column;
  padding: var(--bw-s-4);
  gap: var(--bw-s-3);
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--bw-line-strong) transparent;
  position: relative;
}
#panel-pane-assets.is-visible { display: flex; }
#panel-body.is-hidden { display: none; }

/* Layers tree pane */
#panel-pane-layers {
  display: none;
  flex: 1; min-height: 0; flex-direction: column;
  padding: var(--bw-s-3) var(--bw-s-2);
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--bw-line-strong) transparent;
}
#panel-pane-layers.is-visible { display: flex; }
#panel-pane-components {
  display: none;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px;
  overflow: auto;
  flex: 1;
}
#panel-pane-components.is-visible { display: flex; }
#panel-pane-components .bw-comp-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-sm);
  background: var(--bw-bg-2);
  cursor: grab;
  font-size: 12px;
  color: var(--bw-fg);
  user-select: none;
}
#panel-pane-components .bw-comp-row:hover { background: var(--bw-bg-3); border-color: var(--bw-accent); }
#panel-pane-components .bw-comp-row:active { cursor: grabbing; }
#panel-pane-components .bw-comp-name { font-weight: 600; font-family: var(--bw-font-mono); }
#panel-pane-components .bw-comp-file { color: var(--bw-fg-subtle); font-size: 10px; margin-left: auto; }
#panel-pane-components .bw-comp-empty {
  color: var(--bw-fg-subtle);
  font-size: 11px;
  font-style: italic;
  padding: 20px 8px;
  text-align: center;
}
#panel-pane-variables {
  display: none;
  flex-direction: column;
  gap: 0;
  overflow: auto;
  flex: 1;
  padding: 0 0 14px 0;
}
#panel-pane-variables.is-visible { display: flex; }
#panel-pane-variables .bw-var-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--bw-line-subtle);
  background: var(--bw-bg-1);
  position: sticky; top: 0; z-index: 2;
}
#panel-pane-variables .bw-var-head h4 {
  margin: 0; font-size: 12px; font-weight: 600;
  color: var(--bw-fg); letter-spacing: 0.2px;
  text-transform: uppercase;
  flex: 1;
}
#panel-pane-variables .bw-var-head button {
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line);
  color: var(--bw-fg);
  padding: 4px 10px;
  font-size: 11px;
  border-radius: var(--bw-r-sm);
  cursor: pointer;
  font-family: inherit;
}
#panel-pane-variables .bw-var-head button:hover { background: var(--bw-bg-3); border-color: var(--bw-accent); }
#panel-pane-variables .bw-var-head button:disabled { opacity: 0.4; cursor: default; }
#panel-pane-variables .bw-var-group {
  padding: 6px 14px;
  margin-top: 4px;
}
#panel-pane-variables .bw-var-group-title {
  font-size: 10.5px;
  font-weight: 700;
  color: var(--bw-fg-subtle);
  text-transform: uppercase;
  letter-spacing: 0.8px;
  padding: 4px 0;
  font-family: var(--bw-font-mono);
}
#panel-pane-variables .bw-var-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  font-size: 11.5px;
}
#panel-pane-variables .bw-var-name {
  flex: 0 0 40%;
  font-family: var(--bw-font-mono);
  color: var(--bw-fg);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
#panel-pane-variables .bw-var-swatch {
  width: 14px; height: 14px; border-radius: 3px;
  border: 1px solid var(--bw-line);
  flex: 0 0 14px;
}
#panel-pane-variables .bw-var-input {
  flex: 1;
  background: var(--bw-bg-1);
  border: 1px solid var(--bw-line);
  color: var(--bw-fg);
  padding: 3px 6px;
  border-radius: var(--bw-r-xs);
  font-family: var(--bw-font-mono);
  font-size: 11px;
  min-width: 0;
}
#panel-pane-variables .bw-var-input:focus {
  outline: none;
  border-color: var(--bw-accent);
  background: var(--bw-bg-0);
}
#panel-pane-variables .bw-var-empty {
  color: var(--bw-fg-subtle);
  font-size: 11px;
  padding: 20px 14px;
  text-align: center;
  font-style: italic;
}
#panel-pane-variables .bw-var-status {
  color: var(--bw-fg-subtle);
  font-size: 10px;
  padding: 4px 14px;
  font-family: var(--bw-font-mono);
}
#panel-pane-variables .bw-var-status.bw-var-err { color: var(--bw-accent); }

/* AI proposal overlay — floating dock on the right-bottom. Stacks multiple
   pending proposals. Each card: rationale + diff summary + Apply/Discard. */
#bw-proposals-dock {
  position: fixed;
  right: calc(300px + var(--bw-s-4));
  bottom: 72px;
  z-index: 25;
  display: flex; flex-direction: column-reverse; gap: 8px;
  max-width: 340px;
  pointer-events: none;
  transition: right var(--bw-dur-slow) var(--bw-ease);
}
body.bw-panel-closed #bw-proposals-dock { right: var(--bw-s-4); }
#bw-proposals-dock .bw-prop-card {
  background: var(--bw-bg-1);
  border: 1px solid var(--bw-accent);
  border-radius: var(--bw-r-md);
  box-shadow: var(--bw-sh-xl);
  padding: 10px 12px;
  pointer-events: auto;
  font-family: var(--bw-font-sans);
  font-size: 12px;
  color: var(--bw-fg);
  max-width: 340px;
  animation: bwPropIn 160ms var(--bw-ease);
}
@keyframes bwPropIn {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
#bw-proposals-dock .bw-prop-head {
  display: flex; align-items: center; gap: 6px; margin-bottom: 4px;
  font-size: 10px; text-transform: uppercase;
  letter-spacing: 0.8px; color: var(--bw-accent); font-weight: 700;
}
#bw-proposals-dock .bw-prop-head .bw-prop-kind { margin-left: auto; color: var(--bw-fg-subtle); }
#bw-proposals-dock .bw-prop-rationale {
  color: var(--bw-fg); margin: 2px 0 6px 0; line-height: 1.3;
}
#bw-proposals-dock .bw-prop-diff {
  font-family: var(--bw-font-mono);
  font-size: 10.5px;
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-xs);
  padding: 5px 7px;
  margin: 2px 0 7px 0;
  max-height: 120px;
  overflow: auto;
  white-space: pre-wrap;
  color: var(--bw-fg-muted);
}
#bw-proposals-dock .bw-prop-target {
  font-size: 10px; color: var(--bw-fg-subtle); margin: 0 0 4px 0;
  font-family: var(--bw-font-mono);
}
#bw-proposals-dock .bw-prop-actions {
  display: flex; gap: 6px; margin-top: 2px;
}
#bw-proposals-dock .bw-prop-actions button {
  flex: 1;
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line);
  color: var(--bw-fg);
  padding: 5px 10px;
  font-size: 11.5px;
  border-radius: var(--bw-r-sm);
  cursor: pointer;
  font-family: inherit;
}
#bw-proposals-dock .bw-prop-actions .bw-prop-apply {
  background: var(--bw-accent); color: #fff; border-color: var(--bw-accent);
}
#bw-proposals-dock .bw-prop-actions .bw-prop-apply:hover { background: var(--bw-accent-hover); }
#bw-proposals-dock .bw-prop-actions .bw-prop-discard:hover { background: var(--bw-bg-3); }
/* ===== Layers panel v2 (Figma-grade) =================================== */
/* Container fills its parent; on first render the script populates it
   with .bw-lp-head + .bw-lp-scroll. Stylesheet is shared across the
   right-panel tab and the leftrail mount. */
#panel-pane-layers {
  flex-direction: column;
  min-height: 0;
}
#panel-pane-layers .bw-lp-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px 6px;
  border-bottom: 1px solid var(--bw-line-subtle);
  flex: 0 0 auto;
  background: var(--bw-bg);
  position: sticky;
  top: 0;
  z-index: 2;
}
#panel-pane-layers .bw-lp-search {
  flex: 1 1 auto;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-sm);
  background: var(--bw-bg-2);
  font-size: 11.5px;
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  outline: none;
}
#panel-pane-layers .bw-lp-search:focus {
  border-color: var(--bw-accent);
  background: var(--bw-bg);
}
#panel-pane-layers .bw-lp-headbtn {
  width: 24px; height: 24px;
  border: 1px solid transparent;
  background: transparent;
  border-radius: var(--bw-r-sm);
  color: var(--bw-fg-muted);
  cursor: pointer;
  font-size: 13px;
  display: inline-flex; align-items: center; justify-content: center;
}
#panel-pane-layers .bw-lp-headbtn:hover {
  background: var(--bw-bg-2);
  color: var(--bw-fg);
}
#panel-pane-layers .bw-lp-scroll {
  flex: 1 1 auto;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: var(--bw-line-strong) transparent;
  position: relative;
}
#panel-pane-layers .bw-lp-scroll::-webkit-scrollbar { width: 8px; }
#panel-pane-layers .bw-lp-scroll::-webkit-scrollbar-thumb { background: var(--bw-line); border-radius: var(--bw-r-full); }
#panel-pane-layers .bw-lp-row {
  position: absolute;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  padding: 0 8px 0 4px;
  gap: 4px;
  font-size: 11.5px;
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
  box-sizing: border-box;
}
#panel-pane-layers .bw-lp-row:hover { background: var(--bw-bg-2); }
#panel-pane-layers .bw-lp-row.is-selected {
  background: var(--bw-accent-soft);
  color: var(--bw-accent);
}
#panel-pane-layers .bw-lp-row.is-primary {
  box-shadow: inset 2px 0 0 var(--bw-accent);
}
#panel-pane-layers .bw-lp-row.is-hidden .bw-lp-name,
#panel-pane-layers .bw-lp-row.is-hidden .bw-lp-icon {
  opacity: 0.45;
}
#panel-pane-layers .bw-lp-row.is-locked .bw-lp-name {
  font-style: italic;
}
#panel-pane-layers .bw-lp-row.is-dimmed { opacity: 0.55; }
#panel-pane-layers .bw-lp-row.is-dimmed .bw-lp-action { display: none; }
#panel-pane-layers .bw-lp-indent { flex: 0 0 auto; }
#panel-pane-layers .bw-lp-chev {
  width: 14px; height: 14px;
  flex: 0 0 14px;
  border: 0;
  background: transparent;
  color: var(--bw-fg-subtle);
  cursor: pointer;
  font-size: 10px;
  display: inline-flex; align-items: center; justify-content: center;
  padding: 0;
}
#panel-pane-layers .bw-lp-chev:disabled { cursor: default; visibility: hidden; }
#panel-pane-layers .bw-lp-icon {
  flex: 0 0 14px;
  width: 14px;
  color: var(--bw-fg-muted);
  font-size: 10px;
  text-align: center;
}
#panel-pane-layers .bw-lp-row.is-selected .bw-lp-icon { color: var(--bw-accent); }
#panel-pane-layers .bw-lp-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
#panel-pane-layers .bw-lp-name.is-auto {
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-mono);
  font-size: 10.5px;
}
#panel-pane-layers .bw-lp-row.is-selected .bw-lp-name.is-auto {
  color: var(--bw-accent);
}
#panel-pane-layers .bw-lp-rename {
  flex: 1 1 auto;
  min-width: 0;
  height: 18px;
  padding: 0 4px;
  margin: 0;
  border: 1px solid var(--bw-accent);
  border-radius: var(--bw-r-xs);
  background: var(--bw-bg);
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  font-size: 11.5px;
  outline: none;
}
#panel-pane-layers .bw-lp-action {
  flex: 0 0 18px;
  width: 18px; height: 18px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--bw-fg-subtle);
  border-radius: var(--bw-r-xs);
  cursor: pointer;
  font-size: 11px;
  display: inline-flex; align-items: center; justify-content: center;
  opacity: 0;
  transition: opacity var(--bw-dur-fast) var(--bw-ease), background var(--bw-dur-fast) var(--bw-ease);
}
#panel-pane-layers .bw-lp-row:hover .bw-lp-action,
#panel-pane-layers .bw-lp-row.is-selected .bw-lp-action,
#panel-pane-layers .bw-lp-row.is-hidden .bw-lp-action.bw-lp-eye,
#panel-pane-layers .bw-lp-row.is-locked .bw-lp-action.bw-lp-lock {
  opacity: 1;
}
#panel-pane-layers .bw-lp-action:hover { background: var(--bw-bg-3); color: var(--bw-fg); }
#panel-pane-layers .bw-lp-action:disabled { cursor: default; opacity: 0.2 !important; }
#panel-pane-layers .bw-lp-row.is-locked .bw-lp-action.bw-lp-lock { color: rgba(255,170,0,0.95); }
#panel-pane-layers .bw-lp-empty {
  padding: 24px 14px;
  color: var(--bw-fg-subtle);
  font-size: 11.5px;
  font-style: italic;
  text-align: center;
  line-height: 1.5;
}
#panel-pane-layers .bw-lp-drop-indicator { z-index: 6; }
#panel-pane-assets .bw-asset-drop {
  border: 2px dashed var(--bw-line);
  border-radius: var(--bw-r-md);
  padding: 18px 14px;
  text-align: center;
  color: var(--bw-fg-subtle);
  font-size: 12px;
  background: var(--bw-bg-0);
  cursor: pointer;
  transition: border-color var(--bw-dur-fast) var(--bw-ease),
              background var(--bw-dur-fast) var(--bw-ease);
}
#panel-pane-assets .bw-asset-drop:hover {
  border-color: var(--bw-accent);
  background: var(--bw-accent-soft);
}
#panel-pane-assets .bw-asset-drop .primary {
  color: var(--bw-fg); font-weight: 600; font-size: 13px; margin-bottom: 4px;
}
#panel-pane-assets .bw-asset-drop .sub {
  color: var(--bw-fg-subtle); font-size: 11px;
}
#panel-pane-assets .bw-asset-status {
  font-size: 11px; color: var(--bw-fg-subtle);
  font-family: var(--bw-font-mono); display: none;
}
#panel-pane-assets .bw-asset-grid {
  display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px;
}
#panel-pane-assets .bw-asset-tile {
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
  overflow: hidden;
  display: flex; flex-direction: column;
}
#panel-pane-assets .bw-asset-preview {
  height: 110px;
  display: flex; align-items: center; justify-content: center;
  background: var(--bw-bg-0);
  color: var(--bw-fg-subtle);
  font-family: var(--bw-font-mono);
  font-size: 10.5px;
}
#panel-pane-assets .bw-asset-preview img {
  max-width: 100%; max-height: 100%; object-fit: contain;
}
#panel-pane-assets .bw-asset-meta {
  padding: 6px 8px; display: flex; flex-direction: column; gap: 3px;
}
#panel-pane-assets .bw-asset-name {
  font-size: 11.5px; color: var(--bw-fg);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
#panel-pane-assets .bw-asset-sub {
  font-size: 10px; color: var(--bw-fg-subtle);
  font-family: var(--bw-font-mono);
}
#panel-pane-assets .bw-asset-actions {
  display: flex; gap: 4px; margin-top: 4px;
}
#panel-pane-assets .bw-asset-actions > div {
  flex: 1; text-align: center; cursor: pointer; padding: 3px 0;
  font-size: 10px;
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-xs);
  background: var(--bw-bg-0);
  color: var(--bw-fg-muted);
  transition: background var(--bw-dur-fast) var(--bw-ease),
              color var(--bw-dur-fast) var(--bw-ease);
}
#panel-pane-assets .bw-asset-actions > div:hover { background: var(--bw-bg-1); color: var(--bw-fg); }
#panel-pane-assets .bw-asset-actions .danger { color: var(--bw-danger-fg); }
#panel-pane-assets .bw-asset-actions .danger:hover { background: var(--bw-danger-soft); color: var(--bw-danger); }
#panel-pane-assets .bw-asset-empty {
  padding: 24px 12px; text-align: center;
  color: var(--bw-fg-subtle); font-size: 12px; line-height: 1.6;
}
#panel-pane-assets .bw-asset-drop-overlay {
  position: absolute; inset: 4px;
  background: rgba(0,47,167,0.10);
  border: 2px dashed var(--bw-accent);
  border-radius: var(--bw-r-md);
  display: none;
  align-items: center; justify-content: center;
  color: var(--bw-accent);
  font-weight: 600; font-size: 14px; letter-spacing: 0.3px;
  z-index: 10; pointer-events: none;
}
#panel-body {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0 var(--bw-s-6);
  scrollbar-width: thin;
  scrollbar-color: var(--bw-line-strong) transparent;
}
#panel-body::-webkit-scrollbar { width: 8px; }
#panel-body::-webkit-scrollbar-track { background: transparent; }
#panel-body::-webkit-scrollbar-thumb { background: var(--bw-line); border-radius: var(--bw-r-full); }
#panel-body::-webkit-scrollbar-thumb:hover { background: var(--bw-line-strong); }
/* Figma-style section header: compact uppercase, chevron hint, divider. */
#panel h3 {
  margin: 0;
  padding: 10px var(--bw-s-4) 8px;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: var(--bw-fg-subtle);
  border-bottom: 1px solid var(--bw-line-subtle);
  display: flex;
  align-items: center;
  gap: 6px;
}
#panel h3::after {
  content: '';
  margin-left: auto;
  width: 8px; height: 8px;
  border-right: 1.4px solid currentColor;
  border-bottom: 1.4px solid currentColor;
  transform: rotate(45deg) translateY(-1px);
  opacity: 0.55;
}
/* Board group — card chrome removed in favor of flat section + divider,
   which is how Figma lays out Position/Alignment/AutoLayout blocks. */
#panel .board-group {
  margin: 0;
  padding: 10px var(--bw-s-4) 12px;
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--bw-line-subtle);
  border-radius: 0;
}
#panel .board-group:last-child { border-bottom: 0; }
#panel .board-group-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--bw-fg);
  margin-bottom: var(--bw-s-2);
  letter-spacing: 0.1px;
  display: flex;
  align-items: center;
  gap: 6px;
}
#panel .board-group-title::before {
  content: '';
  width: 10px; height: 10px;
  border: 1.25px solid var(--bw-fg-subtle);
  border-radius: 2px;
  flex: 0 0 10px;
}
/* Tight 2-column property row: label left, control right. Property rows
   for range/color fall back to stacked when the control is wide. */
#panel .ctl-row {
  display: grid;
  grid-template-columns: 78px minmax(0, 1fr);
  column-gap: var(--bw-s-2);
  row-gap: 2px;
  align-items: center;
  margin: 0;
  padding: 3px 0;
}
#panel .ctl-row label {
  font-size: 11px;
  color: var(--bw-fg-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  letter-spacing: 0.1px;
  min-height: 22px;
}
#panel .ctl-row label .val {
  color: var(--bw-fg);
  font-family: var(--bw-font-mono);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  padding-left: 6px;
}
/* Full-width rows for sliders and color pickers span both columns. */
#panel .ctl-row:has(input[type=range]),
#panel .ctl-row:has(input[type=color]),
#panel .ctl-row:has(textarea) {
  grid-template-columns: 1fr;
  row-gap: 4px;
  padding: 4px 0 6px;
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

/* Figma-style direct-manipulation gizmo (screen-space, outside #world).
   Handle binding JS is agnostic to sizes/positions — only CSS here. */
#bw-gizmo {
  position: fixed; pointer-events: none; z-index: 25;
  outline: 1.5px solid var(--bw-select);
  outline-offset: -1px; box-sizing: border-box;
}
#bw-gizmo.no-rot { outline-color: var(--bw-select); }
.bw-handle {
  position: absolute; width: 8px; height: 8px;
  background: #fff;
  border: 1.5px solid var(--bw-select);
  box-sizing: border-box;
  pointer-events: auto;
  border-radius: 1px;
  transition: transform var(--bw-dur-fast) var(--bw-ease), box-shadow var(--bw-dur-fast) var(--bw-ease);
}
.bw-handle:hover {
  transform: scale(1.3);
  box-shadow: 0 0 0 3px rgba(30,64,240,0.18);
}
.bw-handle[data-h="tc"]:hover,
.bw-handle[data-h="bc"]:hover { transform: translateX(-50%) scale(1.3); }
.bw-handle[data-h="ml"]:hover,
.bw-handle[data-h="mr"]:hover { transform: translateY(-50%) scale(1.3); }
.bw-handle[data-h="tl"] { top: -4px; left: -4px; cursor: nwse-resize; }
.bw-handle[data-h="tc"] { top: -4px; left: 50%; transform: translateX(-50%); cursor: ns-resize; }
.bw-handle[data-h="tr"] { top: -4px; right: -4px; cursor: nesw-resize; }
.bw-handle[data-h="ml"] { top: 50%; left: -4px; transform: translateY(-50%); cursor: ew-resize; }
.bw-handle[data-h="mr"] { top: 50%; right: -4px; transform: translateY(-50%); cursor: ew-resize; }
.bw-handle[data-h="bl"] { bottom: -4px; left: -4px; cursor: nesw-resize; }
.bw-handle[data-h="bc"] { bottom: -4px; left: 50%; transform: translateX(-50%); cursor: ns-resize; }
.bw-handle[data-h="br"] { bottom: -4px; right: -4px; cursor: nwse-resize; }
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
  box-shadow: 0 2px 6px rgba(12,10,8,0.18);
}
.bw-rot-handle:active { cursor: grabbing; }
.bw-rot-stem {
  position: absolute; top: -14px; left: 50%;
  width: 1.5px; height: 14px;
  background: var(--bw-select);
  transform: translateX(-50%);
  pointer-events: none;
}
/* Dimension label — Figma convention: above the selection, not below. */
.bw-dim-label {
  position: absolute; top: -24px; left: 50%;
  transform: translateX(-50%);
  background: var(--bw-select);
  color: #fff;
  font: 600 11px var(--bw-font-mono);
  padding: 3px 8px;
  border-radius: var(--bw-r-xs);
  white-space: nowrap;
  pointer-events: none;
  letter-spacing: 0.2px;
  box-shadow: 0 2px 6px rgba(30,64,240,0.24);
}
/* When the rotation handle is visible (above selection), slide the dim
   label below so they don't collide. */
#bw-gizmo:not(.no-rot) .bw-dim-label { top: auto; bottom: -24px; }
`;
