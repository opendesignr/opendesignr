export const OVERVIEW_CHROME_CSS = String.raw`
/* ──────────────────────────────────────────────────────────────
   NEW CHROME (Figma-style shell): topbar · leftrail · zoom-pill
   These sit on top of the existing viewport/panel/gizmo stack.
   All offsets are driven by body.* modifiers so existing JS
   bindings (btn-*, panel tabs, postMessage) remain untouched.
   ────────────────────────────────────────────────────────────── */

body.bw-root {
  --bw-app-rail-w: 40px;
  --bw-leftrail-w: 240px;
}
body.bw-root.bw-app-rail-expanded {
  --bw-app-rail-w: 156px;
}

/* File tabs — Figma-like browser strip above the canvas toolbar. */
#bw-file-tabs {
  position: fixed; top: 0; left: 0; right: 0;
  height: 34px;
  display: flex; align-items: end;
  gap: 2px;
  padding: 0 8px;
  background: #e9e4dc;
  border-bottom: 1px solid var(--bw-line);
  z-index: 35;
  font-family: var(--bw-font-sans);
  user-select: none;
  -webkit-user-select: none;
}
body.bw-theme-dark #bw-file-tabs { background: #191820; }
.bw-file-tab {
  height: 28px;
  min-width: 132px;
  max-width: 220px;
  display: inline-flex; align-items: center; gap: 8px;
  padding: 0 10px;
  color: var(--bw-fg-muted);
  background: rgba(255,253,248,0.46);
  border: 1px solid var(--bw-line-subtle);
  border-bottom: 0;
  border-radius: 8px 8px 0 0;
  font-size: 11.5px;
  text-decoration: none;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.bw-file-tab.is-active {
  background: var(--bw-bg-0);
  color: var(--bw-fg);
  border-color: var(--bw-line);
  font-weight: 600;
}
.bw-file-tab--home {
  min-width: 38px;
  justify-content: center;
  padding: 0 9px;
}
.bw-file-tab-add {
  width: 28px; height: 28px;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--bw-fg-muted);
  background: transparent;
  border: 0;
  text-decoration: none;
  border-radius: 7px 7px 0 0;
  font: inherit;
  cursor: pointer;
  padding: 0;
}
.bw-file-tab-add:hover { background: rgba(255,253,248,0.58); color: var(--bw-fg); }

/* Topbar — spans over the canvas only, under the file tab strip. */
#bw-topbar {
  position: fixed; top: 34px; left: var(--bw-app-rail-w); right: 300px;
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
  transition: left var(--bw-dur-slow) var(--bw-ease), right var(--bw-dur-slow) var(--bw-ease);
}
body.bw-panel-closed #bw-topbar { right: 0; }
body.bw-theme-dark #bw-topbar { background: rgba(23,22,28,0.82); border-bottom-color: var(--bw-line); }
body.bw-workspace-embedded #bw-file-tabs { display: none; }
body.bw-workspace-embedded #bw-topbar { top: 0; }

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
.bw-tool svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.bw-tool[data-tool="move"] svg { fill: currentColor; stroke: currentColor; }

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

/* Left application rail: Files / Assets / Find / Variables. */
#bw-app-rail {
  position: fixed; top: 34px; left: 0; bottom: 0;
  width: var(--bw-app-rail-w);
  background: var(--bw-bg-1);
  border-right: 1px solid var(--bw-line);
  z-index: 28;
  display: flex; flex-direction: column; align-items: stretch;
  padding: 8px 4px;
  gap: 4px;
  font-family: var(--bw-font-sans);
  box-sizing: border-box;
  overflow: hidden;
  transition: width var(--bw-dur-slow) var(--bw-ease);
}
body.bw-workspace-embedded #bw-app-rail { top: 0; padding-top: 52px; }
.bw-app-rail-btn {
  width: 32px; height: 32px;
  box-sizing: border-box;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--bw-fg-muted);
  cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  flex: 0 0 auto;
  gap: 10px;
  padding: 0;
  overflow: hidden;
  transition: width var(--bw-dur-slow) var(--bw-ease), background var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
body.bw-app-rail-expanded .bw-app-rail-btn {
  width: 100%;
  justify-content: flex-start;
  padding: 0 10px;
}
.bw-app-rail-btn:hover { background: var(--bw-bg-2); color: var(--bw-fg); }
.bw-app-rail-btn.is-active { background: var(--bw-accent-soft); color: var(--bw-accent); }
.bw-app-rail-icon {
  width: 18px; height: 18px;
  flex: 0 0 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.55;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.bw-app-rail-label {
  display: none;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: -0.1px;
}
body.bw-app-rail-expanded .bw-app-rail-label { display: inline; }
.bw-app-rail-toggle {
  margin-top: auto;
  width: 32px; height: 32px;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--bw-fg-muted);
  cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  gap: 10px;
  padding: 0;
  overflow: hidden;
  transition: width var(--bw-dur-slow) var(--bw-ease), background var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease), color var(--bw-dur-fast) var(--bw-ease);
}
body.bw-app-rail-expanded .bw-app-rail-toggle {
  width: 100%;
  justify-content: flex-start;
  padding: 0 10px;
  border-color: var(--bw-line-subtle);
}
.bw-app-rail-toggle:hover {
  background: var(--bw-bg-2);
  border-color: var(--bw-line);
  color: var(--bw-fg);
}
.bw-app-rail-toggle-icon {
  width: 18px;
  flex: 0 0 18px;
  text-align: center;
  font-size: 15px;
  line-height: 1;
}

/* Leftrail — Figma's "Pages / Layers" sidebar. Collapsible via a peek button. */
#bw-leftrail {
  position: fixed; top: 78px; left: var(--bw-app-rail-w); bottom: 0;
  width: var(--bw-leftrail-w);
  background: var(--bw-bg-1);
  border-right: 1px solid var(--bw-line);
  z-index: 25;
  display: flex; flex-direction: column;
  transform: translateX(0);
  transition: left var(--bw-dur-slow) var(--bw-ease), transform var(--bw-dur-slow) var(--bw-ease);
  font-family: var(--bw-font-sans);
  color: var(--bw-fg);
}
body.bw-workspace-embedded #bw-leftrail { top: 44px; }
body.bw-leftrail-closed #bw-leftrail { transform: translateX(-100%); }
body.bw-leftrail-closed #bw-app-rail { border-right-color: var(--bw-line); }

.bw-left-pane {
  display: none;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
}
.bw-left-pane.is-active { display: flex; }
.bw-left-pane-title {
  padding: 10px var(--bw-s-3) 6px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  color: var(--bw-fg-subtle);
  border-bottom: 1px solid var(--bw-line-subtle);
}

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
#bw-leftrail #panel-pane-assets,
#bw-leftrail #panel-pane-assets.is-visible,
#bw-leftrail #panel-pane-variables,
#bw-leftrail #panel-pane-variables.is-visible {
  display: flex !important;
  flex: 1 1 auto !important;
  min-height: 0 !important;
  padding: 8px !important;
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
  position: fixed; top: 92px; left: calc(var(--bw-app-rail-w) + 8px);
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
  transition: left var(--bw-dur-slow) var(--bw-ease), background var(--bw-dur-fast) var(--bw-ease), border-color var(--bw-dur-fast) var(--bw-ease), transform var(--bw-dur-fast) var(--bw-ease);
}
body.bw-workspace-embedded #bw-leftrail-peek { top: 58px; }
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
  top: 88px;
}
body.bw-root > .bw-design-pill {
  top: 92px;
  /* keep the pill to the LEFT of the brand bubble: bubble is 44px wide,
     plus 10px breathing room. */
  right: calc(var(--bw-rail-right) + 54px);
}
`;
