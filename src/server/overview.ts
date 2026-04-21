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
/* Viewport — offsets reserve room for topbar (44px), leftrail (240px), panel (300px).
   Body classes collapse these reservations: bw-leftrail-closed, bw-panel-closed. */
#viewport {
  position: fixed; top: 44px; left: 240px; right: 300px; bottom: 0;
  overflow: hidden; cursor: grab;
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
body.bw-leftrail-closed #viewport { left: 0; }
body.bw-panel-closed #viewport { right: 0; }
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
#ruler-top { top: 44px; left: 264px; right: 300px; height: 24px; cursor: ns-resize; transition: left var(--bw-dur-slow) var(--bw-ease), right var(--bw-dur-slow) var(--bw-ease); }
#ruler-left { top: 68px; left: 240px; bottom: 0; width: 24px; cursor: ew-resize; transition: left var(--bw-dur-slow) var(--bw-ease); }
#ruler-corner { top: 44px; left: 240px; width: 24px; height: 24px; transition: left var(--bw-dur-slow) var(--bw-ease); }
body.bw-leftrail-closed #ruler-top { left: 24px; }
body.bw-leftrail-closed #ruler-left { left: 0; }
body.bw-leftrail-closed #ruler-corner { left: 0; }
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
.board-frame.bw-pick-on iframe { pointer-events: auto; }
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
  position: fixed; bottom: var(--bw-s-3); left: calc(240px + var(--bw-s-3));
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
body.bw-leftrail-closed #hud { left: var(--bw-s-3); }
body.bw-theme-dark #hud { background: rgba(23,22,28,0.82); border-color: var(--bw-line); }
/* Old bottom-center #controls bar retired — its buttons live in #bw-topbar
   (Import/Export/rulers/theme) and #bw-zoom-pill (in/out/fit/reset). The
   container is force-hidden in case some code path still renders it. */
#controls { display: none !important; }
#empty-hint {
  position: fixed; top: 44px; left: 240px; right: 300px; bottom: 0;
  display: none; align-items: center; justify-content: center;
  font-size: 14px;
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-sans);
  letter-spacing: 0.1px;
  pointer-events: none;
  z-index: 5;
  transition: left var(--bw-dur-slow) var(--bw-ease), right var(--bw-dur-slow) var(--bw-ease);
}
body.bw-leftrail-closed #empty-hint { left: 0; }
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
  position: fixed; top: 44px; right: 0; bottom: 0;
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
#panel-pane-layers .bw-layer-board {
  padding: 6px 8px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: var(--bw-fg-muted);
  font-weight: 600;
  border-top: 1px solid var(--bw-line-subtle);
  margin-top: 6px;
}
#panel-pane-layers .bw-layer-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border-radius: var(--bw-r-xs);
  cursor: pointer;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--bw-fg);
  font-family: var(--bw-font-mono);
  white-space: nowrap;
  overflow: hidden;
  max-width: 100%;
  box-sizing: border-box;
}
#panel-pane-layers .bw-layer-row:hover { background: var(--bw-bg-2); }
#panel-pane-layers .bw-layer-row.is-selected { background: var(--bw-accent-soft); color: var(--bw-accent); }
#panel-pane-layers .bw-layer-row.is-drag-over { box-shadow: 0 -2px 0 var(--bw-accent) inset; }
#panel-pane-layers .bw-layer-indent {
  flex: 0 0 auto;
  white-space: pre;
  color: var(--bw-fg-subtle);
  opacity: 0.4;
  font-size: 9px;
  overflow: hidden;
  max-width: 120px;
}
#panel-pane-layers .bw-layer-chev {
  width: 10px;
  color: var(--bw-fg-subtle);
  flex: 0 0 auto;
  font-size: 9px;
  line-height: 1;
}
#panel-pane-layers .bw-layer-tag { color: var(--bw-fg-muted); flex: 0 0 auto; }
#panel-pane-layers .bw-layer-text {
  color: var(--bw-fg-subtle);
  margin-left: 4px;
  font-style: italic;
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
#panel-pane-layers .bw-layer-dimmed { opacity: 0.5; }
#panel-pane-layers .bw-layer-more {
  padding: 4px 8px;
  color: var(--bw-fg-subtle);
  font-size: 10.5px;
  font-family: var(--bw-font-mono);
  font-style: italic;
}
#panel-pane-layers .bw-layer-empty {
  padding: 18px; color: var(--bw-fg-subtle); font-size: 12px; text-align: center;
  font-style: italic;
}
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
#import-modal[hidden], #export-modal[hidden] { display: none; }
#import-modal, #export-modal {
  position: fixed; inset: 0; z-index: 100;
  font-family: var(--bw-font-sans);
}
#import-modal .bw-modal-backdrop, #export-modal .bw-modal-backdrop {
  position: absolute; inset: 0;
  background: rgba(20, 20, 20, 0.32);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}
#import-modal .bw-modal-card, #export-modal .bw-modal-card {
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
#export-modal .bw-modal-card {
  width: 560px;
  padding: 0;
  max-height: calc(100vh - 48px);
  margin: 24px auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
#export-modal .bw-xp-header {
  padding: 22px 24px 0;
}
#export-modal .bw-xp-body {
  padding: 4px 24px 18px;
  overflow-y: auto;
  flex: 1 1 auto;
  min-height: 0;
}
#export-modal .bw-xp-footer {
  padding: 14px 24px 18px;
  border-top: 1px solid var(--bw-line);
  background: var(--bw-bg-1);
  flex: 0 0 auto;
}
#export-modal .bw-xp-footer .bw-modal-error { margin-top: 0; margin-bottom: 10px; }
#export-modal .bw-xp-footer .bw-modal-error:empty { display: none; }
#export-modal .bw-xp-footer .bw-modal-actions { margin-top: 0; }
#import-modal h3, #export-modal h3 {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.2px;
}
#import-modal .bw-modal-hint, #export-modal .bw-modal-hint {
  margin: 0 0 14px;
  color: var(--bw-fg-muted);
  font-size: 12.5px;
  line-height: 1.45;
}
#import-modal input[type="url"],
#import-modal input[type="text"],
#import-modal input[type="number"],
#export-modal input[type="url"],
#export-modal input[type="text"],
#export-modal input[type="number"],
#export-modal select {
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
#import-modal input:focus, #export-modal input:focus, #export-modal select:focus { border-color: var(--bw-accent); }
#import-modal .bw-modal-row, #export-modal .bw-modal-row {
  display: flex; gap: 10px; margin-top: 10px;
}
#import-modal .bw-modal-row label, #export-modal .bw-modal-row label {
  flex: 1;
  font-size: 11px;
  color: var(--bw-fg-muted);
  display: flex; flex-direction: column; gap: 5px;
  text-transform: uppercase;
  letter-spacing: 0.4px;
}
#import-modal .bw-modal-row label input, #export-modal .bw-modal-row label input { font-size: 13px; text-transform: none; letter-spacing: 0; }

/* Export modal — scoped form + format-list styles (do not share with
   #import-modal — label flex-direction differs). */
#export-modal .bw-xp-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
}
#export-modal .bw-xp-field-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--bw-fg-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
#export-modal .bw-xp-all {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--bw-bg-0, #fff);
  border: 1px solid var(--bw-line);
  font-size: 12.5px;
  color: var(--bw-fg);
  cursor: pointer;
  text-transform: none;
  letter-spacing: 0;
  width: fit-content;
  transition: background var(--bw-dur-fast) var(--bw-ease);
}
#export-modal .bw-xp-all:hover { background: var(--bw-bg-2); }
#export-modal .bw-xp-all input[type="checkbox"] {
  width: 14px; height: 14px; margin: 0; flex: none;
  accent-color: var(--bw-accent, #2b6ef6);
  cursor: pointer;
}
#export-modal select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
#export-modal .bw-xp-formats {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--bw-line);
  border-radius: 8px;
  background: var(--bw-bg-0, #fff);
}
#export-modal .bw-xp-fmt {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 10px;
  align-items: flex-start;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: background var(--bw-dur-fast) var(--bw-ease);
  text-transform: none;
  letter-spacing: 0;
}
#export-modal .bw-xp-fmt:hover { background: var(--bw-bg-2); }
#export-modal .bw-xp-fmt input[type="checkbox"] {
  width: 15px; height: 15px;
  margin: 2px 0 0 0;
  flex: none;
  accent-color: var(--bw-accent, #2b6ef6);
  cursor: pointer;
}
#export-modal .bw-xp-fmt-title {
  display: block;
  font-size: 13px;
  font-weight: 600;
  color: var(--bw-fg);
  line-height: 1.3;
}
#export-modal .bw-xp-fmt-desc {
  display: block;
  font-size: 12px;
  color: var(--bw-fg-muted);
  line-height: 1.4;
  margin-top: 2px;
}
#export-modal .bw-xp-fmt-desc code {
  font-family: var(--bw-font-mono);
  font-size: 11.5px;
  background: var(--bw-bg-2);
  padding: 0 4px;
  border-radius: 3px;
}
#import-modal .bw-modal-error, #export-modal .bw-modal-error {
  margin-top: 12px;
  color: #c84b34;
  font-size: 12px;
  min-height: 16px;
  font-family: var(--bw-font-mono);
  word-break: break-word;
}
#import-modal .bw-modal-actions, #export-modal .bw-modal-actions {
  display: flex; gap: 8px; justify-content: flex-end;
  margin-top: 18px;
}
#import-modal .bw-modal-actions button, #export-modal .bw-modal-actions button {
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
#import-modal .bw-modal-actions button:hover:not(:disabled), #export-modal .bw-modal-actions button:hover:not(:disabled) { background: var(--bw-bg-3); }
#import-modal .bw-modal-actions button.primary, #export-modal .bw-modal-actions button.primary {
  background: var(--bw-accent, #2b6ef6);
  color: #fff;
  border-color: var(--bw-accent, #2b6ef6);
}
#import-modal .bw-modal-actions button.primary:hover:not(:disabled), #export-modal .bw-modal-actions button.primary:hover:not(:disabled) {
  background: var(--bw-accent-hover, #1f59d9);
}
#import-modal .bw-modal-actions button:disabled, #export-modal .bw-modal-actions button:disabled { opacity: 0.55; cursor: not-allowed; }
#import-modal .bw-modal-loading, #export-modal .bw-modal-loading {
  display: none;
  margin-top: 12px;
  padding: 10px 12px;
  background: var(--bw-bg-2);
  border-radius: 7px;
  font-size: 12px;
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-mono);
}
#import-modal.loading .bw-modal-loading, #export-modal.loading .bw-modal-loading { display: block; }

/* ──────────────────────────────────────────────────────────────
   NEW CHROME (Figma-style shell): topbar · leftrail · zoom-pill
   These sit on top of the existing viewport/panel/gizmo stack.
   All offsets are driven by body.* modifiers so existing JS
   bindings (btn-*, panel tabs, postMessage) remain untouched.
   ────────────────────────────────────────────────────────────── */

/* Topbar — spans left:0 right:300px (over the panel's left edge). */
#bw-topbar {
  position: fixed; top: 0; left: 0; right: 300px;
  height: 44px;
  display: flex; align-items: center;
  padding: 0 var(--bw-s-2);
  background: rgba(255,253,248,0.82);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  border-bottom: 1px solid var(--bw-line);
  z-index: 30;
  font-family: var(--bw-font-sans);
  user-select: none;
  -webkit-user-select: none;
  transition: right var(--bw-dur-slow) var(--bw-ease);
}
body.bw-panel-closed #bw-topbar { right: 0; }
body.bw-theme-dark #bw-topbar { background: rgba(23,22,28,0.82); border-bottom-color: var(--bw-line); }

.bw-tb-left, .bw-tb-center, .bw-tb-right {
  display: flex; align-items: center; gap: 2px;
}
.bw-tb-left { flex: 0 0 auto; gap: 8px; padding-left: 4px; }
.bw-tb-center { flex: 1 1 auto; justify-content: center; gap: 2px; }
.bw-tb-right { flex: 0 0 auto; gap: 4px; padding-right: 4px; }

.bw-tb-sep {
  width: 1px; height: 20px;
  background: var(--bw-line);
  margin: 0 4px;
}

.bw-tb-brand {
  width: 32px; height: 32px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 0;
  border-radius: var(--bw-r-sm);
  background: var(--bw-accent);
  color: #fff;
  font: 600 15px var(--bw-font-sans);
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.18), 0 2px 6px rgba(0,47,167,0.22);
  transition: transform var(--bw-dur-fast) var(--bw-ease);
}
.bw-tb-brand:hover { transform: translateY(-1px); }
.bw-tb-brand:active { transform: translateY(0); }

.bw-tb-project {
  font-size: 12.5px; font-weight: 500;
  color: var(--bw-fg);
  letter-spacing: 0.1px;
  max-width: 240px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bw-tb-dim {
  font-size: 11px; color: var(--bw-fg-subtle);
  font-family: var(--bw-font-mono);
  letter-spacing: 0.3px;
}

.bw-tool {
  width: 30px; height: 30px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent;
  color: var(--bw-fg-muted);
  border: 0;
  border-radius: var(--bw-r-sm);
  cursor: pointer;
  font-size: 13px;
  transition: background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
.bw-tool:hover { background: var(--bw-bg-2); color: var(--bw-fg); }
.bw-tool.is-active { background: var(--bw-accent-soft); color: var(--bw-accent); }
body.bw-theme-dark .bw-tool.is-active { color: #8AA0FF; }
.bw-tool[disabled] { opacity: 0.35; cursor: not-allowed; }

.bw-tb-btn {
  display: inline-flex; align-items: center; justify-content: center;
  height: 30px;
  min-width: 30px;
  padding: 0 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--bw-fg-muted);
  border-radius: var(--bw-r-sm);
  cursor: pointer;
  font-family: var(--bw-font-sans);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.1px;
  transition: background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease);
}
.bw-tb-btn:hover { background: var(--bw-bg-2); color: var(--bw-fg); }
.bw-tb-btn--ghost { border-color: var(--bw-line); }
.bw-tb-btn--ghost:hover { border-color: var(--bw-line-strong); background: var(--bw-bg-2); }
.bw-tb-btn--primary {
  background: var(--bw-accent);
  color: #fff;
  border-color: transparent;
  box-shadow: 0 1px 0 rgba(255,255,255,0.18) inset, 0 2px 8px rgba(0,47,167,0.22);
}
.bw-tb-btn--primary:hover { background: var(--bw-accent-hover); color: #fff; }
.bw-tb-btn--primary:active { background: var(--bw-accent-press); }

/* Panel-collapse chevron lives on the topbar right edge. */
.bw-panel-toggle {
  width: 28px; height: 28px;
  background: transparent;
  border: 0;
  color: var(--bw-fg-muted);
  cursor: pointer;
  border-radius: var(--bw-r-sm);
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 14px;
  margin-left: 4px;
  transition: background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
.bw-panel-toggle:hover { background: var(--bw-bg-2); color: var(--bw-fg); }

/* Leftrail — Figma's "Pages / Layers" sidebar. Collapsible via a peek button. */
#bw-leftrail {
  position: fixed; top: 44px; left: 0; bottom: 0;
  width: 240px;
  background: var(--bw-bg-1);
  border-right: 1px solid var(--bw-line);
  z-index: 25;
  display: flex; flex-direction: column;
  transform: translateX(0);
  transition: transform var(--bw-dur-slow) var(--bw-ease);
  font-family: var(--bw-font-sans);
  color: var(--bw-fg);
}
body.bw-leftrail-closed #bw-leftrail { transform: translateX(-100%); }

.bw-lr-head {
  display: flex; align-items: center;
  padding: 10px var(--bw-s-3);
  gap: 8px;
  border-bottom: 1px solid var(--bw-line-subtle);
  flex: 0 0 auto;
}
.bw-lr-title {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.2px;
  color: var(--bw-fg);
  flex: 1;
}
.bw-lr-collapse {
  width: 24px; height: 24px;
  background: transparent;
  border: 0;
  color: var(--bw-fg-muted);
  cursor: pointer;
  border-radius: var(--bw-r-sm);
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 12px;
  transition: background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
.bw-lr-collapse:hover { background: var(--bw-bg-2); color: var(--bw-fg); }

/* Two-section split: Boards (capped) + Layers (fills remaining space). */
.bw-lr-section { display: flex; flex-direction: column; min-height: 0; }
.bw-lr-section-boards {
  flex: 0 1 auto;
  max-height: 42%;
  border-bottom: 1px solid var(--bw-line-subtle);
}
.bw-lr-section-layers {
  flex: 1 1 auto;
  min-height: 120px;
}
.bw-lr-section-head {
  display: flex; align-items: center;
  gap: 6px;
  padding: 8px var(--bw-s-3) 4px;
  flex: 0 0 auto;
}
.bw-lr-section-title {
  flex: 1;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  color: var(--bw-fg-subtle);
}
.bw-lr-section-head .bw-lr-add {
  width: 22px; height: 22px;
  padding: 0;
  flex: 0 0 22px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--bw-fg-muted);
  border-radius: var(--bw-r-sm);
  font-family: var(--bw-font-sans);
  font-size: 13px;
  cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  transition: background var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
.bw-lr-section-head .bw-lr-add:hover {
  background: var(--bw-accent-soft);
  border-color: var(--bw-accent);
  color: var(--bw-accent);
}

.bw-lr-list {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 2px 6px 10px;
  scrollbar-width: thin;
  scrollbar-color: var(--bw-line-strong) transparent;
}
.bw-lr-list::-webkit-scrollbar { width: 8px; }
.bw-lr-list::-webkit-scrollbar-track { background: transparent; }
.bw-lr-list::-webkit-scrollbar-thumb { background: var(--bw-line); border-radius: var(--bw-r-full); }
.bw-lr-list::-webkit-scrollbar-thumb:hover { background: var(--bw-line-strong); }

.bw-lr-row {
  display: flex; align-items: center; gap: 8px;
  padding: 5px 8px;
  border-radius: var(--bw-r-sm);
  cursor: pointer;
  font-size: 12px;
  color: var(--bw-fg);
  user-select: none;
  transition: background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
.bw-lr-row:hover { background: var(--bw-bg-2); }
.bw-lr-row.is-active {
  background: var(--bw-accent-soft);
  color: var(--bw-accent);
}
body.bw-theme-dark .bw-lr-row.is-active { color: #8AA0FF; }
.bw-lr-row .bw-lr-ico {
  width: 12px; height: 10px; flex: 0 0 12px;
  border-radius: 1.5px;
  background: transparent;
  border: 1.25px solid var(--bw-fg-subtle);
}
.bw-lr-row.is-active .bw-lr-ico { background: var(--bw-accent); border-color: var(--bw-accent); }
.bw-lr-row .bw-lr-name {
  flex: 1;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bw-lr-row .bw-lr-dim {
  font-family: var(--bw-font-mono);
  font-size: 10px;
  color: var(--bw-fg-subtle);
  flex: 0 0 auto;
  letter-spacing: 0.1px;
}
.bw-lr-empty {
  padding: 16px 12px;
  text-align: center;
  font-size: 11px;
  color: var(--bw-fg-subtle);
  font-style: italic;
}

/* Layers pane was hidden by .is-visible gating in the right-panel design;
   when DOM-moved into the leftrail, force it to flex in place. */
#bw-leftrail #panel-pane-layers,
#bw-leftrail #panel-pane-layers.is-visible {
  display: flex !important;
  flex: 1 1 auto !important;
  min-height: 0 !important;
  padding: 4px 4px 8px !important;
}
/* Figma-style layers tree inside the leftrail: tighter rows, monospace
   tag with soft background, chevron subtle, icon-stub in accent-muted. */
#bw-leftrail #panel-pane-layers .bw-layer-board {
  padding: 10px var(--bw-s-3) 4px;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  color: var(--bw-fg-subtle);
  border-top: 0;
  margin-top: 4px;
  font-family: var(--bw-font-sans);
  background: transparent;
}
#bw-leftrail #panel-pane-layers .bw-layer-row {
  padding: 3px 8px;
  font-size: 11.5px;
  gap: 4px;
  font-family: var(--bw-font-sans);
  border-radius: 3px;
}
#bw-leftrail #panel-pane-layers .bw-layer-row.is-selected {
  background: var(--bw-accent-soft);
  color: var(--bw-accent);
  font-weight: 500;
}
body.bw-theme-dark #bw-leftrail #panel-pane-layers .bw-layer-row.is-selected {
  color: #8AA0FF;
}
#bw-leftrail #panel-pane-layers .bw-layer-chev {
  color: var(--bw-fg-subtle);
  opacity: 0.65;
  font-size: 10px;
}
#bw-leftrail #panel-pane-layers .bw-layer-tag {
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-mono);
  font-size: 10.5px;
  padding: 0 3px;
  border-radius: 2px;
  background: var(--bw-bg-2);
  letter-spacing: 0.2px;
}
#bw-leftrail #panel-pane-layers .bw-layer-row.is-selected .bw-layer-tag {
  background: rgba(30,64,240,0.12);
  color: var(--bw-accent);
}
body.bw-theme-dark #bw-leftrail #panel-pane-layers .bw-layer-row.is-selected .bw-layer-tag {
  color: #8AA0FF;
}
#bw-leftrail #panel-pane-layers .bw-layer-text {
  font-style: normal;
  color: var(--bw-fg-subtle);
  font-size: 11px;
}
#bw-leftrail #panel-pane-layers .bw-layer-indent {
  color: var(--bw-fg-subtle);
  opacity: 0.28;
  font-size: 9px;
}
#bw-leftrail #panel-pane-layers .bw-layer-empty {
  padding: 24px 14px;
  color: var(--bw-fg-subtle);
  font-size: 11.5px;
  font-style: italic;
  text-align: center;
  line-height: 1.5;
}
#bw-leftrail #panel-pane-layers .bw-layer-more {
  padding: 6px 10px;
  color: var(--bw-fg-subtle);
  font-size: 10.5px;
}

/* Peek button — 36x36 floating square, only visible when leftrail closed.
   Matches the "→" arrow in the Figma reference screenshot. */
#bw-leftrail-peek {
  position: fixed; top: 60px; left: 8px;
  width: 36px; height: 36px;
  display: none; align-items: center; justify-content: center;
  background: rgba(255,253,248,0.92);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-md);
  box-shadow: var(--bw-sh-sm);
  color: var(--bw-fg);
  font-size: 14px;
  cursor: pointer;
  z-index: 26;
  transition: background var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease), transform var(--bw-dur-fast) var(--bw-ease);
}
body.bw-leftrail-closed #bw-leftrail-peek { display: inline-flex; }
#bw-leftrail-peek:hover { background: #fff; border-color: var(--bw-line-strong); transform: translateX(2px); }
body.bw-theme-dark #bw-leftrail-peek { background: rgba(31,30,38,0.92); }
body.bw-theme-dark #bw-leftrail-peek:hover { background: rgba(42,41,50,0.95); }

/* Zoom pill — floating Figma-style zoom widget at bottom-right of viewport. */
#bw-zoom-pill {
  position: fixed;
  bottom: var(--bw-s-4);
  right: calc(300px + var(--bw-s-4));
  display: inline-flex; align-items: center;
  padding: 3px;
  background: rgba(255,253,248,0.92);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-full);
  box-shadow: var(--bw-sh-md);
  z-index: 22;
  font-family: var(--bw-font-sans);
  user-select: none;
  -webkit-user-select: none;
  transition: right var(--bw-dur-slow) var(--bw-ease), background var(--bw-dur-fast) var(--bw-ease);
}
body.bw-panel-closed #bw-zoom-pill { right: var(--bw-s-4); }
body.bw-theme-dark #bw-zoom-pill { background: rgba(23,22,28,0.92); border-color: var(--bw-line); }

#bw-zoom-pill button {
  width: 28px; height: 28px;
  background: transparent;
  border: 0;
  color: var(--bw-fg-muted);
  cursor: pointer;
  border-radius: var(--bw-r-full);
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 14px;
  transition: background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
#bw-zoom-pill button:hover { background: var(--bw-bg-2); color: var(--bw-fg); }
#bw-zoom-pill button:active { background: var(--bw-accent-soft); color: var(--bw-accent); }
#bw-zoom-pill #bw-zoom-val {
  min-width: 52px;
  text-align: center;
  color: var(--bw-fg);
  font-family: var(--bw-font-mono);
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: 0.2px;
  padding: 0 4px;
  cursor: default;
}
#bw-zoom-pill .bw-zp-sep {
  width: 1px; height: 16px;
  background: var(--bw-line);
  margin: 0 2px;
}

/* Chat bubble and DESIGN pill — injected by chat-ui.js / design-ui.js
   at runtime. Original ui-tokens.css position (top: 16px) collided with
   the new 44px topbar. We override the --bw-rail-right and
   --bw-rail-shift custom properties so the built-in right-edge math
   lands just inside the viewport and slides left by 300px while the
   design panel is open. We also drop top so they hover just below the
   topbar at the Figma Share/Play zone. */
body.bw-root {
  --bw-rail-right: 16px;
  --bw-rail-shift: -300px;
}
body.bw-root.bw-panel-closed {
  --bw-rail-shift: 0px;
}
body.bw-root > .bw-brand-bubble {
  top: 54px;
}
body.bw-root > .bw-design-pill {
  top: 58px;
  /* keep the pill to the LEFT of the brand bubble: bubble is 44px wide,
     plus 10px breathing room. */
  right: calc(var(--bw-rail-right) + 54px);
}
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

const EXPORT_MODAL_HTML = `
<div id="export-modal" hidden>
  <div class="bw-modal-backdrop"></div>
  <div class="bw-modal-card">
    <div class="bw-xp-header">
      <h3>Export board</h3>
      <p class="bw-modal-hint">Pick one or more output formats. Each writes to <code>out/export/&lt;board&gt;/</code>.</p>
    </div>

    <div class="bw-xp-body">
    <div class="bw-xp-field">
      <label class="bw-xp-field-label" for="export-board">Board</label>
      <select id="export-board"></select>
      <label class="bw-xp-all"><input type="checkbox" id="export-all-boards" /><span>Export all boards</span></label>
    </div>

    <div class="bw-xp-field">
      <span class="bw-xp-field-label">Formats</span>
      <div class="bw-xp-formats">
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-zip" checked /><span><span class="bw-xp-fmt-title">Project ZIP</span><span class="bw-xp-fmt-desc">Resumable snapshot — boards, components, tokens, config</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-agent" checked /><span><span class="bw-xp-fmt-title">AI agent bundle</span><span class="bw-xp-fmt-desc">ZIP + EXPORT.md + IR + render.png + consumer skill</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-png" /><span><span class="bw-xp-fmt-title">PNG</span><span class="bw-xp-fmt-desc">Raster screenshot at authored pixel size</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-jpeg" /><span><span class="bw-xp-fmt-title">JPEG</span><span class="bw-xp-fmt-desc">Raster screenshot (quality 92), smaller files than PNG</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-pdf" /><span><span class="bw-xp-fmt-title">PDF</span><span class="bw-xp-fmt-desc">Single page, vector text preserved (Chromium print-to-PDF)</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-html" /><span><span class="bw-xp-fmt-title">HTML + CSS</span><span class="bw-xp-fmt-desc">Static, framework-free (semantic HTML with deduped classes)</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-react" /><span><span class="bw-xp-fmt-title">Clean React</span><span class="bw-xp-fmt-desc">Loose .tsx files with <code>window.*</code> plumbing unwrapped</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-figma" /><span><span class="bw-xp-fmt-title">Figma</span><span class="bw-xp-fmt-desc">JSON payload + companion plugin template</span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-vite" /><span><span class="bw-xp-fmt-title">Vite starter</span><span class="bw-xp-fmt-desc">Runnable project — <code>pnpm install && pnpm dev</code></span></span></label>
        <label class="bw-xp-fmt"><input type="checkbox" id="fmt-next" /><span><span class="bw-xp-fmt-title">Next.js starter</span><span class="bw-xp-fmt-desc">App Router, runnable — <code>pnpm install && pnpm dev</code></span></span></label>
      </div>
    </div>

    <div class="bw-xp-field">
      <label class="bw-xp-field-label" for="export-target">Target hint <span style="text-transform:none;letter-spacing:0;font-weight:400;opacity:0.7;">(optional)</span></label>
      <input id="export-target" type="text" placeholder="e.g. port to SwiftUI, recreate in Next.js" autocomplete="off" />
    </div>

    <div class="bw-xp-field">
      <label class="bw-xp-field-label" for="export-responsive">Responsive</label>
      <select id="export-responsive">
        <option value="off" selected>Off — pixel-perfect (authored size)</option>
        <option value="scale">Scale-to-fit — shrinks to viewport (HTML, Vite, Next)</option>
        <option value="breakpoints">Breakpoints — @media queries (HTML only; requires configured breakpoints)</option>
      </select>
    </div>

    <div class="bw-modal-loading">Rendering board + emitting formats... takes a few seconds.</div>
    <div id="export-result" style="display:none;margin-top:12px;font-size:12px;"></div>
    </div>

    <div class="bw-xp-footer">
      <div class="bw-modal-error" id="export-error"></div>
      <div class="bw-modal-actions">
        <button id="export-cancel" type="button">Cancel</button>
        <button id="export-submit" class="primary" type="button">Export</button>
      </div>
    </div>
  </div>
</div>`;

const EXPORT_MODAL_JS = `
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
  var fmts = ['zip','agent','png','jpeg','pdf','html','react','figma','vite','next'];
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
        var parts = buf.split('\\n\\n');
        buf = parts.pop();
        for (var ci = 0; ci < parts.length; ci++) {
          var raw = parts[ci].replace(/^data:\\s*/, '');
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
      if (boards.length === 0) return { w: 0, h: 0 };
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
      // Once the embedded board is ready, refresh the leftrail Layers pane
      // so its tree reflects the live DOM. Needed because contentDocument
      // is not walkable until after the iframe's load fires.
      iframe.addEventListener('load', function () {
        try { if (window.__bwRenderLayers) window.__bwRenderLayers(); } catch (_) {}
      });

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
      document.body.classList.toggle('bw-empty', boards.length === 0);
      // Notify external listeners (leftrail, topbar count) so they can sync
      // without having to poll. Set by the inline script near the bottom of
      // the HTML, so the existence-check keeps this IIFE independent.
      try { if (window.__bwOnBoardsChange) window.__bwOnBoardsChange(boards); } catch (_) {}
      apply();
    }

    function apply() {
      world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      if (hud) hud.textContent = Math.round(scale * 100) + '% · ' + currentBoards.length + ' board' +
        (currentBoards.length === 1 ? '' : 's') + ' · ' + total.w + '×' + total.h;
      // Floating zoom pill value (bottom-right). Optional element — guard.
      var zv = document.getElementById('bw-zoom-val');
      if (zv) zv.textContent = Math.round(scale * 100) + '%';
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
        '#panel, #panel-tab, #controls, #hud, #bw-gizmo, .bw-handle, .bw-rot-handle, [data-bw-overlay], #bw-topbar, #bw-leftrail, #bw-leftrail-peek, #bw-zoom-pill'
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
    var panelTabs = document.querySelectorAll('#panel-tabs .panel-tab');
    var activePane = 'controls';
    function syncPanelState() {
      document.body.classList.toggle('bw-panel-open', panel.classList.contains('open'));
    }
    var paneAssetsEl = document.getElementById('panel-pane-assets');
    var paneLayersEl = document.getElementById('panel-pane-layers');
    var paneComponentsEl = document.getElementById('panel-pane-components');
    var paneVariablesEl = document.getElementById('panel-pane-variables');
    function activatePane(name) {
      activePane = name;
      for (var i = 0; i < panelTabs.length; i++) {
        var t = panelTabs[i];
        t.classList.toggle('is-active', t.getAttribute('data-pane') === name);
      }
      var hideBody = name === 'assets' || name === 'layers' || name === 'components' || name === 'variables';
      panelBody.classList.toggle('is-hidden', hideBody);
      if (paneAssetsEl) paneAssetsEl.classList.toggle('is-visible', name === 'assets');
      // Layers pane was lifted to #bw-leftrail at boot; keep the legacy class
      // in sync only when the pane is still parented under #panel, otherwise
      // the leftrail's own CSS override drives visibility.
      if (paneLayersEl && paneLayersEl.parentNode && paneLayersEl.parentNode.id === 'panel') {
        paneLayersEl.classList.toggle('is-visible', name === 'layers');
      }
      if (paneComponentsEl) paneComponentsEl.classList.toggle('is-visible', name === 'components');
      if (paneVariablesEl) paneVariablesEl.classList.toggle('is-visible', name === 'variables');
      // Always re-render layers — the pane now lives in the leftrail and is
      // always visible, so keep it fresh on any tab switch as well.
      renderLayersPane();
      if (name === 'components') renderComponentsPane();
      if (name === 'variables') renderVariablesPane();
    }
    for (var ti = 0; ti < panelTabs.length; ti++) {
      (function (tab) {
        tab.addEventListener('click', function () {
          var target = tab.getAttribute('data-pane');
          var isOpen = panel.classList.contains('open');
          if (isOpen && activePane === target) {
            panel.classList.remove('open');
          } else {
            panel.classList.add('open');
            activatePane(target);
          }
          syncPanelState();
        });
      })(panelTabs[ti]);
    }
    activatePane('controls');

    // ---- Assets pane -----------------------------------------------------
    // Library UI inside the panel. Uses window.__bwAssets (from assets-ui.js)
    // as the data layer — upload/remove/rename go through there so the chat
    // @-mention menu stays in sync.
    (function wireAssetsPane() {
      var dropEl = document.getElementById('bw-asset-drop');
      var statusEl = document.getElementById('bw-asset-status');
      var gridEl = document.getElementById('bw-asset-grid');
      var paneEl = document.getElementById('panel-pane-assets');
      var overlayEl = document.getElementById('bw-asset-drop-overlay');
      if (!dropEl || !gridEl || !paneEl) return;

      var fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.multiple = true;
      fileInput.accept = 'image/*,application/pdf,.svg';
      fileInput.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;';
      document.body.appendChild(fileInput);
      dropEl.addEventListener('click', function () { fileInput.click(); });
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files.length) doUpload(fileInput.files);
        fileInput.value = '';
      });

      function setStatus(msg, errored) {
        if (!msg) {
          statusEl.style.display = 'none';
          statusEl.textContent = '';
          return;
        }
        statusEl.style.display = 'block';
        statusEl.textContent = msg;
        statusEl.style.color = errored ? 'var(--bw-danger-fg)' : 'var(--bw-fg-subtle)';
      }

      function doUpload(fileList) {
        if (!window.__bwAssets) return;
        setStatus('Uploading ' + fileList.length + ' file' + (fileList.length === 1 ? '' : 's') + '…');
        window.__bwAssets.upload(fileList)
          .then(function (res) {
            var n = (res.files || []).length;
            setStatus('Uploaded ' + n + ' file' + (n === 1 ? '' : 's') + '.');
            setTimeout(function () { setStatus(''); }, 1800);
          })
          .catch(function (err) {
            setStatus('Upload failed: ' + (err && err.message ? err.message : err), true);
          });
      }

      function formatSize(bytes) {
        if (!bytes && bytes !== 0) return '—';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
      }

      function renderGrid(items) {
        gridEl.textContent = '';
        var emptyEl = paneEl.querySelector('.bw-asset-empty');
        if (emptyEl) emptyEl.parentNode.removeChild(emptyEl);
        if (!items.length) {
          var empty = document.createElement('div');
          empty.className = 'bw-asset-empty';
          empty.textContent = 'No assets yet. Drop files above or click to upload.';
          paneEl.insertBefore(empty, gridEl);
          return;
        }
        for (var i = 0; i < items.length; i++) gridEl.appendChild(renderTile(items[i]));
      }

      function renderTile(item) {
        var wrap = document.createElement('div');
        wrap.className = 'bw-asset-tile';
        var prev = document.createElement('div');
        prev.className = 'bw-asset-preview';
        if (/^image\\//.test(item.mime)) {
          var img = document.createElement('img');
          img.src = item.url;
          img.alt = item.name;
          prev.appendChild(img);
        } else {
          prev.textContent = (item.mime || '').split('/')[1] || 'file';
        }
        wrap.appendChild(prev);

        var meta = document.createElement('div');
        meta.className = 'bw-asset-meta';
        var nm = document.createElement('div');
        nm.className = 'bw-asset-name';
        nm.title = item.name;
        nm.textContent = item.name;
        meta.appendChild(nm);
        var sub = document.createElement('div');
        sub.className = 'bw-asset-sub';
        sub.textContent = formatSize(item.size) + ' · ' + ((item.mime || '').split('/')[1] || item.mime || '');
        meta.appendChild(sub);

        var actions = document.createElement('div');
        actions.className = 'bw-asset-actions';
        actions.appendChild(makeAction('Copy', function () {
          var abs = location.origin + item.url;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(abs).catch(function () { window.prompt('Copy URL:', abs); });
          } else {
            window.prompt('Copy URL:', abs);
          }
        }));
        actions.appendChild(makeAction('Rename', function () {
          var next = window.prompt('Rename ' + item.name + ' to:', item.name);
          if (!next || next === item.name || !window.__bwAssets) return;
          window.__bwAssets.rename(item.path, next).catch(function (err) { alert('Rename failed: ' + err.message); });
        }));
        actions.appendChild(makeAction('Delete', function () {
          if (!window.confirm('Delete ' + item.name + '?') || !window.__bwAssets) return;
          window.__bwAssets.remove(item.path).catch(function (err) { alert('Delete failed: ' + err.message); });
        }, true));
        meta.appendChild(actions);

        wrap.appendChild(meta);
        return wrap;
      }

      function makeAction(label, onClick, danger) {
        var b = document.createElement('div');
        b.textContent = label;
        if (danger) b.className = 'danger';
        b.addEventListener('click', onClick);
        return b;
      }

      // Drop handler on the entire assets pane so any space accepts files.
      var dragDepth = 0;
      function hasFiles(e) {
        var dt = e.dataTransfer;
        if (!dt || !dt.types) return false;
        for (var i = 0; i < dt.types.length; i++) if (dt.types[i] === 'Files') return true;
        return false;
      }
      paneEl.addEventListener('dragenter', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth++;
        overlayEl.style.display = 'flex';
      });
      paneEl.addEventListener('dragover', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      });
      paneEl.addEventListener('dragleave', function (e) {
        if (!hasFiles(e)) return;
        dragDepth--;
        if (dragDepth <= 0) { dragDepth = 0; overlayEl.style.display = 'none'; }
      });
      paneEl.addEventListener('drop', function (e) {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth = 0;
        overlayEl.style.display = 'none';
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
          doUpload(e.dataTransfer.files);
        }
      });

      function waitForAssets() {
        if (window.__bwAssets && typeof window.__bwAssets.subscribe === 'function') {
          window.__bwAssets.subscribe(renderGrid);
        } else {
          setTimeout(waitForAssets, 60);
        }
      }
      waitForAssets();
    })();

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
    // Figma-style multi-select. Primary = tweakTarget (gets the gizmo +
    // full prop sliders). Shift-clicks populate additionalPicks with
    // { element, info, outlineEl } — just an outline, no gizmo — and the
    // Save path turns the whole set into a batched patch-style call.
    var additionalPicks = [];
    var broadcastTimer = null;

    function stampSecondaryOutline(el) {
      if (!el) return null;
      var prev = el.getAttribute('data-bw-prev-outline');
      if (prev === null) {
        el.setAttribute('data-bw-prev-outline', el.style.outline || '');
        el.setAttribute('data-bw-prev-outline-offset', el.style.outlineOffset || '');
      }
      el.style.outline = '2px dashed rgba(0,47,167,0.9)';
      el.style.outlineOffset = '2px';
      return el;
    }
    function clearSecondaryOutline(el) {
      if (!el) return;
      try {
        var prev = el.getAttribute('data-bw-prev-outline');
        var offs = el.getAttribute('data-bw-prev-outline-offset');
        el.style.outline = prev || '';
        el.style.outlineOffset = offs || '';
        el.removeAttribute('data-bw-prev-outline');
        el.removeAttribute('data-bw-prev-outline-offset');
      } catch (_) {}
    }
    function clearAllSecondaries() {
      for (var i = 0; i < additionalPicks.length; i++) {
        clearSecondaryOutline(additionalPicks[i].element);
      }
      additionalPicks = [];
    }

    function currentSelectionPayload() {
      var items = [];
      if (tweakTarget) {
        items.push({
          loc: tweakTarget.info && tweakTarget.info.loc || null,
          callerLoc: tweakTarget.info && tweakTarget.info.callerLoc || null,
          sharedComponent: !!(tweakTarget.info && tweakTarget.info.sharedComponent),
          sharedComponentFile: tweakTarget.info && tweakTarget.info.sharedComponentFile || null,
          overrideInstance: !!tweakTarget.overrideInstance,
          text: tweakTarget.info && tweakTarget.info.text || null,
          tag: tweakTarget.info && tweakTarget.info.tag || null,
          rect: tweakTarget.info && tweakTarget.info.rect || null,
          styles: tweakTarget.info && tweakTarget.info.styles || null,
        });
      }
      for (var i = 0; i < additionalPicks.length; i++) {
        var p = additionalPicks[i];
        items.push({
          loc: p.info && p.info.loc || null,
          callerLoc: p.info && p.info.callerLoc || null,
          sharedComponent: !!(p.info && p.info.sharedComponent),
          sharedComponentFile: p.info && p.info.sharedComponentFile || null,
          overrideInstance: !!p.overrideInstance,
          text: p.info && p.info.text || null,
          tag: p.info && p.info.tag || null,
          rect: p.info && p.info.rect || null,
          styles: p.info && p.info.styles || null,
        });
      }
      return {
        board: tweakTarget && tweakTarget.info ? tweakTarget.info.board : null,
        items: items,
      };
    }

    // Debounced POST so a user dragging across many elements doesn't
    // flood the server, but the MCP "get_current_selection" tool still
    // sees the final state promptly.
    function broadcastSelection() {
      // Align/distribute toolbar tracks the same state — toggle it whenever
      // the selection changes, independent of the debounced POST below.
      try { updateAlignToolbarVisibility(); } catch (_) {}
      try { scheduleLayersRefresh(); } catch (_) {}
      if (broadcastTimer) clearTimeout(broadcastTimer);
      broadcastTimer = setTimeout(function () {
        broadcastTimer = null;
        try {
          fetch('/__boardwright/selection', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(currentSelectionPayload()),
          }).catch(function () { /* best-effort; no user-visible error */ });
        } catch (_) {}
      }, 120);
    }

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
    // Flat prop registry — each row in the inspector reads from / writes to
    // a computed style key. INSPECTOR_SECTIONS below groups these into the
    // Figma-style Fill / Stroke / Typography / Effects / Layout panels; the
    // flat list here stays as the source of truth for "initial" snapshotting
    // so undo/redo cover every tweakable attribute.
    var TWEAK_PROPS = [
      // Typography
      { name: 'fontSize',       kind: 'len',   min: 8,  max: 200, step: 1 },
      { name: 'fontWeight',     kind: 'num',   min: 100, max: 900, step: 100 },
      { name: 'lineHeight',     kind: 'num',   min: 0.8, max: 3,   step: 0.05 },
      { name: 'letterSpacing',  kind: 'len',   min: -5, max: 20,  step: 0.1 },
      { name: 'textAlign',      kind: 'select', options: ['left', 'center', 'right', 'justify'] },
      { name: 'textDecoration', kind: 'select', options: ['none', 'underline', 'line-through'] },
      { name: 'textTransform',  kind: 'select', options: ['none', 'uppercase', 'lowercase', 'capitalize'] },
      { name: 'fontFamily',     kind: 'text' },
      // Fill
      { name: 'color',           kind: 'color' },
      { name: 'backgroundColor', kind: 'color' },
      { name: 'opacity',        kind: 'num',   min: 0,  max: 1,   step: 0.02 },
      // Stroke
      { name: 'borderWidth',    kind: 'len',   min: 0,  max: 40,  step: 1 },
      { name: 'borderColor',    kind: 'color' },
      { name: 'borderStyle',    kind: 'select', options: ['none', 'solid', 'dashed', 'dotted', 'double'] },
      // Radius
      { name: 'borderRadius',   kind: 'len',   min: 0,  max: 200, step: 1 },
      { name: 'borderTopLeftRadius',     kind: 'len', min: 0, max: 200, step: 1 },
      { name: 'borderTopRightRadius',    kind: 'len', min: 0, max: 200, step: 1 },
      { name: 'borderBottomLeftRadius',  kind: 'len', min: 0, max: 200, step: 1 },
      { name: 'borderBottomRightRadius', kind: 'len', min: 0, max: 200, step: 1 },
      // Layout
      { name: 'padding',        kind: 'text' },
      { name: 'margin',         kind: 'text' },
      { name: 'width',          kind: 'text' },
      { name: 'height',         kind: 'text' },
      // Auto-layout (flex)
      { name: 'display',        kind: 'select', options: ['', 'flex', 'inline-flex', 'grid', 'block', 'inline-block', 'none'] },
      { name: 'flexDirection',  kind: 'select', options: ['row', 'row-reverse', 'column', 'column-reverse'] },
      { name: 'flexWrap',       kind: 'select', options: ['nowrap', 'wrap', 'wrap-reverse'] },
      { name: 'gap',            kind: 'len',   min: 0, max: 200, step: 1 },
      { name: 'justifyContent', kind: 'select', options: ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'] },
      { name: 'alignItems',     kind: 'select', options: ['stretch', 'flex-start', 'center', 'flex-end', 'baseline'] },
      // Effects
      { name: 'boxShadow',      kind: 'text' },
      { name: 'filter',         kind: 'text' },
      { name: 'backdropFilter', kind: 'text' },
    ];

    // INSPECTOR_SECTIONS groups props into collapsible panels matching
    // Figma's right-panel layout. Each section may declare an 'extras'
    // function that injects richer widgets (token pickers, 4-corner radius
    // split, shadow stack builder) ahead of the default row stack.
    var INSPECTOR_SECTIONS = [
      { id: 'layout',     title: 'Layout',     props: ['width', 'height', 'padding', 'margin'] },
      { id: 'autolayout', title: 'Auto Layout', props: ['display', 'flexDirection', 'flexWrap', 'gap', 'justifyContent', 'alignItems'] },
      { id: 'fill',       title: 'Fill',       props: ['backgroundColor', 'color', 'opacity'] },
      { id: 'stroke',     title: 'Stroke',     props: ['borderWidth', 'borderColor', 'borderStyle'] },
      { id: 'radius',     title: 'Radius',     props: ['borderRadius'] },
      { id: 'typography', title: 'Typography', props: ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textAlign', 'textDecoration', 'textTransform', 'fontFamily'] },
      { id: 'effects',    title: 'Effects',    props: ['boxShadow', 'filter', 'backdropFilter'] },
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
      // Shift-click extends the current selection without tearing down the
      // primary gizmo. Works only after a primary has been picked; if the
      // first click is Shift-click, treat it as a normal pick.
      if (picked && picked.shiftKey && tweakTarget) {
        var secondEl = picked.element;
        // Toggle: Shift-clicking an already-selected secondary removes it.
        for (var i = 0; i < additionalPicks.length; i++) {
          if (additionalPicks[i].element === secondEl) {
            clearSecondaryOutline(secondEl);
            additionalPicks.splice(i, 1);
            broadcastSelection();
            // Keep picking mode alive so the user can continue adding.
            if (window.__bwTweak && !window.__bwTweak.isActive()) {
              window.__bwTweak.enter(onElementPicked);
            }
            return;
          }
        }
        // Skip clicks that re-pick the primary.
        if (tweakTarget.element === secondEl) {
          if (window.__bwTweak && !window.__bwTweak.isActive()) {
            window.__bwTweak.enter(onElementPicked);
          }
          return;
        }
        stampSecondaryOutline(secondEl);
        additionalPicks.push({
          element: secondEl,
          info: picked.info,
          overrideInstance: !!(picked.info && (
            (picked.info.sharedComponent && picked.info.callerLoc) ||
            (picked.info.repeatedInstance && picked.info.instanceKey != null && picked.info.instanceKey !== '')
          )),
        });
        broadcastSelection();
        // Keep picker open for further shift-clicks.
        if (window.__bwTweak && !window.__bwTweak.isActive()) {
          window.__bwTweak.enter(onElementPicked);
        }
        return;
      }
      // Non-shift click: reset secondary selection before establishing a
      // new primary. Also clears any previous primary's outline setup
      // (if it was re-promoted from secondary).
      clearAllSecondaries();
      var el = picked.element;
      var cs = el.ownerDocument.defaultView.getComputedStyle(el);
      var initial = {};
      for (var i = 0; i < TWEAK_PROPS.length; i++) {
        initial[TWEAK_PROPS[i].name] = cs[TWEAK_PROPS[i].name];
      }
      initial.transform = cs.transform;
      initial.background = cs.background;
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
        // Default to per-instance override whenever isolation is possible:
        //   - shared component with a caller loc in the board entry, OR
        //   - repeated (.map) instance with a runtime fiber.key we can use
        //     to write a conditional spread keyed on that value.
        // Matches the "I tweaked one and they all changed" expectation.
        overrideInstance: !!(picked.info && (
          (picked.info.sharedComponent && picked.info.callerLoc) ||
          (picked.info.repeatedInstance && picked.info.instanceKey != null && picked.info.instanceKey !== '')
        )),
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
      attachContextMenu(el);
      attachInlineTextEdit(el);
      mountGizmo();
      renderPanel();
      if (!panel.classList.contains('open')) { panel.classList.add('open'); syncPanelState(); }
      if (typeof window.__bwResetHistory === 'function') window.__bwResetHistory();
      broadcastSelection();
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

    // ---- Snap engine -----------------------------------------------------
    // During drag we collect every sibling rect in the same iframe doc and
    // test proposed X/Y positions against their edges/centers. If the
    // proposal is within SNAP_PX of a candidate we nudge to align exactly
    // and draw a pink guide so the user sees WHY the shape jumped. Also
    // honors an 8px grid — handy for landing on a typography baseline.
    var SNAP_PX = 6;
    var GRID_PX = 8;
    var guideEls = [];

    function clearGuides() {
      for (var i = 0; i < guideEls.length; i++) {
        if (guideEls[i].parentNode) guideEls[i].parentNode.removeChild(guideEls[i]);
      }
      guideEls = [];
    }
    function drawGuide(x1, y1, x2, y2) {
      var g = document.createElement('div');
      g.setAttribute('data-bw-overlay', '1');
      g.style.cssText = 'position:fixed;background:#F0389B;z-index:65;pointer-events:none;' +
        'box-shadow:0 0 0 0.5px rgba(240,56,155,0.4);';
      if (y1 === y2) {
        g.style.left = Math.min(x1, x2) + 'px';
        g.style.top = y1 + 'px';
        g.style.width = Math.abs(x2 - x1) + 'px';
        g.style.height = '1px';
      } else {
        g.style.left = x1 + 'px';
        g.style.top = Math.min(y1, y2) + 'px';
        g.style.width = '1px';
        g.style.height = Math.abs(y2 - y1) + 'px';
      }
      document.body.appendChild(g);
      guideEls.push(g);
    }

    function collectSnapCandidates(el) {
      var doc = el.ownerDocument;
      if (!doc || !doc.body) return [];
      var out = [];
      // Siblings at the same parent level — typical Figma snap scope.
      var parent = el.parentElement;
      if (parent) {
        for (var i = 0; i < parent.children.length; i++) {
          var c = parent.children[i];
          if (c === el) continue;
          out.push(c.getBoundingClientRect());
        }
      }
      // Also include the iframe viewport edges so you can snap to the
      // board's own 0 / width / height edges.
      var iframeRect = null;
      try { iframeRect = el.ownerDocument.defaultView.frameElement.getBoundingClientRect(); } catch (_) {}
      if (iframeRect) {
        out.push({ left: iframeRect.left, right: iframeRect.right, top: iframeRect.top, bottom: iframeRect.bottom });
      }
      return out;
    }

    // Given the proposed screen-space rect of the dragged element, return
    // { dx, dy, snapLines } where dx/dy are corrective deltas (in screen px)
    // to land on the nearest snap line, and snapLines is an array of guide
    // segments to draw in viewport coords.
    function computeSnap(el, proposedRect, useGrid) {
      var cands = collectSnapCandidates(el);
      var bestX = { delta: 0, line: null, dist: SNAP_PX + 1 };
      var bestY = { delta: 0, line: null, dist: SNAP_PX + 1 };
      var cxSrc = (proposedRect.left + proposedRect.right) / 2;
      var cySrc = (proposedRect.top + proposedRect.bottom) / 2;
      for (var i = 0; i < cands.length; i++) {
        var r = cands[i];
        var cxR = (r.left + r.right) / 2;
        var cyR = (r.top + r.bottom) / 2;
        var xEdges = [
          { from: proposedRect.left,  to: r.left,  line: { kind: 'x', at: r.left } },
          { from: proposedRect.right, to: r.right, line: { kind: 'x', at: r.right } },
          { from: cxSrc,              to: cxR,     line: { kind: 'x', at: cxR } },
        ];
        var yEdges = [
          { from: proposedRect.top,    to: r.top,    line: { kind: 'y', at: r.top } },
          { from: proposedRect.bottom, to: r.bottom, line: { kind: 'y', at: r.bottom } },
          { from: cySrc,               to: cyR,      line: { kind: 'y', at: cyR } },
        ];
        for (var j = 0; j < xEdges.length; j++) {
          var dx = xEdges[j].to - xEdges[j].from;
          var absDx = Math.abs(dx);
          if (absDx < bestX.dist) { bestX = { delta: dx, line: xEdges[j].line, dist: absDx, neighbor: r }; }
        }
        for (var k = 0; k < yEdges.length; k++) {
          var dy = yEdges[k].to - yEdges[k].from;
          var absDy = Math.abs(dy);
          if (absDy < bestY.dist) { bestY = { delta: dy, line: yEdges[k].line, dist: absDy, neighbor: r }; }
        }
      }
      // Grid fallback when no element snap won out.
      if (useGrid) {
        if (bestX.dist > SNAP_PX) {
          var modL = proposedRect.left % GRID_PX;
          var snapL = modL < GRID_PX / 2 ? -modL : (GRID_PX - modL);
          if (Math.abs(snapL) <= SNAP_PX) bestX = { delta: snapL, line: { kind: 'grid-x' }, dist: Math.abs(snapL) };
        }
        if (bestY.dist > SNAP_PX) {
          var modT = proposedRect.top % GRID_PX;
          var snapT = modT < GRID_PX / 2 ? -modT : (GRID_PX - modT);
          if (Math.abs(snapT) <= SNAP_PX) bestY = { delta: snapT, line: { kind: 'grid-y' }, dist: Math.abs(snapT) };
        }
      }
      return {
        dx: bestX.dist <= SNAP_PX ? bestX.delta : 0,
        dy: bestY.dist <= SNAP_PX ? bestY.delta : 0,
        lineX: bestX.dist <= SNAP_PX ? bestX : null,
        lineY: bestY.dist <= SNAP_PX ? bestY : null,
      };
    }

    function drawSnapGuides(el, finalRect, snap) {
      clearGuides();
      if (snap.lineX && snap.lineX.line && snap.lineX.line.kind === 'x') {
        var y1 = Math.min(finalRect.top, snap.lineX.neighbor ? snap.lineX.neighbor.top : finalRect.top) - 20;
        var y2 = Math.max(finalRect.bottom, snap.lineX.neighbor ? snap.lineX.neighbor.bottom : finalRect.bottom) + 20;
        drawGuide(snap.lineX.line.at, y1, snap.lineX.line.at, y2);
      }
      if (snap.lineY && snap.lineY.line && snap.lineY.line.kind === 'y') {
        var x1 = Math.min(finalRect.left, snap.lineY.neighbor ? snap.lineY.neighbor.left : finalRect.left) - 20;
        var x2 = Math.max(finalRect.right, snap.lineY.neighbor ? snap.lineY.neighbor.right : finalRect.right) + 20;
        drawGuide(x1, snap.lineY.line.at, x2, snap.lineY.line.at);
      }
    }

    // ---- Context menu (right-click) --------------------------------------
    // Mirrors Figma's right-click: Delete / Duplicate / Wrap / Copy / Paste
    // / Bring front / Send back / Go to source. Menu renders in the parent
    // document so it can overflow the iframe bounds. Position is derived
    // from the iframe's own rect + event coords.
    var ctxMenuEl = null;

    function hideContextMenu() {
      if (ctxMenuEl && ctxMenuEl.parentNode) ctxMenuEl.parentNode.removeChild(ctxMenuEl);
      ctxMenuEl = null;
    }
    document.addEventListener('click', function () { hideContextMenu(); }, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideContextMenu(); });

    function showContextMenu(screenX, screenY) {
      hideContextMenu();
      if (!tweakTarget) return;
      ctxMenuEl = document.createElement('div');
      ctxMenuEl.setAttribute('data-bw-overlay', '1');
      ctxMenuEl.style.cssText = 'position:fixed;z-index:200;background:var(--bw-bg-0);' +
        'border:1px solid var(--bw-line);border-radius:var(--bw-r-sm);padding:4px;' +
        'box-shadow:var(--bw-sh-xl);min-width:180px;font-family:var(--bw-font-sans);' +
        'font-size:12px;color:var(--bw-fg);';
      var items = [
        { label: 'Duplicate', shortcut: '⌘D', action: function () { runSourceOp('duplicate').then(function (b) { if (b && b.ok) showToast('Duplicated', 'ok'); }); } },
        { label: 'Delete',    shortcut: '⌫',  danger: true, action: function () { runSourceOp('remove').then(function (b) { if (b && b.ok) showToast('Deleted', 'ok'); }); } },
        null,
        { label: 'Copy style',  action: function () { copyStyleFromTarget(); } },
        { label: 'Paste style', action: function () { pasteStyleToTarget(); } },
        null,
        { label: 'Wrap in <Box>', shortcut: '⌘G', action: function () { runSourceOp('wrap', { wrapperName: 'Box' }).then(function (b) { if (b && b.ok) showToast('Wrapped', 'ok'); }); } },
        null,
        { label: 'Bring to front', action: function () { adjustZIndex(+1); } },
        { label: 'Send to back',   action: function () { adjustZIndex(-1); } },
        null,
        { label: 'Go to source', action: function () { gotoSource(); } },
      ];
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        if (item === null) {
          var sep = document.createElement('div');
          sep.style.cssText = 'height:1px;background:var(--bw-line-subtle);margin:4px 0;';
          ctxMenuEl.appendChild(sep);
          continue;
        }
        (function (it) {
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;' +
            'padding:6px 10px;cursor:pointer;border-radius:4px;';
          if (it.danger) row.style.color = 'var(--bw-danger)';
          var lab = document.createElement('span'); lab.textContent = it.label;
          var sh = document.createElement('span');
          sh.textContent = it.shortcut || '';
          sh.style.cssText = 'color:var(--bw-fg-subtle);font-size:11px;';
          row.appendChild(lab); row.appendChild(sh);
          row.addEventListener('mouseenter', function () { row.style.background = it.danger ? 'var(--bw-danger-soft)' : 'var(--bw-bg-2)'; });
          row.addEventListener('mouseleave', function () { row.style.background = 'transparent'; });
          row.addEventListener('click', function (ev) {
            ev.stopPropagation();
            hideContextMenu();
            try { it.action(); } catch (e) { showToast((e && e.message) || 'error', 'err'); }
          });
          ctxMenuEl.appendChild(row);
        })(item);
      }
      document.body.appendChild(ctxMenuEl);
      // Clamp to viewport.
      var r = ctxMenuEl.getBoundingClientRect();
      var x = screenX;
      var y = screenY;
      if (x + r.width > window.innerWidth) x = window.innerWidth - r.width - 4;
      if (y + r.height > window.innerHeight) y = window.innerHeight - r.height - 4;
      ctxMenuEl.style.left = x + 'px';
      ctxMenuEl.style.top = y + 'px';
    }

    var clipboardStyle = null;
    function copyStyleFromTarget() {
      if (!tweakTarget) return;
      var cs = tweakTarget.element.ownerDocument.defaultView.getComputedStyle(tweakTarget.element);
      clipboardStyle = {};
      for (var i = 0; i < TWEAK_PROPS.length; i++) {
        clipboardStyle[TWEAK_PROPS[i].name] = cs[TWEAK_PROPS[i].name];
      }
      showToast('Style copied', 'ok');
    }
    async function pasteStyleToTarget() {
      if (!tweakTarget || !clipboardStyle) { showToast('Nothing to paste', 'err'); return; }
      // Apply inline + mirror into tweakTarget.current so the panel + Save
      // flow see the change.
      var diff = {};
      for (var k in clipboardStyle) {
        tweakTarget.element.style[k] = clipboardStyle[k];
        tweakTarget.current[k] = clipboardStyle[k];
        diff[k] = clipboardStyle[k];
      }
      renderPanel();
      schedulePanelCommit();
      showToast('Style pasted · press Save to persist', 'ok');
    }

    function adjustZIndex(direction) {
      if (!tweakTarget) return;
      var cs = tweakTarget.element.ownerDocument.defaultView.getComputedStyle(tweakTarget.element);
      var cur = parseInt(cs.zIndex, 10);
      if (isNaN(cur)) cur = 0;
      var next = direction > 0 ? Math.max(cur + 1, 1) : Math.min(cur - 1, -1);
      tweakTarget.element.style.zIndex = String(next);
      tweakTarget.current.zIndex = String(next);
      schedulePanelCommit();
    }

    function gotoSource() {
      if (!tweakTarget || !tweakTarget.info || !tweakTarget.info.loc) {
        showToast('No source location on this element', 'err');
        return;
      }
      // Copy loc to clipboard so the user can feed it to editors / chat.
      try {
        navigator.clipboard.writeText(tweakTarget.info.loc);
        showToast('Copied ' + tweakTarget.info.loc, 'ok');
      } catch (_) { showToast('loc: ' + tweakTarget.info.loc, 'ok'); }
    }

    function attachContextMenu(el) {
      function onCtx(e) {
        if (!tweakTarget || tweakTarget.element !== el) return;
        e.preventDefault();
        e.stopPropagation();
        // Translate iframe-local coords into parent screen coords.
        var iframe = null;
        try { iframe = el.ownerDocument.defaultView.frameElement; } catch (_) {}
        var ifr = iframe ? iframe.getBoundingClientRect() : { left: 0, top: 0 };
        showContextMenu(ifr.left + e.clientX * scale, ifr.top + e.clientY * scale);
      }
      el.addEventListener('contextmenu', onCtx);
      el.__bwCtxCleanup = function () {
        try { el.removeEventListener('contextmenu', onCtx); } catch (_) {}
      };
    }

    // Dblclick on a picked element enters inline text edit mode when the
    // element has no nested markup. Commit fires on Enter/blur; Esc aborts.
    // Reuses the 'replace-text' source-op so the change persists to JSX
    // identically whether driven from here or from chat (MCP tool).
    function attachInlineTextEdit(el) {
      function onDbl(e) {
        if (!tweakTarget || tweakTarget.element !== el) return;
        // Refuse elements with child markup — replace-text would refuse
        // server-side anyway; fail fast with a toast.
        var children = el.children;
        if (children && children.length > 0) {
          showToast('Can only edit text-only elements', 'err');
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        var original = el.innerText;
        var prevCE = el.getAttribute('contenteditable');
        var prevOutline = el.style.outline;
        el.setAttribute('contenteditable', 'true');
        el.style.outline = '2px solid var(--bw-accent, #F0389B)';
        el.focus();
        try {
          var range = el.ownerDocument.createRange();
          range.selectNodeContents(el);
          var sel = el.ownerDocument.defaultView.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        } catch (_) {}

        var committed = false;
        function cleanup() {
          el.removeEventListener('keydown', onKey);
          el.removeEventListener('blur', onBlur);
          if (prevCE === null) el.removeAttribute('contenteditable');
          else el.setAttribute('contenteditable', prevCE);
          el.style.outline = prevOutline;
        }
        function commit() {
          if (committed) return;
          committed = true;
          var next = el.innerText;
          cleanup();
          if (next === original) return;
          if (!tweakTarget || !tweakTarget.info || !tweakTarget.info.board) return;
          var hint = {
            loc: tweakTarget.info.loc || null,
            text: tweakTarget.info.loc ? null : original,
          };
          fetch('/__boardwright/source-op', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              board: tweakTarget.info.board,
              op: 'replace-text',
              hint: hint,
              text: next,
            }),
          })
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (!j || !j.ok) {
                showToast('Text commit failed: ' + (j && j.reason || 'unknown'), 'err');
                // Revert DOM so the canvas matches the source.
                el.innerText = original;
              } else {
                showToast('Text updated', 'ok');
              }
            })
            .catch(function (err) {
              showToast('Network error: ' + err.message, 'err');
              el.innerText = original;
            });
        }
        function abort() {
          if (committed) return;
          committed = true;
          el.innerText = original;
          cleanup();
        }
        function onKey(ev) {
          if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); commit(); el.blur(); }
          else if (ev.key === 'Escape') { ev.preventDefault(); abort(); el.blur(); }
        }
        function onBlur() { commit(); }
        el.addEventListener('keydown', onKey);
        el.addEventListener('blur', onBlur);
      }
      el.addEventListener('dblclick', onDbl);
      el.__bwDblCleanup = function () {
        try { el.removeEventListener('dblclick', onDbl); } catch (_) {}
      };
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
        // Snap against siblings + grid unless Alt is held (bypass).
        if (!e.altKey) {
          var elRect = el.getBoundingClientRect();
          var proposedRect = {
            left:   elRect.left   + (rawDx - (tweakTarget.dx - startDx)) * scale,
            right:  elRect.right  + (rawDx - (tweakTarget.dx - startDx)) * scale,
            top:    elRect.top    + (rawDy - (tweakTarget.dy - startDy)) * scale,
            bottom: elRect.bottom + (rawDy - (tweakTarget.dy - startDy)) * scale,
          };
          var snap = computeSnap(el, proposedRect, true);
          if (snap.dx !== 0) rawDx += snap.dx / scale;
          if (snap.dy !== 0) rawDy += snap.dy / scale;
          var postRect = {
            left:   elRect.left   + (rawDx - (tweakTarget.dx - startDx)) * scale,
            right:  elRect.right  + (rawDx - (tweakTarget.dx - startDx)) * scale,
            top:    elRect.top    + (rawDy - (tweakTarget.dy - startDy)) * scale,
            bottom: elRect.bottom + (rawDy - (tweakTarget.dy - startDy)) * scale,
          };
          drawSnapGuides(el, postRect, snap);
        } else {
          clearGuides();
        }
        tweakTarget.dx = startDx + rawDx;
        tweakTarget.dy = startDy + rawDy;
        applyTransformState();
        syncTranslateInputs();
      }
      function onUp(e) {
        if (!dragging) return;
        dragging = false;
        clearGuides();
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

    // Find the DOM element for a saved element-identity (loc, with optional
    // callerLoc disambiguation for helper/shared components). When multiple
    // DOM nodes share the loc stamp (a .map() or a helper called twice),
    // callerLoc picks the specific instance by walking fiber ancestors for
    // a function-component whose memoizedProps data-bw-loc matches.
    function tryRepickByLoc(board, loc, callerLoc) {
      if (!loc || !board) return false;
      var entry = frameMap[board];
      if (!entry) return false;
      var doc;
      try { doc = entry.iframe.contentDocument; } catch (_) { return false; }
      if (!doc || !doc.body) return false;
      var matches;
      try {
        matches = doc.querySelectorAll('[data-bw-loc="' + String(loc).replace(/"/g, '\\\\"') + '"]');
      } catch (_) { return false; }
      if (!matches || matches.length === 0) return false;
      var target = null;
      if (matches.length === 1 || !callerLoc) {
        target = matches[0];
      } else {
        for (var i = 0; i < matches.length && !target; i++) {
          var el = matches[i];
          var fiberKey = null;
          try {
            var ks = Object.keys(el);
            for (var j = 0; j < ks.length; j++) {
              var kk = ks[j];
              if (kk.indexOf('__reactFiber$') === 0 || kk.indexOf('__reactInternalInstance$') === 0) { fiberKey = kk; break; }
            }
          } catch (_) {}
          if (!fiberKey) continue;
          var fiber = el[fiberKey];
          var steps = 0;
          while (fiber && steps < 64) {
            steps++;
            var props = fiber.memoizedProps || fiber.pendingProps;
            var stamp = props && typeof props === 'object' ? props['data-bw-loc'] : null;
            if (stamp === callerLoc) { target = el; break; }
            fiber = fiber.return;
          }
        }
        if (!target) target = matches[0];
      }
      var win = entry.iframe.contentWindow;
      var info = null;
      try { if (win && win.__bwTweak && typeof win.__bwTweak.extract === 'function') info = win.__bwTweak.extract(target); } catch (_) {}
      if (!info) {
        var meta = doc.querySelector('meta[name="boardwright:board"]');
        var bW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
        var bH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
        info = {
          board: board,
          boardSize: { w: bW, h: bH },
          tag: target.tagName.toLowerCase(),
          id: target.id || null,
          classes: [],
          text: '',
          rect: { x: 0, y: 0, w: 0, h: 0 },
          styles: {},
          html: '',
          loc: loc,
          callerLoc: callerLoc || null,
        };
      }
      onElementPicked({ element: target, info: info });
      return true;
    }

    function tryRepickByText(board, text) {
      if (!text || !board) return false;
      var entry = frameMap[board];
      if (!entry) return false;
      var doc;
      try { doc = entry.iframe.contentDocument; } catch (_) { return false; }
      if (!doc || !doc.body) return false;
      var needle = text.trim().replace(/\\s+/g, ' ');
      // Depth-first scan for an element whose own direct text matches.
      function directText(node) {
        var s = '';
        for (var i = 0; i < node.childNodes.length; i++) {
          var n = node.childNodes[i];
          if (n.nodeType === 3) s += n.textContent;
        }
        return s.replace(/\\s+/g, ' ').trim();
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
      // Route through the same hint builder as style saves: when instance
      // override is on, source ops (delete/duplicate/wrap) operate on the
      // Component JSX at the board call-site, not inside the component
      // definition — otherwise "Delete" would remove the whole Card body
      // and break every instance on every board.
      var _saveHint = buildSaveHint(t);
      var hintText = _saveHint.text;
      var hintLoc = _saveHint.loc;
      try {
        var resp = await fetch('/__boardwright/source-op', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({
            board: t.info.board,
            op: op,
            hint: { text: hintText, loc: hintLoc },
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

    // ---- Command palette (Cmd+K) ----------------------------------------
    // A VSCode-style overlay with fuzzy-filtered actions. Each action is a
    // plain { label, hint, run } record; new verbs land here by appending to
    // COMMANDS. Keyboard-only: Esc closes, ↑/↓ moves, Enter runs.
    var paletteEl = null;
    var paletteInput = null;
    var paletteListEl = null;
    var paletteIndex = 0;
    var paletteFiltered = [];
    function buildCommands() {
      var cmds = [];
      cmds.push({ label: 'Fit all', hint: 'viewport', run: function () { fit(); } });
      cmds.push({ label: 'Zoom in', hint: 'viewport', run: function () { zoomAt(window.innerWidth/2, window.innerHeight/2, 1.2); } });
      cmds.push({ label: 'Zoom out', hint: 'viewport', run: function () { zoomAt(window.innerWidth/2, window.innerHeight/2, 1/1.2); } });
      cmds.push({ label: 'Open Layers', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('layers'); syncPanelState(); } });
      cmds.push({ label: 'Open Components', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('components'); syncPanelState(); } });
      cmds.push({ label: 'Open Variables', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('variables'); syncPanelState(); } });
      cmds.push({ label: 'Open Assets', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('assets'); syncPanelState(); } });
      cmds.push({ label: 'Open Controls', hint: 'panel', run: function () { panel.classList.add('open'); activatePane('controls'); syncPanelState(); } });
      if (tweakTarget) {
        cmds.push({ label: 'Duplicate selection', hint: 'edit', run: function () {
          runSourceOp('duplicate').then(function (b) { if (b && b.ok) showToast('Duplicated', 'ok'); });
        }});
        cmds.push({ label: 'Delete selection', hint: 'edit', run: function () {
          runSourceOp('remove').then(function (b) { if (b && b.ok) showToast('Deleted', 'ok'); });
        }});
        cmds.push({ label: 'Wrap in <Box>', hint: 'edit', run: function () {
          runSourceOp('wrap', { wrapperName: 'Box' }).then(function (b) { if (b && b.ok) showToast('Wrapped', 'ok'); });
        }});
        cmds.push({ label: 'Copy style', hint: 'edit', run: function () { copyStyleFromTarget(); } });
        cmds.push({ label: 'Paste style', hint: 'edit', run: function () { pasteStyleToTarget(); } });
        cmds.push({ label: 'Bring to front', hint: 'order', run: function () { adjustZIndex(+1); } });
        cmds.push({ label: 'Send to back', hint: 'order', run: function () { adjustZIndex(-1); } });
        cmds.push({ label: 'Go to source', hint: 'edit', run: function () { gotoSource(); } });
        if (additionalPicks && additionalPicks.length > 0) {
          cmds.push({ label: 'Align left', hint: 'align', run: function () { alignSelection('left'); } });
          cmds.push({ label: 'Align center', hint: 'align', run: function () { alignSelection('center'); } });
          cmds.push({ label: 'Align right', hint: 'align', run: function () { alignSelection('right'); } });
          cmds.push({ label: 'Align top', hint: 'align', run: function () { alignSelection('top'); } });
          cmds.push({ label: 'Align middle', hint: 'align', run: function () { alignSelection('middle'); } });
          cmds.push({ label: 'Align bottom', hint: 'align', run: function () { alignSelection('bottom'); } });
          cmds.push({ label: 'Distribute horizontally', hint: 'align', run: function () { distributeSelection('horizontal'); } });
          cmds.push({ label: 'Distribute vertically', hint: 'align', run: function () { distributeSelection('vertical'); } });
        }
      }
      return cmds;
    }
    function fuzzyMatch(haystack, needle) {
      if (!needle) return true;
      var h = String(haystack).toLowerCase();
      var n = String(needle).toLowerCase();
      if (h.indexOf(n) !== -1) return true;
      var hi = 0;
      for (var i = 0; i < n.length; i++) {
        var c = n[i];
        var at = h.indexOf(c, hi);
        if (at === -1) return false;
        hi = at + 1;
      }
      return true;
    }
    function renderPaletteList() {
      if (!paletteListEl) return;
      paletteListEl.replaceChildren();
      if (paletteFiltered.length === 0) {
        var empty = document.createElement('div');
        empty.style.cssText = 'padding:10px;color:var(--bw-fg-subtle);font-size:12px;font-style:italic;';
        empty.textContent = 'No commands match';
        paletteListEl.appendChild(empty);
        return;
      }
      for (var i = 0; i < paletteFiltered.length; i++) {
        (function (cmd, idx) {
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;' +
            'padding:6px 10px;cursor:pointer;font-size:13px;' +
            (idx === paletteIndex ? 'background:var(--bw-accent-soft);color:var(--bw-accent);' : 'color:var(--bw-fg);');
          var lab = document.createElement('span');
          lab.textContent = cmd.label;
          var hint = document.createElement('span');
          hint.textContent = cmd.hint || '';
          hint.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);text-transform:uppercase;letter-spacing:0.5px;';
          row.appendChild(lab);
          row.appendChild(hint);
          row.addEventListener('mouseenter', function () {
            paletteIndex = idx;
            renderPaletteList();
          });
          row.addEventListener('mousedown', function (e) {
            e.preventDefault();
            runPaletteItem(idx);
          });
          paletteListEl.appendChild(row);
        })(paletteFiltered[i], i);
      }
    }
    function filterPalette() {
      var all = buildCommands();
      var q = paletteInput ? paletteInput.value : '';
      paletteFiltered = all.filter(function (c) { return fuzzyMatch(c.label + ' ' + (c.hint || ''), q); });
      paletteIndex = 0;
      renderPaletteList();
    }
    function openCommandPalette() {
      if (!paletteEl) {
        paletteEl = document.createElement('div');
        paletteEl.style.cssText = 'position:fixed;inset:0;background:rgba(12,10,8,0.45);z-index:200;' +
          'display:flex;align-items:flex-start;justify-content:center;padding-top:12vh;';
        var box = document.createElement('div');
        box.style.cssText = 'width:min(560px, 90vw);background:var(--bw-bg-1, #fff);border:1px solid var(--bw-line);' +
          'border-radius:10px;box-shadow:0 24px 64px rgba(0,0,0,0.25);overflow:hidden;' +
          'display:flex;flex-direction:column;';
        paletteInput = document.createElement('input');
        paletteInput.type = 'text';
        paletteInput.placeholder = 'Type a command…';
        paletteInput.style.cssText = 'padding:12px 14px;border:0;border-bottom:1px solid var(--bw-line);' +
          'outline:none;font-size:14px;background:transparent;color:var(--bw-fg);';
        box.appendChild(paletteInput);
        paletteListEl = document.createElement('div');
        paletteListEl.style.cssText = 'max-height:50vh;overflow:auto;';
        box.appendChild(paletteListEl);
        paletteEl.appendChild(box);
        paletteEl.addEventListener('mousedown', function (e) {
          if (e.target === paletteEl) closeCommandPalette();
        });
        paletteInput.addEventListener('input', filterPalette);
        paletteInput.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); paletteIndex = Math.min(paletteFiltered.length - 1, paletteIndex + 1); renderPaletteList(); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); paletteIndex = Math.max(0, paletteIndex - 1); renderPaletteList(); }
          else if (e.key === 'Enter') { e.preventDefault(); runPaletteItem(paletteIndex); }
        });
      }
      document.body.appendChild(paletteEl);
      paletteInput.value = '';
      filterPalette();
      paletteInput.focus();
    }
    function closeCommandPalette() {
      if (paletteEl && paletteEl.parentNode) paletteEl.parentNode.removeChild(paletteEl);
    }
    function runPaletteItem(idx) {
      var c = paletteFiltered[idx];
      if (!c) return;
      closeCommandPalette();
      try { c.run(); } catch (err) { showToast('Command failed: ' + (err && err.message || err), 'err'); }
    }

    document.addEventListener('keydown', function (e) {
      var a = document.activeElement;
      var inField = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
      var mod = e.metaKey || e.ctrlKey;

      // --- A — open the Assets panel (no modifier, not in a field)
      if (!inField && !mod && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        var isOpen = panel.classList.contains('open');
        if (isOpen && activePane === 'assets') {
          panel.classList.remove('open');
        } else {
          panel.classList.add('open');
          activatePane('assets');
        }
        syncPanelState();
        return;
      }

      // --- Cmd+K — command palette
      if (mod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        openCommandPalette();
        return;
      }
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
        var numVal = Number(String(current).replace(/[^\\d.-]/g, '')) || propDef.min;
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
      } else if (propDef.kind === 'select') {
        input = document.createElement('select');
        input.style.cssText = 'background:var(--bw-bg-2);color:var(--bw-fg);border:1px solid var(--bw-line);' +
          'border-radius:var(--bw-r-xs);padding:4px 6px;font-size:12px;width:100%;';
        for (var si = 0; si < propDef.options.length; si++) {
          var opt = document.createElement('option');
          opt.value = propDef.options[si];
          opt.textContent = propDef.options[si];
          if (String(current).indexOf(propDef.options[si]) !== -1) opt.selected = true;
          input.appendChild(opt);
        }
        valSpan.textContent = String(current || '');
        input.addEventListener('change', function () {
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

    // ---- Inspector sections (Figma-style grouped panels) ----------------
    // Each collapsible section renders the TWEAK_PROPS rows for its prop
    // list, plus optional extras (token picker button, 4-corner radius
    // split, shadow stack preview). Section open/closed state persists to
    // localStorage so the panel remembers the user's preferred layout.

    function readSectionOpen(id) {
      try {
        var raw = localStorage.getItem('bw:inspector:open:' + id);
        return raw === null ? true : raw === '1';
      } catch (_) { return true; }
    }
    function writeSectionOpen(id, open) {
      try { localStorage.setItem('bw:inspector:open:' + id, open ? '1' : '0'); } catch (_) {}
    }

    function buildInspectorSection(sec, propDefByName) {
      var wrap = document.createElement('div');
      wrap.setAttribute('data-bw-section', sec.id);
      wrap.style.cssText = 'margin-top:12px;border-top:1px solid var(--bw-line-subtle);padding-top:10px;';

      var headerBar = document.createElement('div');
      headerBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;cursor:pointer;user-select:none;padding:2px 0;';
      var titleEl = document.createElement('div');
      titleEl.textContent = sec.title;
      titleEl.style.cssText = 'font-size:10px;letter-spacing:1.4px;text-transform:uppercase;color:var(--bw-fg-muted);font-weight:600;';
      var chevron = document.createElement('span');
      chevron.style.cssText = 'color:var(--bw-fg-subtle);font-size:10px;transition:transform 0.15s;';
      headerBar.appendChild(titleEl);
      headerBar.appendChild(chevron);
      wrap.appendChild(headerBar);

      var body = document.createElement('div');
      body.style.cssText = 'margin-top:6px;';
      wrap.appendChild(body);

      var open = readSectionOpen(sec.id);
      function applyOpen() {
        body.style.display = open ? '' : 'none';
        chevron.textContent = open ? '▾' : '▸';
      }
      applyOpen();
      headerBar.addEventListener('click', function () {
        open = !open;
        writeSectionOpen(sec.id, open);
        applyOpen();
      });

      // Section-specific extras go BEFORE the default rows.
      if (sec.id === 'fill') {
        body.appendChild(buildTokenPickerRow('backgroundColor'));
        body.appendChild(buildGradientBuilder());
      }
      if (sec.id === 'radius') body.appendChild(buildRadiusExtras());
      if (sec.id === 'effects') {
        body.appendChild(buildShadowPresetRow());
        body.appendChild(buildShadowStack());
      }
      if (sec.id === 'autolayout') body.appendChild(buildAutoLayoutExtras());

      for (var i = 0; i < sec.props.length; i++) {
        var pd = propDefByName[sec.props[i]];
        if (!pd) continue;
        // Radius section handles borderRadius itself via the extras widget;
        // show the uniform slider too but skip per-corner rows (they're in
        // extras).
        body.appendChild(buildTweakRow(pd));
      }
      return wrap;
    }

    // Quick token-swatch picker: reads window.TOKENS from the iframe doc so
    // the user can slap a brand-approved color onto the selected element in
    // one click. Uses the FIRST color.* token set found.
    function buildTokenPickerRow(propName) {
      var row = makeEl('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 10px;';
      var label = makeEl('div');
      label.textContent = 'Tokens';
      label.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);width:100%;margin-bottom:4px;letter-spacing:0.5px;';
      row.appendChild(label);

      var tokens = readTokenColors();
      if (!tokens.length) {
        var empty = makeEl('div');
        empty.style.cssText = 'font-size:11px;color:var(--bw-fg-subtle);font-style:italic;';
        empty.textContent = '(no color tokens in tokens.json)';
        row.appendChild(empty);
        return row;
      }
      for (var i = 0; i < tokens.length; i++) {
        (function (tok) {
          var sw = document.createElement('button');
          sw.title = tok.key + ' · ' + tok.value;
          sw.style.cssText = 'width:22px;height:22px;border-radius:4px;border:1px solid var(--bw-line);' +
            'cursor:pointer;padding:0;background:' + tok.value + ';';
          sw.addEventListener('click', function () {
            if (!tweakTarget) return;
            tweakTarget.element.style[propName] = tok.value;
            tweakTarget.current[propName] = tok.value;
            renderPanel();
            schedulePanelCommit();
          });
          row.appendChild(sw);
        })(tokens[i]);
      }
      return row;
    }

    function readTokenColors() {
      var out = [];
      try {
        if (!tweakTarget) return out;
        var win = tweakTarget.element.ownerDocument.defaultView;
        var t = win && win.TOKENS;
        if (!t) return out;
        function walk(obj, prefix) {
          for (var k in obj) {
            var v = obj[k];
            var key = prefix ? prefix + '.' + k : k;
            if (typeof v === 'string' && /^(#|rgb|hsl)/i.test(v)) {
              out.push({ key: key, value: v });
            } else if (v && typeof v === 'object') {
              walk(v, key);
            }
          }
        }
        walk(t, '');
      } catch (_) {}
      return out.slice(0, 32);  // clamp to a reasonable grid
    }

    // 4-corner radius splitter. The uniform slider is below (from the
    // default row loop); this extras strip lets the user dial each corner
    // individually. Toggling "mix" on merges them back into a single
    // borderRadius shorthand.
    function buildRadiusExtras() {
      var row = makeEl('div');
      row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:8px;';
      var corners = [
        { key: 'borderTopLeftRadius',     label: 'TL' },
        { key: 'borderTopRightRadius',    label: 'TR' },
        { key: 'borderBottomLeftRadius',  label: 'BL' },
        { key: 'borderBottomRightRadius', label: 'BR' },
      ];
      for (var i = 0; i < corners.length; i++) {
        (function (c) {
          var cell = makeEl('div');
          cell.style.cssText = 'display:flex;align-items:center;gap:4px;';
          var lab = makeEl('span');
          lab.textContent = c.label;
          lab.style.cssText = 'font-size:9px;color:var(--bw-fg-subtle);font-family:var(--bw-font-mono);width:18px;';
          cell.appendChild(lab);
          var input = document.createElement('input');
          input.type = 'number';
          input.min = '0';
          input.max = '200';
          input.step = '1';
          var cur = tweakTarget.current[c.key] || '';
          var num = parseFloat(String(cur).replace(/[^\\d.-]/g, ''));
          input.value = isNaN(num) ? '' : String(num);
          input.style.cssText = 'width:100%;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
            'border-radius:var(--bw-r-xs);padding:2px 4px;font-size:11px;color:var(--bw-fg);';
          input.addEventListener('input', function () {
            if (!tweakTarget) return;
            var v = input.value === '' ? '' : (Number(input.value) + 'px');
            tweakTarget.element.style[c.key] = v;
            tweakTarget.current[c.key] = v;
          });
          cell.appendChild(input);
          row.appendChild(cell);
        })(corners[i]);
      }
      return row;
    }

    // Shadow preset strip. Writes to boxShadow directly; the user can still
    // type a custom value in the Effects text row below.
    function buildShadowPresetRow() {
      var row = makeEl('div');
      row.style.cssText = 'display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;';
      var presets = [
        { label: 'None', value: 'none' },
        { label: 'Sm',   value: '0 1px 2px rgba(12,10,8,0.08)' },
        { label: 'Md',   value: '0 4px 12px rgba(12,10,8,0.12)' },
        { label: 'Lg',   value: '0 12px 32px rgba(12,10,8,0.18)' },
        { label: 'Xl',   value: '0 24px 64px rgba(12,10,8,0.24)' },
      ];
      for (var i = 0; i < presets.length; i++) {
        (function (p) {
          var b = document.createElement('button');
          b.textContent = p.label;
          b.style.cssText = 'flex:1;min-width:40px;padding:4px 6px;background:var(--bw-bg-2);' +
            'border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);cursor:pointer;' +
            'font-size:11px;color:var(--bw-fg);';
          b.addEventListener('click', function () {
            if (!tweakTarget) return;
            tweakTarget.element.style.boxShadow = p.value;
            tweakTarget.current.boxShadow = p.value;
            renderPanel();
            schedulePanelCommit();
          });
          row.appendChild(b);
        })(presets[i]);
      }
      return row;
    }

    // Linear-gradient builder with two color stops and an angle slider.
    // Writes the result into the "background" shorthand (not backgroundColor)
    // so it cleanly overrides a plain fill; "Clear" removes it. Keeps the
    // on-screen state in a tiny parse/compose loop since tweakTarget.current
    // mirrors that key for undo/commit.
    function parseLinearGradient(bg) {
      var s = String(bg || '').trim();
      var m = s.match(/^linear-gradient\\s*\\(\\s*([^,]+),\\s*([^,]+(?:\\([^)]*\\))?[^,]*)\\s*,\\s*([^)]+?)\\s*\\)$/i);
      if (!m) return null;
      var angle = parseFloat(m[1]) || 0;
      return { angle: angle, c1: m[2].trim(), c2: m[3].trim() };
    }
    function composeLinearGradient(angle, c1, c2) {
      return 'linear-gradient(' + angle + 'deg, ' + c1 + ', ' + c2 + ')';
    }
    function buildGradientBuilder() {
      var wrap = makeEl('div');
      wrap.style.cssText = 'display:grid;grid-template-columns:auto 1fr;gap:6px;align-items:center;margin:4px 0 10px;padding:6px;border:1px dashed var(--bw-line);border-radius:var(--bw-r-xs);';
      var title = makeEl('div');
      title.textContent = 'Gradient';
      title.style.cssText = 'grid-column:1 / -1;font-size:10px;color:var(--bw-fg-subtle);letter-spacing:0.5px;text-transform:uppercase;';
      wrap.appendChild(title);

      var parsed = tweakTarget ? parseLinearGradient(tweakTarget.current.background) : null;
      var angle = parsed ? parsed.angle : 180;
      var c1 = parsed ? parsed.c1 : '#ffffff';
      var c2 = parsed ? parsed.c2 : '#000000';

      function apply() {
        if (!tweakTarget) return;
        var bg = composeLinearGradient(angle, c1, c2);
        tweakTarget.element.style.background = bg;
        tweakTarget.current.background = bg;
        schedulePanelCommit();
      }
      function clear() {
        if (!tweakTarget) return;
        tweakTarget.element.style.background = '';
        tweakTarget.current.background = '';
        renderPanel();
        schedulePanelCommit();
      }

      function swatchInput(initial, onChange) {
        var i = document.createElement('input');
        i.type = 'color';
        try { i.value = initial && initial.charAt(0) === '#' ? initial : '#ffffff'; } catch (_) {}
        i.style.cssText = 'width:100%;height:22px;border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);background:transparent;cursor:pointer;';
        i.addEventListener('input', function () { onChange(i.value); });
        return i;
      }

      var lab1 = makeEl('span'); lab1.textContent = 'From'; lab1.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);';
      var in1 = swatchInput(c1, function (v) { c1 = v; apply(); });
      wrap.appendChild(lab1); wrap.appendChild(in1);

      var lab2 = makeEl('span'); lab2.textContent = 'To'; lab2.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);';
      var in2 = swatchInput(c2, function (v) { c2 = v; apply(); });
      wrap.appendChild(lab2); wrap.appendChild(in2);

      var labA = makeEl('span'); labA.textContent = 'Angle'; labA.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);';
      var sl = document.createElement('input');
      sl.type = 'range'; sl.min = '0'; sl.max = '360'; sl.step = '1'; sl.value = String(angle);
      sl.style.cssText = 'width:100%;';
      sl.addEventListener('input', function () { angle = Number(sl.value); apply(); });
      wrap.appendChild(labA); wrap.appendChild(sl);

      var actions = makeEl('div');
      actions.style.cssText = 'grid-column:1 / -1;display:flex;gap:4px;margin-top:4px;';
      function btn(label, fn) {
        var b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'flex:1;padding:4px;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
          'border-radius:var(--bw-r-xs);cursor:pointer;font-size:11px;color:var(--bw-fg);';
        b.addEventListener('click', fn);
        return b;
      }
      actions.appendChild(btn('Apply', apply));
      actions.appendChild(btn('Clear', clear));
      wrap.appendChild(actions);
      return wrap;
    }

    // Shadow-stack editor. boxShadow accepts comma-separated layers; we parse
    // them into rows (x/y/blur/spread/color) and recompose on edit. Add
    // button pushes a new "0 4px 12px rgba(0,0,0,0.1)" layer; per-row × drops.
    function parseShadowStack(raw) {
      var s = String(raw || '').trim();
      if (!s || s === 'none') return [];
      // Split on top-level commas — shadow values rarely contain parens with
      // commas (rgba is the only common one). Simplest robust approach: walk
      // with a paren counter.
      var parts = [];
      var depth = 0, buf = '';
      for (var i = 0; i < s.length; i++) {
        var c = s[i];
        if (c === '(') depth++;
        else if (c === ')') depth--;
        if (c === ',' && depth === 0) { parts.push(buf.trim()); buf = ''; continue; }
        buf += c;
      }
      if (buf.trim()) parts.push(buf.trim());
      return parts.map(function (p) {
        var tokens = p.split(/\\s+/);
        var color = '';
        // The color can be anywhere; if a token starts with rgb/hsl/hash, treat it as color.
        for (var j = 0; j < tokens.length; j++) {
          if (/^(rgb|hsl|#)/i.test(tokens[j])) { color = tokens[j]; tokens.splice(j, 1); break; }
        }
        return {
          x: tokens[0] || '0px',
          y: tokens[1] || '0px',
          blur: tokens[2] || '0px',
          spread: tokens[3] || '0px',
          color: color || 'rgba(0,0,0,0.1)',
        };
      });
    }
    function composeShadowStack(layers) {
      if (!layers.length) return '';
      return layers.map(function (l) {
        return [l.x, l.y, l.blur, l.spread, l.color].join(' ');
      }).join(', ');
    }
    function buildShadowStack() {
      var wrap = makeEl('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;margin:4px 0 10px;';
      var layers = tweakTarget ? parseShadowStack(tweakTarget.current.boxShadow) : [];

      function commit() {
        if (!tweakTarget) return;
        var v = composeShadowStack(layers) || 'none';
        tweakTarget.element.style.boxShadow = v;
        tweakTarget.current.boxShadow = v;
        schedulePanelCommit();
      }

      function row(idx) {
        var r = makeEl('div');
        r.style.cssText = 'display:grid;grid-template-columns:repeat(5, 1fr) auto;gap:3px;align-items:center;';
        function numInput(key, title) {
          var el = document.createElement('input');
          el.type = 'text';
          el.title = title;
          el.value = layers[idx][key];
          el.style.cssText = 'width:100%;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
            'border-radius:var(--bw-r-xs);padding:2px 3px;font-size:10px;color:var(--bw-fg);font-family:var(--bw-font-mono);';
          el.addEventListener('input', function () {
            layers[idx][key] = el.value;
            commit();
          });
          return el;
        }
        r.appendChild(numInput('x', 'x'));
        r.appendChild(numInput('y', 'y'));
        r.appendChild(numInput('blur', 'blur'));
        r.appendChild(numInput('spread', 'spread'));
        var cEl = document.createElement('input');
        cEl.type = 'text';
        cEl.value = layers[idx].color;
        cEl.title = 'color';
        cEl.style.cssText = 'width:100%;background:var(--bw-bg-2);border:1px solid var(--bw-line);' +
          'border-radius:var(--bw-r-xs);padding:2px 3px;font-size:10px;color:var(--bw-fg);font-family:var(--bw-font-mono);';
        cEl.addEventListener('input', function () {
          layers[idx].color = cEl.value;
          commit();
        });
        r.appendChild(cEl);
        var del = document.createElement('button');
        del.textContent = '×';
        del.title = 'Remove layer';
        del.style.cssText = 'width:20px;height:20px;padding:0;background:var(--bw-bg-2);' +
          'border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);cursor:pointer;color:var(--bw-fg-muted);';
        del.addEventListener('click', function () {
          layers.splice(idx, 1);
          renderPanel();
          commit();
        });
        r.appendChild(del);
        return r;
      }

      for (var i = 0; i < layers.length; i++) wrap.appendChild(row(i));

      var addBtn = document.createElement('button');
      addBtn.textContent = '+ Add shadow';
      addBtn.style.cssText = 'padding:4px;background:var(--bw-bg-2);border:1px dashed var(--bw-line);' +
        'border-radius:var(--bw-r-xs);cursor:pointer;font-size:11px;color:var(--bw-fg-muted);';
      addBtn.addEventListener('click', function () {
        layers.push({ x: '0px', y: '4px', blur: '12px', spread: '0px', color: 'rgba(0,0,0,0.1)' });
        renderPanel();
        commit();
      });
      wrap.appendChild(addBtn);
      return wrap;
    }

    // One-click auto-layout toggle + direction icons. The display toggle
    // flips between 'flex' and empty ('' = unset) so the user can opt in
    // to flow layout without wrestling with the select underneath; the
    // direction icons mirror Figma's horizontal/vertical chips.
    function buildAutoLayoutExtras() {
      var row = makeEl('div');
      row.style.cssText = 'display:flex;gap:4px;margin-bottom:8px;flex-wrap:wrap;align-items:center;';

      function chip(label, title, onClick) {
        var b = document.createElement('button');
        b.textContent = label;
        b.title = title;
        b.style.cssText = 'flex:1;min-width:40px;padding:4px 6px;background:var(--bw-bg-2);' +
          'border:1px solid var(--bw-line);border-radius:var(--bw-r-xs);cursor:pointer;' +
          'font-size:12px;color:var(--bw-fg);font-family:var(--bw-font-mono);';
        b.addEventListener('click', onClick);
        return b;
      }

      function applyStyle(patch) {
        if (!tweakTarget) return;
        for (var k in patch) {
          tweakTarget.element.style[k] = patch[k];
          tweakTarget.current[k] = patch[k];
        }
        renderPanel();
        schedulePanelCommit();
      }

      row.appendChild(chip('Flex', 'Toggle display:flex', function () {
        if (!tweakTarget) return;
        var cur = tweakTarget.current.display || '';
        applyStyle({ display: (cur === 'flex' || cur === 'inline-flex') ? '' : 'flex' });
      }));
      row.appendChild(chip('→', 'flex-direction: row',    function () { applyStyle({ display: 'flex', flexDirection: 'row' }); }));
      row.appendChild(chip('↓', 'flex-direction: column', function () { applyStyle({ display: 'flex', flexDirection: 'column' }); }));
      row.appendChild(chip('⇔', 'justify-content: space-between', function () { applyStyle({ display: 'flex', justifyContent: 'space-between' }); }));
      row.appendChild(chip('⊙', 'center (both)', function () { applyStyle({ display: 'flex', justifyContent: 'center', alignItems: 'center' }); }));
      return row;
    }

    // ---- Align / Distribute toolbar -------------------------------------
    // Surfaces when there's a primary + at least one secondary pick. Uses
    // the existing batch patch endpoint: builds a patches array where each
    // selection gets a style delta (transform: translate(...) relative to
    // its own origin) to align or distribute its gizmo rect.
    var alignToolbar = null;

    function rectsForSelection() {
      if (!tweakTarget) return [];
      var out = [];
      var pRect = tweakTarget.element.getBoundingClientRect();
      out.push({ pick: tweakTarget, rect: pRect, primary: true });
      for (var i = 0; i < additionalPicks.length; i++) {
        var ap = additionalPicks[i];
        out.push({ pick: ap, rect: ap.element.getBoundingClientRect(), primary: false });
      }
      return out;
    }

    function applyAlignDelta(entries, deltas) {
      // Build a batch patch: each selection gets a fresh transform that
      // nudges by the delta relative to its existing translate.
      var patches = [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var el = e.pick.element;
        var cs = el.ownerDocument.defaultView.getComputedStyle(el);
        var parsed = parseTransform(cs.transform);
        var nx = parsed.tx + deltas[i].dx;
        var ny = parsed.ty + deltas[i].dy;
        var newT = composeTransform(nx, ny, parsed.rot, parsed.sx, parsed.sy, parsed.rest);
        el.style.transform = newT;
        // Mirror into tweakTarget/additionalPicks so undo snapshot holds.
        if (e.primary && tweakTarget) {
          tweakTarget.current.transform = newT;
          tweakTarget.dx = parsed.tx - tweakTarget.baseTx + deltas[i].dx;
          tweakTarget.dy = parsed.ty - tweakTarget.baseTy + deltas[i].dy;
        }
        patches.push({
          hint: buildSaveHint(e.pick),
          styles: { transform: newT },
          instanceKey: buildInstanceKey(e.pick),
        });
      }
      return patches;
    }

    async function commitAlignPatches(patches, label) {
      if (!tweakTarget) return;
      var resp;
      try {
        resp = await fetch('/__boardwright/patch-style', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ board: tweakTarget.info.board, patches: patches }),
        });
        var body = await resp.json();
        if (body && body.ok) showToast('✓ ' + label + ' · ' + body.file, 'ok');
        else showToast(body && body.reason || (label + ' failed'), 'err');
      } catch (e) {
        showToast((e && e.message) || 'network error', 'err');
      }
    }

    function alignSelection(mode) {
      var entries = rectsForSelection();
      if (entries.length < 2) { showToast('Shift-click a second element first', 'err'); return; }
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (var i = 0; i < entries.length; i++) {
        var r = entries[i].rect;
        if (r.left < minX) minX = r.left;
        if (r.right > maxX) maxX = r.right;
        if (r.top < minY) minY = r.top;
        if (r.bottom > maxY) maxY = r.bottom;
      }
      var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      var deltas = entries.map(function (e) {
        var r = e.rect;
        var erX = (r.left + r.right) / 2;
        var erY = (r.top + r.bottom) / 2;
        if (mode === 'left')   return { dx: minX - r.left,  dy: 0 };
        if (mode === 'right')  return { dx: maxX - r.right, dy: 0 };
        if (mode === 'center') return { dx: cx - erX,       dy: 0 };
        if (mode === 'top')    return { dx: 0, dy: minY - r.top };
        if (mode === 'bottom') return { dx: 0, dy: maxY - r.bottom };
        if (mode === 'middle') return { dx: 0, dy: cy - erY };
        return { dx: 0, dy: 0 };
      });
      // Account for zoom/scale: rect deltas are in screen pixels; transform
      // translate is in element-local pixels. The board frame is drawn with
      // the viewport's scale, so a screen px = scale × element px.
      for (var j = 0; j < deltas.length; j++) {
        deltas[j].dx = deltas[j].dx / scale;
        deltas[j].dy = deltas[j].dy / scale;
      }
      var patches = applyAlignDelta(entries, deltas);
      commitAlignPatches(patches, 'align ' + mode);
      applyTransformState();
    }

    function distributeSelection(axis) {
      var entries = rectsForSelection();
      if (entries.length < 3) { showToast('Distribute needs 3+ elements', 'err'); return; }
      var key = axis === 'h' ? 'left' : 'top';
      var sideKey = axis === 'h' ? 'right' : 'bottom';
      entries.sort(function (a, b) { return a.rect[key] - b.rect[key]; });
      var first = entries[0].rect[key];
      var last = entries[entries.length - 1].rect[sideKey];
      var totalGap = last - first;
      var widthSum = 0;
      for (var i = 0; i < entries.length; i++) {
        widthSum += (entries[i].rect[sideKey] - entries[i].rect[key]);
      }
      var gap = (totalGap - widthSum) / (entries.length - 1);
      var cursor = first;
      var deltas = [];
      for (var k = 0; k < entries.length; k++) {
        var r = entries[k].rect;
        var w = r[sideKey] - r[key];
        var target = cursor;
        var d = target - r[key];
        if (axis === 'h') deltas.push({ dx: d / scale, dy: 0 });
        else deltas.push({ dx: 0, dy: d / scale });
        cursor += w + gap;
      }
      // Re-map deltas into the ORIGINAL entries order (they were sorted).
      // We sorted in-place, so entries[] now matches deltas[]; rebuild a
      // parallel array indexed by the original primary-first order.
      var patches = applyAlignDelta(entries, deltas);
      commitAlignPatches(patches, 'distribute ' + (axis === 'h' ? 'horizontal' : 'vertical'));
      applyTransformState();
    }

    function ensureAlignToolbar() {
      if (alignToolbar) return alignToolbar;
      alignToolbar = document.createElement('div');
      alignToolbar.id = 'bw-align-toolbar';
      alignToolbar.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);' +
        'display:flex;gap:4px;padding:4px 6px;background:var(--bw-bg-0);border:1px solid var(--bw-line);' +
        'border-radius:var(--bw-r-md);box-shadow:var(--bw-sh-md);z-index:70;font-size:11px;' +
        'font-family:var(--bw-font-sans);color:var(--bw-fg);';
      var groups = [
        [{ mode: 'left', label: '⬅', title: 'Align left' },
         { mode: 'center', label: '↔', title: 'Align horizontal center' },
         { mode: 'right', label: '➡', title: 'Align right' }],
        [{ mode: 'top', label: '⬆', title: 'Align top' },
         { mode: 'middle', label: '↕', title: 'Align vertical middle' },
         { mode: 'bottom', label: '⬇', title: 'Align bottom' }],
        [{ mode: 'dist-h', label: '⇹', title: 'Distribute horizontally' },
         { mode: 'dist-v', label: '⇳', title: 'Distribute vertically' }],
      ];
      for (var gi = 0; gi < groups.length; gi++) {
        if (gi > 0) {
          var sep = document.createElement('div');
          sep.style.cssText = 'width:1px;background:var(--bw-line);margin:2px 2px;';
          alignToolbar.appendChild(sep);
        }
        for (var bi = 0; bi < groups[gi].length; bi++) {
          (function (cfg) {
            var b = document.createElement('button');
            b.textContent = cfg.label;
            b.title = cfg.title;
            b.style.cssText = 'padding:4px 8px;background:transparent;border:0;cursor:pointer;' +
              'font-size:13px;line-height:1;color:var(--bw-fg);border-radius:var(--bw-r-xs);';
            b.addEventListener('mouseenter', function () { b.style.background = 'var(--bw-bg-2)'; });
            b.addEventListener('mouseleave', function () { b.style.background = 'transparent'; });
            b.addEventListener('click', function () {
              if (cfg.mode === 'dist-h') distributeSelection('h');
              else if (cfg.mode === 'dist-v') distributeSelection('v');
              else alignSelection(cfg.mode);
            });
            alignToolbar.appendChild(b);
          })(groups[gi][bi]);
        }
      }
      document.body.appendChild(alignToolbar);
      return alignToolbar;
    }
    function updateAlignToolbarVisibility() {
      var show = !!tweakTarget && additionalPicks.length >= 1;
      if (show) {
        ensureAlignToolbar().style.display = 'flex';
      } else if (alignToolbar) {
        alignToolbar.style.display = 'none';
      }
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

    // Build a style-save hint for a pick. Routing depends on which
    // override flavor applies (checked in this order):
    //   (a) repeated-instance override — pick is one of N DOM copies of
    //       a keyed JSX tag. We patch the keyed tag's own loc and let
    //       the server write a key-conditional spread. The clicked
    //       DOM node may be a descendant (e.g. a Text inside a Card),
    //       so we use info.instanceLoc (the loc of the keyed ancestor)
    //       not info.loc (the clicked element's own stamp).
    //   (b) shared-component override — pick lives inside a component
    //       file. Patch at info.callerLoc (the <Component /> call in
    //       the board entry) so only this usage picks up the style.
    //   (c) default — just the element's own loc/text.
    // Text is cleared in (a)/(b) because targeting a JSX call-site via
    // text-match would match the wrong element.
    function buildSaveHint(pick) {
      if (!pick || !pick.info) return { text: null, loc: null };
      if (pick.overrideInstance) {
        if (pick.info.repeatedInstance && pick.info.instanceKey != null && pick.info.instanceLoc) {
          return { text: null, loc: pick.info.instanceLoc };
        }
        if (pick.info.callerLoc) {
          return { text: null, loc: pick.info.callerLoc };
        }
      }
      return {
        text: getSaveHintText(pick.element, pick.info.text),
        loc: pick.info.loc || null,
      };
    }
    // Return the instanceKey the save should be keyed on, if any. Fires
    // only when override is on AND the pick is a repeated instance AND
    // we found both a fiber.key and its owner-tag loc.
    function buildInstanceKey(pick) {
      if (!pick || !pick.info) return null;
      if (!pick.overrideInstance) return null;
      if (!pick.info.repeatedInstance) return null;
      if (!pick.info.instanceLoc) return null;
      var k = pick.info.instanceKey;
      if (k == null || k === '') return null;
      return k;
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

    // ---- Layers tree pane -----------------------------------------------
    // Figma-style hierarchical tree of the currently focused board (or all
    // boards if no primary pick). Each row maps to a real DOM node; click
    // selects it via onElementPicked, drag-reorders via the "move" source
    // op. Skipped tags: <script>, <style>, text-only leaves (rendered
    // inline on the parent row).
    // Exclude structural/meta tags AND svg internals — the latter aren't
    // user-manipulable at the layers level and balloon the tree into
    // thousands of rows on imported boards.
    var LAYER_SKIP = /^(script|style|meta|link|head|title|path|polygon|polyline|circle|ellipse|rect|line|defs|clippath|mask|use|stop|lineargradient|radialgradient|pattern|filter|fegaussianblur|feblend|feoffset|fecolormatrix|desc)$/i;
    // Maximum visual indent in the layer pane. Deeper nesting still renders
    // but stops pushing right — prevents 40-deep DOM trees from blowing out
    // the 340px panel with a 400px padding-left.
    var LAYER_MAX_INDENT = 14;
    // Max rows per board. Imported web pages can easily have 2000+ nodes;
    // beyond this we truncate and show a "+N more" hint.
    var LAYER_MAX_ROWS_PER_BOARD = 400;

    function layerText(node) {
      var s = '';
      for (var i = 0; i < node.childNodes.length; i++) {
        var n = node.childNodes[i];
        if (n.nodeType === 3) s += n.textContent;
      }
      s = s.replace(/\\s+/g, ' ').trim();
      return s.length > 32 ? s.slice(0, 30) + '…' : s;
    }

    // True when an element is a "meaningful" layer: has a source stamp, a
    // semantic tag, visible text, or multiple children. Plain wrapper divs
    // with a single child and no loc/text collapse away.
    function isInterestingLayer(el) {
      if (el.getAttribute('data-bw-loc')) return true;
      var tag = el.tagName.toLowerCase();
      if (/^(h[1-6]|button|a|img|input|textarea|select|label|p|span|li|article|section|header|footer|nav|main|aside|svg)$/.test(tag)) return true;
      if (layerText(el)) return true;
      if (el.children.length > 1) return true;
      return false;
    }

    function renderLayersPane() {
      if (!paneLayersEl) return;
      paneLayersEl.replaceChildren();
      // Expose after first call so external bootstrap code (leftrail mount)
      // can trigger an initial render once it DOM-moves the pane.
      try { if (!window.__bwRenderLayers) window.__bwRenderLayers = renderLayersPane; } catch (_) {}
      var boards = [];
      // If a primary is picked, prioritize its board at the top but still
      // include all boards so the user can reach siblings.
      if (tweakTarget && tweakTarget.info && tweakTarget.info.board) {
        boards.push(tweakTarget.info.board);
      }
      for (var nm in frameMap) {
        if (boards.indexOf(nm) === -1) boards.push(nm);
      }
      if (boards.length === 0) {
        var none = makeEl('div', 'bw-layer-empty');
        none.textContent = 'No boards loaded yet.';
        paneLayersEl.appendChild(none);
        return;
      }
      for (var bi = 0; bi < boards.length; bi++) {
        var boardName = boards[bi];
        var header = makeEl('div', 'bw-layer-board');
        header.textContent = boardName;
        paneLayersEl.appendChild(header);
        var entry = frameMap[boardName];
        if (!entry) continue;
        var doc;
        try { doc = entry.iframe.contentDocument; } catch (_) { doc = null; }
        if (!doc || !doc.getElementById) {
          var warn = makeEl('div', 'bw-layer-empty');
          warn.textContent = '(iframe not ready)';
          paneLayersEl.appendChild(warn);
          continue;
        }
        var root = doc.getElementById('root') || doc.body;
        if (!root) continue;
        var ctx = { rows: 0 };
        renderLayerNodes(root, 0, boardName, paneLayersEl, ctx);
        if (ctx.rows >= LAYER_MAX_ROWS_PER_BOARD) {
          var more = makeEl('div', 'bw-layer-more');
          more.textContent = '… more than ' + LAYER_MAX_ROWS_PER_BOARD + ' nodes — use selection or Components panel to dig deeper.';
          paneLayersEl.appendChild(more);
        }
      }
    }

    function renderLayerNodes(node, depth, boardName, host, ctx) {
      // Skip over wrapper chains: <div>→<div>→<div> where each has exactly
      // one child and no own text & no loc. Pick the nearest interesting
      // descendant so the tree stays shallow and legible. Depth still bumps
      // once per visible row so the picked element renders at the right
      // indent relative to its siblings.
      for (var i = 0; i < node.children.length; i++) {
        if (ctx.rows >= LAYER_MAX_ROWS_PER_BOARD) return;
        var raw = node.children[i];
        if (LAYER_SKIP.test(raw.tagName)) continue;
        var child = raw;
        // Collapse a single-child non-interesting wrapper chain (max 8 hops
        // to avoid a pathological infinite loop).
        var collapsed = 0;
        while (
          collapsed < 8 &&
          child.children.length === 1 &&
          !isInterestingLayer(child)
        ) {
          child = child.children[0];
          collapsed++;
          if (LAYER_SKIP.test(child.tagName)) break;
        }
        if (LAYER_SKIP.test(child.tagName)) continue;
        (function (el) {
          ctx.rows += 1;
          var row = document.createElement('div');
          row.className = 'bw-layer-row';
          var loc = el.getAttribute('data-bw-loc');
          // Rows without a loc can't be patched or reordered — dim them so
          // the user knows they're structural only.
          if (!loc) row.classList.add('bw-layer-dimmed');
          // Indent as a rendered prefix rather than padding-left so it's
          // hard-capped and never overflows the panel width.
          var visualDepth = Math.min(depth, LAYER_MAX_INDENT);
          var overflow = depth - visualDepth;
          var indent = document.createElement('span');
          indent.className = 'bw-layer-indent';
          var pad = '';
          for (var k = 0; k < visualDepth; k++) pad += '· ';
          if (overflow > 0) pad += '+' + overflow + ' ';
          indent.textContent = pad;
          row.appendChild(indent);
          var hasChildren = el.children.length > 0;
          var chev = document.createElement('span');
          chev.className = 'bw-layer-chev';
          chev.textContent = hasChildren ? '▸' : ' ';
          row.appendChild(chev);
          var tag = document.createElement('span');
          tag.className = 'bw-layer-tag';
          tag.textContent = el.tagName.toLowerCase();
          row.appendChild(tag);
          var text = layerText(el);
          if (text) {
            var tEl = document.createElement('span');
            tEl.className = 'bw-layer-text';
            tEl.textContent = '"' + text + '"';
            row.appendChild(tEl);
          }
          if (loc) row.setAttribute('data-bw-loc', loc);
          row.setAttribute('data-bw-board', boardName);
          if (tweakTarget && tweakTarget.element === el) row.classList.add('is-selected');

          // Click → select this element.
          row.addEventListener('click', function (e) {
            e.stopPropagation();
            if (!el.ownerDocument) return;
            var meta = el.ownerDocument.querySelector('meta[name="boardwright:board"]');
            var bW = meta ? parseInt(meta.getAttribute('data-width') || '0', 10) : 0;
            var bH = meta ? parseInt(meta.getAttribute('data-height') || '0', 10) : 0;
            onElementPicked({
              element: el,
              info: {
                board: boardName,
                boardSize: { w: bW, h: bH },
                tag: el.tagName.toLowerCase(),
                id: el.id || null,
                classes: el.className ? String(el.className).split(' ').filter(Boolean) : [],
                text: text,
                rect: { x: 0, y: 0, w: 0, h: 0 },
                styles: {},
                html: '',
                loc: loc,
              },
            });
            renderLayersPane();
          });

          // Drag-reorder fires the "move" source op.
          row.draggable = !!loc;
          row.addEventListener('dragstart', function (e) {
            if (!loc) { e.preventDefault(); return; }
            e.dataTransfer.setData('text/x-bw-loc', loc);
            e.dataTransfer.setData('text/x-bw-board', boardName);
            e.dataTransfer.effectAllowed = 'move';
          });
          row.addEventListener('dragover', function (e) {
            if (!loc) return;
            e.preventDefault();
            row.classList.add('is-drag-over');
          });
          row.addEventListener('dragleave', function () {
            row.classList.remove('is-drag-over');
          });
          row.addEventListener('drop', function (e) {
            row.classList.remove('is-drag-over');
            var srcLoc = e.dataTransfer.getData('text/x-bw-loc');
            var srcBoard = e.dataTransfer.getData('text/x-bw-board');
            if (!srcLoc || !loc || srcLoc === loc) return;
            if (srcBoard !== boardName) { showToast('Cross-board move not supported', 'err'); return; }
            // Drop position: above midpoint = before, below = after. Alt
            // modifier = drop-into (child-end).
            var r = row.getBoundingClientRect();
            var mid = r.top + r.height / 2;
            var pos = e.altKey ? 'child-end' : (e.clientY < mid ? 'before' : 'after');
            fetch('/__boardwright/source-op', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                board: boardName,
                op: 'move',
                hint: { loc: srcLoc },
                destHint: { loc: loc },
                position: pos,
              }),
            })
              .then(function (r) { return r.json(); })
              .then(function (body) {
                if (body && body.ok) showToast('Moved', 'ok');
                else showToast((body && body.reason) || 'move failed', 'err');
              })
              .catch(function (err) { showToast((err && err.message) || 'network error', 'err'); });
          });

          host.appendChild(row);
          if (hasChildren) renderLayerNodes(el, depth + 1, boardName, host, ctx);
        })(child);
      }
    }

    // Refresh layers pane whenever selection changes so highlight tracks.
    var layersRefreshTimer = 0;
    function scheduleLayersRefresh() {
      if (layersRefreshTimer) clearTimeout(layersRefreshTimer);
      layersRefreshTimer = setTimeout(function () {
        layersRefreshTimer = 0;
        renderLayersPane();
      }, 80);
    }

    // ---- Components pane ------------------------------------------------
    // Lists components/*.jsx from the scaffold and inserts them into the
    // current selection (after, by default; Alt-drop = child-end). Requires
    // an active selection; prompts the user otherwise.
    var componentsCache = null;
    function renderComponentsPane() {
      if (!paneComponentsEl) return;
      paneComponentsEl.replaceChildren();
      var load = componentsCache
        ? Promise.resolve(componentsCache)
        : fetch('/__boardwright/components.json').then(function (r) { return r.json(); }).then(function (j) {
            componentsCache = (j && j.components) || [];
            return componentsCache;
          });
      var loading = document.createElement('div');
      loading.className = 'bw-comp-empty';
      loading.textContent = 'Loading components…';
      paneComponentsEl.appendChild(loading);
      load.then(function (list) {
        paneComponentsEl.replaceChildren();
        if (!list || list.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'bw-comp-empty';
          empty.textContent = 'No components found. Add files under components/*.jsx.';
          paneComponentsEl.appendChild(empty);
          return;
        }
        for (var i = 0; i < list.length; i++) {
          (function (comp) {
            var row = document.createElement('div');
            row.className = 'bw-comp-row';
            row.draggable = true;
            var name = document.createElement('span');
            name.className = 'bw-comp-name';
            name.textContent = '<' + comp.name + ' />';
            var file = document.createElement('span');
            file.className = 'bw-comp-file';
            file.textContent = comp.file;
            row.appendChild(name);
            row.appendChild(file);
            row.addEventListener('click', function () { insertComponentAtSelection(comp, 'after'); });
            row.addEventListener('dragstart', function (e) {
              e.dataTransfer.setData('text/x-bw-component', comp.snippet);
              e.dataTransfer.effectAllowed = 'copy';
            });
            paneComponentsEl.appendChild(row);
          })(list[i]);
        }
      }).catch(function (err) {
        paneComponentsEl.replaceChildren();
        var e = document.createElement('div');
        e.className = 'bw-comp-empty';
        e.textContent = 'Failed to load: ' + (err && err.message || 'unknown');
        paneComponentsEl.appendChild(e);
      });
    }

    function insertComponentAtSelection(comp, position) {
      if (!tweakTarget || !tweakTarget.info || !tweakTarget.info.board) {
        showToast('Pick an element first', 'err');
        return;
      }
      var hint = {
        loc: tweakTarget.info.loc || null,
        text: tweakTarget.info.loc ? null : tweakTarget.info.text || null,
      };
      fetch('/__boardwright/source-op', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: tweakTarget.info.board,
          op: 'insert',
          destHint: hint,
          position: position || 'after',
          snippet: comp.snippet,
        }),
      })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (j && j.ok) showToast('Inserted ' + comp.name, 'ok');
          else showToast('Insert failed: ' + (j && j.reason || 'unknown'), 'err');
        })
        .catch(function (err) { showToast('Network: ' + err.message, 'err'); });
    }

    // ---- Variables (design tokens) pane ─────────────────────────────────────
    // Live-edit tokens.json from the panel. Reads the Style Dictionary shape
    // via /__boardwright/tokens-source.json, flattens to dotted paths for the
    // editor, and writes back the nested shape on save. The chokidar watcher
    // on tokens.json handles sync → tokens.js → soft reload automatically.
    var variablesState = { tree: null, dirty: false, status: '' };

    function flattenTokenTree(input, prefix, out) {
      if (!input || typeof input !== 'object') return;
      for (var k in input) {
        if (!Object.prototype.hasOwnProperty.call(input, k)) continue;
        var v = input[k];
        var path = prefix ? prefix + '.' + k : k;
        if (v && typeof v === 'object' && 'value' in v && (typeof v.value !== 'object' || v.value === null)) {
          out.push({ path: path, value: v.value, raw: v });
        } else if (v && typeof v === 'object') {
          flattenTokenTree(v, path, out);
        }
      }
    }

    function setTokenValueAtPath(tree, path, value) {
      var parts = path.split('.');
      var node = tree;
      for (var i = 0; i < parts.length - 1; i++) {
        if (!node[parts[i]] || typeof node[parts[i]] !== 'object') return false;
        node = node[parts[i]];
      }
      var leaf = node[parts[parts.length - 1]];
      if (!leaf || typeof leaf !== 'object' || !('value' in leaf)) return false;
      leaf.value = value;
      return true;
    }

    function isColorValue(v) {
      if (typeof v !== 'string') return false;
      return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v) ||
             /^rgb(a)?\\s*\\(/i.test(v);
    }

    function normalizeColorForInput(v) {
      if (typeof v !== 'string') return '#000000';
      if (/^#[0-9a-fA-F]{3}$/.test(v)) {
        return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
      }
      if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
      if (/^#[0-9a-fA-F]{8}$/.test(v)) return v.slice(0, 7);
      return '#000000';
    }

    function renderVariablesPane() {
      if (!paneVariablesEl) return;
      paneVariablesEl.replaceChildren();

      // Sticky header with Save button + status.
      var head = document.createElement('div');
      head.className = 'bw-var-head';
      var h = document.createElement('h4');
      h.textContent = 'Variables';
      var reloadBtn = document.createElement('button');
      reloadBtn.textContent = 'Reload';
      var saveBtn = document.createElement('button');
      saveBtn.textContent = 'Save';
      saveBtn.disabled = true;
      head.appendChild(h);
      head.appendChild(reloadBtn);
      head.appendChild(saveBtn);
      paneVariablesEl.appendChild(head);

      var status = document.createElement('div');
      status.className = 'bw-var-status';
      status.textContent = 'Loading tokens.json…';
      paneVariablesEl.appendChild(status);

      function setStatus(msg, isErr) {
        status.textContent = msg;
        status.classList.toggle('bw-var-err', !!isErr);
      }

      function markDirty() {
        variablesState.dirty = true;
        saveBtn.disabled = false;
        setStatus('Unsaved changes', false);
      }

      function loadAndRender() {
        fetch('/__boardwright/tokens-source.json')
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j || !j.exists) {
              setStatus('No tokens/tokens.json. Create one with a token, then reload.', true);
              variablesState.tree = {};
              return;
            }
            variablesState.tree = j.tokens || {};
            variablesState.dirty = false;
            saveBtn.disabled = true;
            setStatus('', false);
            renderGroups();
          })
          .catch(function (err) { setStatus('Load failed: ' + err.message, true); });
      }

      function renderGroups() {
        // Strip any existing group nodes (keep head + status).
        var kids = Array.prototype.slice.call(paneVariablesEl.children);
        for (var i = 0; i < kids.length; i++) {
          if (kids[i] === head || kids[i] === status) continue;
          paneVariablesEl.removeChild(kids[i]);
        }
        var flat = [];
        flattenTokenTree(variablesState.tree, '', flat);
        if (flat.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'bw-var-empty';
          empty.textContent = 'tokens.json has no editable leaves. Expected shape: { color: { primary: { value: "#..." } } }';
          paneVariablesEl.appendChild(empty);
          return;
        }
        // Group by top-level key.
        var groups = {};
        for (var g = 0; g < flat.length; g++) {
          var top = flat[g].path.split('.')[0];
          if (!groups[top]) groups[top] = [];
          groups[top].push(flat[g]);
        }
        for (var key in groups) {
          var wrap = document.createElement('div');
          wrap.className = 'bw-var-group';
          var t = document.createElement('div');
          t.className = 'bw-var-group-title';
          t.textContent = key;
          wrap.appendChild(t);
          var rows = groups[key];
          for (var r = 0; r < rows.length; r++) {
            (function (row) {
              var rowEl = document.createElement('div');
              rowEl.className = 'bw-var-row';
              var name = document.createElement('span');
              name.className = 'bw-var-name';
              name.textContent = row.path;
              name.title = row.path;
              rowEl.appendChild(name);

              if (isColorValue(row.value)) {
                var sw = document.createElement('span');
                sw.className = 'bw-var-swatch';
                sw.style.background = row.value;
                rowEl.appendChild(sw);
                var color = document.createElement('input');
                color.type = 'color';
                color.className = 'bw-var-input';
                color.style.flex = '0 0 40px';
                color.style.padding = '0';
                color.style.height = '22px';
                color.value = normalizeColorForInput(row.value);
                var text = document.createElement('input');
                text.type = 'text';
                text.className = 'bw-var-input';
                text.value = row.value;
                function commit(nv) {
                  if (setTokenValueAtPath(variablesState.tree, row.path, nv)) {
                    row.value = nv;
                    sw.style.background = nv;
                    markDirty();
                  }
                }
                color.addEventListener('input', function () {
                  text.value = color.value;
                  commit(color.value);
                });
                text.addEventListener('change', function () {
                  if (isColorValue(text.value)) color.value = normalizeColorForInput(text.value);
                  commit(text.value);
                });
                rowEl.appendChild(color);
                rowEl.appendChild(text);
              } else {
                var input = document.createElement('input');
                input.type = 'text';
                input.className = 'bw-var-input';
                input.value = typeof row.value === 'string' ? row.value : String(row.value);
                input.addEventListener('change', function () {
                  var v = input.value;
                  // Auto-coerce numeric-looking strings back to number.
                  if (typeof row.value === 'number' && /^-?\\d+(\\.\\d+)?$/.test(v)) v = parseFloat(v);
                  if (setTokenValueAtPath(variablesState.tree, row.path, v)) {
                    row.value = v;
                    markDirty();
                  }
                });
                rowEl.appendChild(input);
              }
              wrap.appendChild(rowEl);
            })(rows[r]);
          }
          paneVariablesEl.appendChild(wrap);
        }
      }

      saveBtn.addEventListener('click', function () {
        if (!variablesState.tree || !variablesState.dirty) return;
        setStatus('Saving…', false);
        fetch('/__boardwright/tokens-source.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tokens: variablesState.tree }),
        })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (j && j.ok) {
              variablesState.dirty = false;
              saveBtn.disabled = true;
              setStatus('Saved. Canvas will reload.', false);
            } else {
              setStatus('Save failed: ' + (j && j.reason || 'unknown'), true);
            }
          })
          .catch(function (err) { setStatus('Save error: ' + err.message, true); });
      });
      reloadBtn.addEventListener('click', loadAndRender);
      loadAndRender();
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
        // Shared-component warning + instance-override toggle. When the pick
        // lives inside a component file, any style Save will mutate the
        // component definition — every other instance on any board changes.
        // If chat-ui surfaced a callerLoc (the Component JSX site in the
        // board entry), we can instead patch the call-site's style prop,
        // affecting only this one instance (scaffold primitives all spread
        // the optional style prop onto their root, so forwarding works out
        // of the box). Toggle flips between "just this one" and "edit all".
        // Two conditions warrant a warning banner:
        //  (1) shared-component pick (loc lives outside the board entry)
        //  (2) repeated instance (multiple DOM nodes stamped with the same
        //      loc — comes from a .map or loop in the source).
        // For (2) we can still isolate per-instance *if* the JSX has a
        // key={...} prop and React gave us the runtime fiber.key value
        // (info.instanceKey). The server then writes a conditional spread
        // keyed on that value, so only the matching copy picks it up.
        var isRepeated = !!t.info.repeatedInstance && (t.info.repeatedInstanceCount || 1) > 1;
        var hasInstanceKey = t.info.instanceKey != null && t.info.instanceKey !== '';
        if (t.info.sharedComponent || isRepeated) {
          var warn = makeEl('div');
          warn.style.cssText = 'font-size:11px;color:var(--bw-accent);background:var(--bw-accent-soft);' +
            'border:1px solid var(--bw-accent);border-radius:var(--bw-r-xs);' +
            'padding:6px 8px;margin:0 0 10px 0;line-height:1.35;';
          var hasCaller = !!t.info.callerLoc && !isRepeated;
          // In the repeated-instance branch, override requires a usable
          // fiber.key. Without one the conditional spread has nothing to
          // pivot on, so we fall back to disabling the toggle.
          var canRepeatedOverride = isRepeated && hasInstanceKey;
          if (isRepeated && !canRepeatedOverride && t.overrideInstance) t.overrideInstance = false;
          var overrideOn = !!t.overrideInstance;
          var head = document.createElement('div');
          head.style.cssText = 'font-weight:700;letter-spacing:0.2px;margin-bottom:3px;display:flex;align-items:center;gap:6px;';
          head.textContent = isRepeated
            ? (canRepeatedOverride && overrideOn
                ? ('⌁ Per-key override · key = ' + JSON.stringify(t.info.instanceKey))
                : ('⚠ Repeated instance (×' + (t.info.repeatedInstanceCount || 2) + ')'))
            : hasCaller
              ? (overrideOn ? '⌁ Instance override' : '⚠ Shared component')
              : '⚠ Shared component';
          warn.appendChild(head);
          var body = document.createElement('div');
          body.style.cssText = 'color:var(--bw-fg);font-weight:500;';
          if (isRepeated) {
            var cnt = t.info.repeatedInstanceCount || 2;
            if (canRepeatedOverride && overrideOn) {
              // Override mode on: saves write a conditional spread keyed by
              // this instance's runtime key. Only this copy is affected.
              body.innerHTML =
                'Edits apply only where <code style="font-family:var(--bw-font-mono);">key === ' +
                escapeText(JSON.stringify(t.info.instanceKey)) +
                '</code>. The other ' + (cnt - 1) + ' copies stay on the base style.';
            } else if (canRepeatedOverride) {
              // Toggle available, currently off.
              body.innerHTML =
                'This element is rendered ' + cnt +
                '× from a single JSX source (likely a <code style="font-family:var(--bw-font-mono);">.map()</code>). ' +
                'Without override, edits change all ' + cnt + ' copies.';
            } else {
              // No usable fiber.key — can't isolate.
              body.innerHTML =
                'This element is rendered ' + cnt +
                '× from a single JSX source, and the JSX has no <code style="font-family:var(--bw-font-mono);">key={…}</code> prop, so per-instance isolation is not available here. ' +
                'Add a key prop, or rewrite the loop to explicit items.';
            }
          } else if (hasCaller) {
            body.innerHTML = overrideOn
              ? 'Edits land at <code style="font-family:var(--bw-font-mono);">' +
                escapeText(t.info.callerLoc) +
                '</code> — only this instance changes.'
              : 'Edits land in <code style="font-family:var(--bw-font-mono);">' +
                escapeText(t.info.sharedComponentFile || '?') +
                '</code> — every instance will change.';
          } else {
            body.innerHTML =
              'Edits land in <code style="font-family:var(--bw-font-mono);">' +
              escapeText(t.info.sharedComponentFile || '?') +
              '</code> — every instance will change. ' +
              'No call-site detected in the board entry, so per-instance override is unavailable here. ' +
              'Alt-click in pick mode to drill into internals.';
          }
          warn.appendChild(body);
          if (hasCaller || canRepeatedOverride) {
            var togRow = document.createElement('label');
            togRow.style.cssText = 'display:flex;align-items:center;gap:6px;margin-top:6px;font-size:11px;cursor:pointer;';
            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = overrideOn;
            cb.style.cssText = 'margin:0;cursor:pointer;';
            cb.addEventListener('change', function () {
              if (!tweakTarget) return;
              tweakTarget.overrideInstance = !!cb.checked;
              renderPanel();
            });
            togRow.appendChild(cb);
            var tgLbl = document.createElement('span');
            tgLbl.style.cssText = 'color:var(--bw-fg);font-weight:600;';
            tgLbl.textContent = 'Apply only to this instance';
            togRow.appendChild(tgLbl);
            warn.appendChild(togRow);
          }
          header.appendChild(warn);
        }

        var posHint = makeEl('div');
        posHint.style.cssText = 'font-size:10px;color:var(--bw-fg-subtle);margin:-4px 0 8px;letter-spacing:1px;text-transform:uppercase;font-weight:500;';
        posHint.textContent = 'Drag, resize handles, rotate · Shift = lock axis/aspect · arrow = ±1 (shift ±10)';
        header.appendChild(posHint);
        header.appendChild(buildXYRow());
        header.appendChild(buildRotRow());

        // Sectioned Figma-style inspector. Each section has a collapsible
        // header; expanded state persists in localStorage so the panel
        // remembers which groups the user prefers open.
        var propDefByName = {};
        for (var pi = 0; pi < TWEAK_PROPS.length; pi++) propDefByName[TWEAK_PROPS[pi].name] = TWEAK_PROPS[pi];
        for (var si = 0; si < INSPECTOR_SECTIONS.length; si++) {
          var sec = INSPECTOR_SECTIONS[si];
          var secEl = buildInspectorSection(sec, propDefByName);
          if (secEl) header.appendChild(secEl);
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
            // Build a batch of patches: primary + any Shift-selected
            // secondaries. Single-element selections still produce a
            // 1-element patches array so the server path is uniform.
            var patches = [{
              hint: buildSaveHint(t),
              styles: diff,
              instanceKey: buildInstanceKey(t),
            }];
            for (var ap = 0; ap < additionalPicks.length; ap++) {
              var sec = additionalPicks[ap];
              patches.push({
                hint: buildSaveHint(sec),
                styles: diff,
                instanceKey: buildInstanceKey(sec),
              });
            }
            var resp = await fetch('/__boardwright/patch-style', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                board: t.info.board,
                patches: patches,
              }),
            });
            var body = await resp.json();
            if (body && body.ok) {
              saveStatus.textContent = '✓ saved to ' + body.file;
              saveStatus.style.color = 'var(--bw-success)';
              // Selection is cleared by the soft-reload handler below; no
              // automatic re-pick (user asked for a clean deselect on save).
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
          clearAllSecondaries();
          tweakTarget = null;
          renderPanel();
          broadcastSelection();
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
          clearAllSecondaries();
          tweakTarget = null;
          renderPanel();
          broadcastSelection();
        }
        postToIframes('reload');
      });
      es.addEventListener('boards-updated', async function () {
        try {
          var resp = await fetch('/__boardwright/boards.json', { cache: 'no-store' });
          var payload = await resp.json();
          if (payload && Array.isArray(payload.boards)) {
            render(payload.boards);
            // First boards arriving after an empty start — run the initial fit.
            if (fitPending && payload.boards.length > 0) fit();
          }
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

    // AI proposal dock — polls /__boardwright/proposals and shows pending
    // change requests from MCP clients (chat / external agents). Each card
    // has Apply/Discard; Apply POSTs to /apply which runs the same source
    // mutation pipeline the user's direct actions use.
    (function () {
      var dock = document.getElementById('bw-proposals-dock');
      if (!dock) return;
      var cards = {};   // id → { el, proposal }
      var seen = {};    // id → true (for ones we've resolved, to stop re-rendering)

      function targetSummary(t) {
        if (!t) return '—';
        if (t.kind === 'selection') return 'selection';
        if (t.kind === 'loc') return (t.board || '?') + ':' + (t.loc || '?');
        if (t.kind === 'text') return (t.board || '?') + ' · "' + ((t.text || '').slice(0, 32)) + '"';
        return JSON.stringify(t);
      }

      function diffSummary(change) {
        if (!change) return '—';
        if (change.kind === 'patch-style') {
          var out = [];
          var s = change.styles || {};
          for (var k in s) out.push(k + ': ' + s[k] + ';');
          return out.length ? out.join('\\n') : '(empty style patch)';
        }
        if (change.kind === 'replace-text') {
          return 'text ← "' + (change.newText || '') + '"';
        }
        if (change.kind === 'insert') {
          return 'insert ' + change.position + '\\n' + (change.snippet || '');
        }
        if (change.kind === 'remove') return 'remove element';
        return JSON.stringify(change);
      }

      function buildCard(p) {
        var el = document.createElement('div');
        el.className = 'bw-prop-card';
        el.setAttribute('data-bw-prop-id', p.id);

        var head = document.createElement('div');
        head.className = 'bw-prop-head';
        var lbl = document.createElement('span');
        lbl.textContent = 'AI proposal';
        var kind = document.createElement('span');
        kind.className = 'bw-prop-kind';
        kind.textContent = (p.change && p.change.kind) || '?';
        head.appendChild(lbl);
        head.appendChild(kind);
        el.appendChild(head);

        if (p.rationale) {
          var why = document.createElement('div');
          why.className = 'bw-prop-rationale';
          why.textContent = p.rationale;
          el.appendChild(why);
        }
        var tgt = document.createElement('div');
        tgt.className = 'bw-prop-target';
        tgt.textContent = targetSummary(p.target);
        el.appendChild(tgt);
        var diff = document.createElement('div');
        diff.className = 'bw-prop-diff';
        diff.textContent = diffSummary(p.change);
        el.appendChild(diff);

        var actions = document.createElement('div');
        actions.className = 'bw-prop-actions';
        var discard = document.createElement('button');
        discard.className = 'bw-prop-discard';
        discard.textContent = 'Discard';
        var apply = document.createElement('button');
        apply.className = 'bw-prop-apply';
        apply.textContent = 'Apply';
        actions.appendChild(discard);
        actions.appendChild(apply);
        el.appendChild(actions);

        function finish(msg, tone) {
          seen[p.id] = true;
          if (el.parentNode) el.parentNode.removeChild(el);
          delete cards[p.id];
          if (msg) showToast(msg, tone);
        }
        apply.addEventListener('click', function () {
          apply.disabled = true; discard.disabled = true;
          apply.textContent = 'Applying…';
          fetch('/__boardwright/proposals/' + encodeURIComponent(p.id) + '/apply', { method: 'POST' })
            .then(function (r) { return r.json(); })
            .then(function (j) {
              if (j && j.ok) finish('Applied proposal', 'ok');
              else {
                apply.disabled = false; discard.disabled = false;
                apply.textContent = 'Apply';
                showToast('Apply failed: ' + (j && j.reason || 'unknown'), 'err');
              }
            })
            .catch(function (err) {
              apply.disabled = false; discard.disabled = false;
              apply.textContent = 'Apply';
              showToast('Apply error: ' + err.message, 'err');
            });
        });
        discard.addEventListener('click', function () {
          discard.disabled = true; apply.disabled = true;
          fetch('/__boardwright/proposals/' + encodeURIComponent(p.id) + '/discard', { method: 'POST' })
            .then(function () { finish('Discarded', null); })
            .catch(function (err) { showToast('Discard error: ' + err.message, 'err'); });
        });
        return el;
      }

      function poll() {
        fetch('/__boardwright/proposals').then(function (r) { return r.json(); }).then(function (j) {
          var list = (j && j.proposals) || [];
          for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (seen[p.id]) continue;
            if (cards[p.id]) continue;
            var el = buildCard(p);
            cards[p.id] = { el: el, proposal: p };
            dock.appendChild(el);
          }
        }).catch(function () { /* ignore; next tick */ });
      }
      setInterval(poll, 1400);
      poll();
    })();

    // Rulers + persistent canvas guides (global, world-space). ──────────────
    (function () {
      var RULER_SIZE = 24;
      var rulerTop = document.getElementById('ruler-top');
      var rulerLeft = document.getElementById('ruler-left');
      var rulerCornerEl = document.getElementById('ruler-corner');
      var rulerTopCanvas = document.getElementById('ruler-top-canvas');
      var rulerLeftCanvas = document.getElementById('ruler-left-canvas');
      var guideLayer = document.getElementById('guide-layer');
      var rulerBtn = document.getElementById('btn-rulers');
      if (!rulerTop || !rulerLeft || !rulerTopCanvas || !rulerLeftCanvas || !guideLayer) return;

      var rulersOn = false;
      try { rulersOn = localStorage.getItem('bw:rulers') === '1'; } catch (_) {}
      document.body.classList.toggle('bw-rulers-on', rulersOn);

      var guides = [];  // [{ axis: 'x'|'y', at: <worldCoord>, el: <div> }]
      var saveTimer = null;

      function loadGuides() {
        try {
          fetch('/__boardwright/guides.json').then(function (r) { return r.json(); }).then(function (j) {
            var arr = (j && j.guides) || [];
            for (var i = 0; i < arr.length; i++) {
              if (arr[i] && (arr[i].axis === 'x' || arr[i].axis === 'y') && typeof arr[i].at === 'number') {
                addGuide(arr[i].axis, arr[i].at, { persist: false });
              }
            }
          }).catch(function () {});
        } catch (_) {}
      }

      function scheduleSave() {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(function () {
          var payload = { guides: guides.map(function (g) { return { axis: g.axis, at: g.at }; }) };
          try {
            fetch('/__boardwright/guides.json', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            }).catch(function () {});
          } catch (_) {}
        }, 250);
      }

      function addGuide(axis, at, opts) {
        var g = {
          axis: axis,
          at: at,
          el: document.createElement('div'),
        };
        g.el.className = 'bw-guide axis-' + axis;
        g.el.setAttribute('data-bw-guide', '1');
        guideLayer.appendChild(g.el);
        guides.push(g);
        positionGuide(g);
        attachGuideHandlers(g);
        if (!opts || opts.persist !== false) scheduleSave();
        return g;
      }

      function removeGuide(g) {
        var i = guides.indexOf(g);
        if (i >= 0) {
          guides.splice(i, 1);
          if (g.el && g.el.parentNode) g.el.parentNode.removeChild(g.el);
          scheduleSave();
        }
      }

      function positionGuide(g) {
        if (g.axis === 'x') {
          g.el.style.left = g.at + 'px';
          g.el.style.width = (1 / scale) + 'px';
        } else {
          g.el.style.top = g.at + 'px';
          g.el.style.height = (1 / scale) + 'px';
        }
      }

      function positionAllGuides() {
        for (var i = 0; i < guides.length; i++) positionGuide(guides[i]);
      }

      // Convert viewport-screen point to world coords using overview tx/ty/scale.
      function screenToWorldX(sx) { return (sx - tx) / scale; }
      function screenToWorldY(sy) { return (sy - ty) / scale; }

      function drawRulers() {
        if (!rulersOn) return;
        var dpr = window.devicePixelRatio || 1;

        var topW = rulerTop.clientWidth;
        var topH = rulerTop.clientHeight;
        rulerTopCanvas.width = Math.max(1, Math.floor(topW * dpr));
        rulerTopCanvas.height = Math.max(1, Math.floor(topH * dpr));
        var tc = rulerTopCanvas.getContext('2d');
        tc.setTransform(dpr, 0, 0, dpr, 0, 0);
        tc.clearRect(0, 0, topW, topH);
        tc.fillStyle = getComputedStyle(document.body).getPropertyValue('--bw-fg-muted') || '#888';
        tc.font = '9.5px ui-monospace, monospace';
        tc.textBaseline = 'alphabetic';
        paintTicks(tc, 'x', topW, topH);

        var leftW = rulerLeft.clientWidth;
        var leftH = rulerLeft.clientHeight;
        rulerLeftCanvas.width = Math.max(1, Math.floor(leftW * dpr));
        rulerLeftCanvas.height = Math.max(1, Math.floor(leftH * dpr));
        var lc = rulerLeftCanvas.getContext('2d');
        lc.setTransform(dpr, 0, 0, dpr, 0, 0);
        lc.clearRect(0, 0, leftW, leftH);
        lc.fillStyle = getComputedStyle(document.body).getPropertyValue('--bw-fg-muted') || '#888';
        lc.font = '9.5px ui-monospace, monospace';
        paintTicks(lc, 'y', leftW, leftH);
      }

      function paintTicks(c, axis, w, h) {
        var size = axis === 'x' ? w : h;
        // Pick a tick step that's ≥ 60px on screen.
        var targetPx = 60;
        var worldStep = targetPx / scale;
        var mags = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
        var step = mags[0];
        for (var i = 0; i < mags.length; i++) {
          if (mags[i] >= worldStep) { step = mags[i]; break; }
          step = mags[i];
        }
        var minorStep = step / 5;
        // Iterate screen pixels; compute world coord; place tick.
        var offset = axis === 'x' ? tx : ty;
        var firstWorld = Math.floor(-offset / scale / step) * step;
        var lastWorld = firstWorld + (size / scale) + step;
        c.strokeStyle = getComputedStyle(document.body).getPropertyValue('--bw-line') || '#ccc';
        c.lineWidth = 1;
        for (var wv = firstWorld; wv <= lastWorld; wv += minorStep) {
          var sp = wv * scale + offset;
          if (sp < 0 || sp > size) continue;
          var isMajor = Math.abs(wv % step) < 0.01;
          c.beginPath();
          if (axis === 'x') {
            c.moveTo(sp + 0.5, isMajor ? 10 : 16);
            c.lineTo(sp + 0.5, h);
          } else {
            c.moveTo(isMajor ? 10 : 16, sp + 0.5);
            c.lineTo(w, sp + 0.5);
          }
          c.stroke();
          if (isMajor) {
            var label = String(Math.round(wv));
            if (axis === 'x') {
              c.fillText(label, sp + 3, 10);
            } else {
              c.save();
              c.translate(2, sp + 10);
              c.fillText(label, 0, 0);
              c.restore();
            }
          }
        }
      }

      // Drag from ruler → create guide.
      function onRulerPointerDown(axis, ev) {
        if (!rulersOn) return;
        ev.preventDefault();
        var ghost = document.createElement('div');
        ghost.className = 'bw-guide-ghost axis-' + axis;
        document.body.appendChild(ghost);
        var readout = document.createElement('div');
        readout.className = 'bw-guide-readout';
        document.body.appendChild(readout);

        function move(e) {
          if (axis === 'x') {
            ghost.style.left = e.clientX + 'px';
            var wv = screenToWorldX(e.clientX - RULER_SIZE);
            readout.textContent = 'X ' + Math.round(wv);
            readout.style.left = (e.clientX + 8) + 'px';
            readout.style.top = '30px';
          } else {
            ghost.style.top = e.clientY + 'px';
            var wvy = screenToWorldY(e.clientY - RULER_SIZE);
            readout.textContent = 'Y ' + Math.round(wvy);
            readout.style.left = '30px';
            readout.style.top = (e.clientY + 8) + 'px';
          }
        }
        function up(e) {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          if (ghost.parentNode) ghost.parentNode.removeChild(ghost);
          if (readout.parentNode) readout.parentNode.removeChild(readout);
          // Only create guide if dropped outside the source ruler.
          var insideSource = (axis === 'x' && e.clientX < RULER_SIZE) ||
                             (axis === 'y' && e.clientY < RULER_SIZE);
          if (insideSource) return;
          var at = axis === 'x'
            ? screenToWorldX(e.clientX - RULER_SIZE)
            : screenToWorldY(e.clientY - RULER_SIZE);
          addGuide(axis, Math.round(at));
        }
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        move(ev);
      }

      function attachGuideHandlers(g) {
        g.el.addEventListener('pointerdown', function (ev) {
          ev.stopPropagation();
          ev.preventDefault();
          g.el.classList.add('is-active');
          var readout = document.createElement('div');
          readout.className = 'bw-guide-readout';
          document.body.appendChild(readout);

          function move(e) {
            var at;
            if (g.axis === 'x') {
              at = Math.round(screenToWorldX(e.clientX - (rulersOn ? RULER_SIZE : 0)));
              readout.textContent = 'X ' + at;
              readout.style.left = (e.clientX + 8) + 'px';
              readout.style.top = (e.clientY + 8) + 'px';
            } else {
              at = Math.round(screenToWorldY(e.clientY - (rulersOn ? RULER_SIZE : 0)));
              readout.textContent = 'Y ' + at;
              readout.style.left = (e.clientX + 8) + 'px';
              readout.style.top = (e.clientY + 8) + 'px';
            }
            g.at = at;
            positionGuide(g);
          }
          function up(e) {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            g.el.classList.remove('is-active');
            if (readout.parentNode) readout.parentNode.removeChild(readout);
            // Drag back onto source ruler = delete.
            var onSource = (g.axis === 'x' && e.clientY < RULER_SIZE) ||
                           (g.axis === 'y' && e.clientX < RULER_SIZE);
            if (onSource) removeGuide(g);
            else scheduleSave();
          }
          window.addEventListener('pointermove', move);
          window.addEventListener('pointerup', up);
        });
      }

      rulerTop.addEventListener('pointerdown', function (e) { onRulerPointerDown('y', e); });
      rulerLeft.addEventListener('pointerdown', function (e) { onRulerPointerDown('x', e); });

      function setRulers(on) {
        rulersOn = !!on;
        document.body.classList.toggle('bw-rulers-on', rulersOn);
        try { localStorage.setItem('bw:rulers', rulersOn ? '1' : '0'); } catch (_) {}
        if (rulerBtn) rulerBtn.textContent = rulersOn ? '└' : '┌';
        drawRulers();
      }
      if (rulerBtn) {
        rulerBtn.addEventListener('click', function () { setRulers(!rulersOn); });
        rulerBtn.textContent = rulersOn ? '└' : '┌';
      }

      // Hook into the existing apply() loop — re-render rulers and reposition
      // guides every time the viewport transform changes.
      var originalApply = apply;
      apply = function () {
        originalApply.apply(this, arguments);
        drawRulers();
        positionAllGuides();
      };
      window.addEventListener('resize', drawRulers);
      loadGuides();
      drawRulers();

      // Expose for command palette / debugging.
      window.__bwRulers = {
        toggle: function () { setRulers(!rulersOn); },
        addGuide: function (axis, at) { return addGuide(axis, at); },
        clear: function () {
          while (guides.length) removeGuide(guides[0]);
        },
        list: function () { return guides.map(function (g) { return { axis: g.axis, at: g.at }; }); },
      };
    })();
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

        function renderLeftrail(boards) {
          if (tbCount) {
            tbCount.textContent = boards.length + ' board' + (boards.length === 1 ? '' : 's');
          }
          if (!leftrailList) return;
          if (!boards || boards.length === 0) {
            leftrailList.innerHTML = '<div class="bw-lr-empty">No boards yet</div>';
            return;
          }
          var html = '';
          for (var i = 0; i < boards.length; i++) {
            var b = boards[i];
            var name = escHtml(b.name);
            var active = b.name === activeName ? ' is-active' : '';
            html += '<div class="bw-lr-row' + active + '" data-name="' + name + '">' +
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

        function onLeftrailRowClick(e) {
          var row = e.currentTarget;
          var name = row.getAttribute('data-name');
          activeName = name;
          var siblings = leftrailList.querySelectorAll('.bw-lr-row');
          for (var i = 0; i < siblings.length; i++) {
            siblings[i].classList.toggle('is-active', siblings[i] === row);
          }
          // Mimic a dblclick on the board frame to open the single-board view
          // (preserves the existing navigation path in dev-server.ts).
          var selector = '.board-frame[data-board-name="' + name.replace(/"/g, '\\\\"') + '"]';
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
        window.__bwOnBoardsChange = function (boards) {
          renderLeftrail(boards);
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
