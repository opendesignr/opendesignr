// Boardwright tool-UI design system — single source of truth.
//
// "Studio Paper + Klein Blue": warm paper-white light theme with Yves Klein's
// International Klein Blue (#002FA7) as the single brand accent. Chosen for
// a designer/developer tool: art-historical pigment, reads as serious craft
// rather than generic SaaS blue, and completely distinct from the old coral.
//
// Served at /__boardwright/ui-tokens.css by the dev server, then referenced
// as a <link rel="stylesheet"> from every HTML document (overview + canvas).
// Inline style strings in chat-ui.ts / design-ui.ts / overview.ts use the
// .bw-* component classes defined here rather than repeating hex values.

export const UI_TOKENS = {
  color: {
    bg0: "#FBFAF6",          // warm paper (not pure white — less sterile)
    bg1: "#F4F1EA",          // soft tan surface
    bg2: "#EBE7DE",          // card / input fill
    bg3: "#DED9CD",          // hover / pressed surface
    lineSubtle: "rgba(12,10,8,0.06)",
    line: "rgba(12,10,8,0.12)",
    lineStrong: "rgba(12,10,8,0.20)",
    fg: "#0E0D12",           // ink — near black with a faint blue tilt
    fgMuted: "#4A4852",
    fgSubtle: "#817F8A",
    accent: "#002FA7",       // Klein Blue (IKB)
    accentHover: "#0039CC",
    accentPress: "#001F73",
    accentSoft: "rgba(0,47,167,0.10)",
    select: "#1E40F0",       // slightly brighter for gizmo (stands out on white boards)
    success: "#0F7A3C",
    warn: "#9A6400",
    danger: "#B01B3E",
  },
  font: {
    sans: '"Geist", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, "Cascadia Mono", monospace',
  },
} as const;

// <link> tags to put in <head>. Loaded from Google Fonts with display=swap so
// system fallback renders immediately and swaps in when Geist arrives. If the
// network is unreachable, fallback stays — no layout shift, no broken page.
export const UI_FONT_HEAD = [
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap">',
  '<link rel="stylesheet" href="/__boardwright/ui-tokens.css">',
].join("");

export const UI_TOKENS_CSS = `
/* ============================================================
   Boardwright tool UI — design tokens
   ------------------------------------------------------------
   Scoped to the tool's own chrome (overview, drawer, modal, HUD).
   Does NOT style the user's board — boards own their own look
   via tokens/tokens.json + components/*.jsx.
   ============================================================ */

:root {
  /* Color ─ surfaces (warm paper scale) */
  --bw-bg-0: #FBFAF6;
  --bw-bg-1: #F4F1EA;
  --bw-bg-2: #EBE7DE;
  --bw-bg-3: #DED9CD;

  /* Color ─ lines (warm black alphas) */
  --bw-line-subtle: rgba(12,10,8,0.06);
  --bw-line: rgba(12,10,8,0.12);
  --bw-line-strong: rgba(12,10,8,0.20);

  /* Color ─ text */
  --bw-fg: #0E0D12;
  --bw-fg-muted: #4A4852;
  --bw-fg-subtle: #817F8A;

  /* Color ─ brand (Klein Blue / IKB) */
  --bw-accent: #002FA7;
  --bw-accent-rgb: 0, 47, 167;
  --bw-accent-hover: #0039CC;
  --bw-accent-press: #001F73;
  --bw-accent-soft: rgba(0,47,167,0.10);
  --bw-accent-softer: rgba(0,47,167,0.05);
  --bw-accent-glow: 0 10px 30px rgba(0,47,167,0.18);

  /* Color ─ semantic */
  --bw-select: #1E40F0;
  --bw-select-soft: rgba(30,64,240,0.12);

  /* Grid (drafting-paper dots on the overview) */
  --bw-grid-minor: rgba(12,10,8,0.09);
  --bw-grid-major: rgba(0,47,167,0.14);

  --bw-success: #0F7A3C;
  --bw-success-soft: rgba(15,122,60,0.10);
  --bw-success-fg: #0A5A2D;

  --bw-warn: #9A6400;
  --bw-warn-soft: rgba(154,100,0,0.10);
  --bw-warn-fg: #6B4600;

  --bw-danger: #B01B3E;
  --bw-danger-soft: rgba(176,27,62,0.08);
  --bw-danger-fg: #7A1128;

  /* Spacing (4px base) */
  --bw-s-1: 4px;
  --bw-s-2: 8px;
  --bw-s-3: 12px;
  --bw-s-4: 16px;
  --bw-s-5: 20px;
  --bw-s-6: 24px;
  --bw-s-7: 32px;
  --bw-s-8: 40px;
  --bw-s-9: 48px;
  --bw-s-10: 64px;

  /* Radius */
  --bw-r-xs: 4px;
  --bw-r-sm: 6px;
  --bw-r-md: 8px;
  --bw-r-lg: 12px;
  --bw-r-xl: 16px;
  --bw-r-full: 9999px;

  /* Shadow (layered, paper-friendly — warm black, low-opacity) */
  --bw-sh-sm: 0 1px 2px rgba(12,10,8,0.05), 0 0 0 1px rgba(12,10,8,0.04);
  --bw-sh-md: 0 6px 16px rgba(12,10,8,0.08), 0 0 0 1px rgba(12,10,8,0.05);
  --bw-sh-lg: 0 20px 44px rgba(12,10,8,0.12), 0 0 0 1px rgba(12,10,8,0.05);
  --bw-sh-xl: 0 40px 90px rgba(12,10,8,0.18), 0 0 0 1px rgba(12,10,8,0.06);

  /* Motion */
  --bw-ease: cubic-bezier(0.2, 0, 0, 1);
  --bw-dur-fast: 120ms;
  --bw-dur-med: 180ms;
  --bw-dur-slow: 280ms;

  /* Type */
  --bw-font-sans: "Geist", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --bw-font-mono: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, "Cascadia Mono", monospace;

  /* Right-rail layout — top-right floating chrome (✦ bubble, DESIGN pill)
     reserves a corridor for the 40px #panel-tab stub + 16px breathing gap,
     then glides left by --bw-rail-shift when the Controls panel opens. */
  --bw-rail-right: 56px;
  --bw-rail-shift: 0px;
}

body.bw-panel-open { --bw-rail-shift: -300px; }

/* Dark theme — toggled via the moon/sun button in the top chrome. Scoped to
   the overview body so the user's iframe boards keep their own appearance.
   Color picks keep the warm-paper hierarchy (bg-0 darkest, bg-3 lightest of
   the chrome scale) inverted so existing hover states still feel natural. */
body.bw-theme-dark {
  --bw-bg-0: #0E0D12;
  --bw-bg-1: #17161C;
  --bw-bg-2: #1F1E26;
  --bw-bg-3: #2A2932;

  --bw-line-subtle: rgba(255,253,244,0.06);
  --bw-line: rgba(255,253,244,0.14);
  --bw-line-strong: rgba(255,253,244,0.26);

  --bw-fg: #F4F1EA;
  --bw-fg-muted: #B9B6AF;
  --bw-fg-subtle: #7A7880;

  --bw-grid-minor: rgba(255,253,244,0.06);
  --bw-grid-major: rgba(0,47,167,0.28);

  --bw-accent-soft: rgba(30,64,240,0.18);
  --bw-accent-softer: rgba(30,64,240,0.08);
}

/* ─────────────────────────────────────────────────────────
   Focus ring — universal, accent-colored, keyboard-only
   ───────────────────────────────────────────────────────── */
.bw-root :focus-visible,
.bw-btn:focus-visible,
.bw-pill:focus-visible,
.bw-icon-btn:focus-visible,
.bw-input:focus-visible,
.bw-textarea:focus-visible,
.bw-range:focus-visible,
.bw-color:focus-visible,
.bw-tab:focus-visible,
.bw-list-row:focus-visible {
  outline: 2px solid var(--bw-accent);
  outline-offset: 2px;
}

/* ─────────────────────────────────────────────────────────
   Surfaces
   ───────────────────────────────────────────────────────── */
.bw-surface { background: var(--bw-bg-1); color: var(--bw-fg); }
.bw-panel {
  background: var(--bw-bg-1);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-lg);
  box-shadow: var(--bw-sh-md);
}
.bw-card {
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
  padding: var(--bw-s-3);
}
.bw-dock {
  background: rgba(255,253,248,0.82);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-lg);
  box-shadow: var(--bw-sh-lg);
}
.bw-hud {
  background: rgba(255,253,248,0.80);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
  padding: var(--bw-s-2) var(--bw-s-3);
  font-family: var(--bw-font-mono);
  font-size: 11.5px;
  color: var(--bw-fg);
  letter-spacing: 0.2px;
}

/* ─────────────────────────────────────────────────────────
   Typography helpers
   ───────────────────────────────────────────────────────── */
.bw-label {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 1.4px;
  text-transform: uppercase;
  color: var(--bw-fg-subtle);
}
.bw-mono { font-family: var(--bw-font-mono); }
.bw-text-muted { color: var(--bw-fg-muted); }
.bw-text-subtle { color: var(--bw-fg-subtle); }

.bw-kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border: 1px solid var(--bw-line);
  border-bottom-width: 2px;
  border-radius: var(--bw-r-xs);
  background: var(--bw-bg-0);
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-mono);
  font-size: 10.5px;
  line-height: 1;
  box-shadow: 0 1px 0 rgba(12,10,8,0.04);
}

/* ─────────────────────────────────────────────────────────
   Buttons
   ───────────────────────────────────────────────────────── */
.bw-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--bw-s-2);
  padding: 7px var(--bw-s-3);
  border-radius: var(--bw-r-md);
  border: 1px solid var(--bw-line);
  background: var(--bw-bg-0);
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  font-size: 12.5px;
  font-weight: 500;
  letter-spacing: 0.1px;
  cursor: pointer;
  user-select: none;
  transition: background var(--bw-dur-fast) var(--bw-ease),
              border-color var(--bw-dur-fast) var(--bw-ease),
              transform var(--bw-dur-fast) var(--bw-ease);
}
.bw-btn:hover { background: var(--bw-bg-2); border-color: var(--bw-line-strong); }
.bw-btn:active { transform: translateY(1px); }
.bw-btn[disabled], .bw-btn[aria-disabled="true"] {
  opacity: 0.5; cursor: not-allowed; pointer-events: none;
}

.bw-btn--sm { padding: 4px var(--bw-s-2); font-size: 11.5px; border-radius: var(--bw-r-sm); }
.bw-btn--lg { padding: 10px var(--bw-s-4); font-size: 13.5px; }

.bw-btn--primary {
  background: var(--bw-accent);
  border-color: transparent;
  color: #fff;
  box-shadow: 0 1px 0 rgba(255,255,255,0.18) inset, 0 6px 18px rgba(0,47,167,0.24);
}
.bw-btn--primary:hover { background: var(--bw-accent-hover); border-color: transparent; }
.bw-btn--primary:active { background: var(--bw-accent-press); }

.bw-btn--ghost {
  background: transparent;
  border-color: var(--bw-line);
  color: var(--bw-fg-muted);
}
.bw-btn--ghost:hover { background: var(--bw-bg-2); color: var(--bw-fg); }

.bw-btn--danger { color: var(--bw-danger); border-color: var(--bw-line); background: transparent; }
.bw-btn--danger:hover { background: var(--bw-danger-soft); border-color: var(--bw-danger); }

/* Pill — horizontal tag-like button (DESIGN badge, etc.) */
.bw-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--bw-s-2);
  height: 36px;
  padding: 0 var(--bw-s-3);
  border-radius: var(--bw-r-full);
  background: rgba(255,253,248,0.82);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--bw-line);
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: 1px;
  text-transform: uppercase;
  cursor: pointer;
  user-select: none;
  transition: background var(--bw-dur-fast) var(--bw-ease),
              border-color var(--bw-dur-fast) var(--bw-ease),
              transform var(--bw-dur-fast) var(--bw-ease);
}
.bw-pill:hover { background: rgba(255,255,255,0.95); border-color: var(--bw-line-strong); }
.bw-pill:active { transform: translateY(1px); }

/* Square icon button */
.bw-icon-btn {
  width: 30px; height: 30px;
  display: inline-flex;
  align-items: center; justify-content: center;
  border-radius: var(--bw-r-sm);
  background: transparent;
  border: 1px solid var(--bw-line-subtle);
  color: var(--bw-fg-muted);
  cursor: pointer;
  font-family: var(--bw-font-sans);
  font-size: 14px;
  line-height: 1;
  transition: background var(--bw-dur-fast), color var(--bw-dur-fast), border-color var(--bw-dur-fast);
}
.bw-icon-btn:hover { background: var(--bw-bg-2); color: var(--bw-fg); border-color: var(--bw-line); }
.bw-icon-btn:active { transform: translateY(1px); }

/* Brand bubble — the ✦ toggle in the top-right corner */
.bw-brand-bubble {
  position: fixed; top: var(--bw-s-4); right: var(--bw-rail-right);
  width: 44px; height: 44px;
  z-index: 99996;
  border-radius: var(--bw-r-full);
  background: var(--bw-accent);
  color: #fff;
  display: flex; align-items: center; justify-content: center;
  font-family: var(--bw-font-sans); font-weight: 600; font-size: 18px;
  cursor: pointer; user-select: none;
  border: 0;
  box-shadow: 0 8px 22px rgba(0,47,167,0.30),
              0 0 0 1px rgba(12,10,8,0.08),
              inset 0 1px 0 rgba(255,255,255,0.18);
  transform: translate3d(var(--bw-rail-shift), 0, 0);
  transition: transform var(--bw-dur-slow) var(--bw-ease),
              opacity var(--bw-dur-med) var(--bw-ease),
              box-shadow var(--bw-dur-med) var(--bw-ease);
}
.bw-brand-bubble:hover {
  transform: translate3d(var(--bw-rail-shift), 0, 0) scale(1.06);
  box-shadow: 0 12px 30px rgba(0,47,167,0.38),
              0 0 0 1px rgba(12,10,8,0.10),
              inset 0 1px 0 rgba(255,255,255,0.22);
}
.bw-brand-bubble:active { transform: translate3d(var(--bw-rail-shift), 0, 0) scale(0.96); }
.bw-brand-bubble.is-hidden {
  transform: translate3d(var(--bw-rail-shift), 0, 0) scale(0.55);
  opacity: 0;
  pointer-events: none;
}
.bw-brand-bubble.is-hidden:hover { transform: translate3d(var(--bw-rail-shift), 0, 0) scale(0.55); }

/* DESIGN pill — lives left of the ✦ bubble on the same rail */
.bw-design-pill {
  position: fixed; top: var(--bw-s-4); right: calc(var(--bw-rail-right) + 56px);
  z-index: 99995;
  height: 36px;
  padding: 0 14px 0 12px;
  border-radius: var(--bw-r-full);
  background: rgba(255,253,248,0.82);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--bw-line);
  color: var(--bw-fg);
  display: flex; align-items: center; gap: var(--bw-s-2);
  font: 500 11.5px var(--bw-font-sans);
  letter-spacing: 1px;
  text-transform: uppercase;
  user-select: none;
  cursor: pointer;
  transform: translate3d(var(--bw-rail-shift), 0, 0);
  transition: transform var(--bw-dur-slow) var(--bw-ease),
              opacity var(--bw-dur-med) var(--bw-ease),
              background var(--bw-dur-fast) var(--bw-ease),
              border-color var(--bw-dur-fast) var(--bw-ease);
}
.bw-design-pill:hover { background: rgba(255,255,255,0.95); border-color: var(--bw-line-strong); }
.bw-design-pill:active { transform: translate3d(var(--bw-rail-shift), 0, 0) translateY(1px); }
/* Tuck the DESIGN pill out of the way while the chat drawer covers its rail. */
body.bw-chat-open .bw-design-pill {
  opacity: 0;
  pointer-events: none;
  transform: translate3d(var(--bw-rail-shift), 0, 0) scale(0.55);
}

/* ─────────────────────────────────────────────────────────
   Inputs
   ───────────────────────────────────────────────────────── */
.bw-input, .bw-textarea {
  width: 100%;
  box-sizing: border-box;
  padding: 7px var(--bw-s-3);
  background: var(--bw-bg-0);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-md);
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  font-size: 13px;
  line-height: 1.4;
  transition: border-color var(--bw-dur-fast), background var(--bw-dur-fast), box-shadow var(--bw-dur-fast);
}
.bw-input::placeholder, .bw-textarea::placeholder { color: var(--bw-fg-subtle); }
.bw-input:hover, .bw-textarea:hover { border-color: var(--bw-line-strong); }
.bw-input:focus, .bw-textarea:focus {
  border-color: var(--bw-accent);
  outline: none;
  box-shadow: 0 0 0 3px var(--bw-accent-soft);
}
.bw-textarea { font-family: var(--bw-font-mono); font-size: 12.5px; resize: vertical; min-height: 72px; }

/* Range slider — paper-friendly track + ink thumb */
.bw-range {
  -webkit-appearance: none; appearance: none;
  width: 100%;
  height: 18px;
  background: transparent;
  cursor: pointer;
}
.bw-range::-webkit-slider-runnable-track {
  height: 4px;
  background: var(--bw-bg-3);
  border-radius: var(--bw-r-full);
  border: 1px solid var(--bw-line-subtle);
}
.bw-range::-moz-range-track {
  height: 4px;
  background: var(--bw-bg-3);
  border-radius: var(--bw-r-full);
  border: 1px solid var(--bw-line-subtle);
}
.bw-range::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none;
  width: 14px; height: 14px;
  margin-top: -6px;
  background: var(--bw-fg);
  border: 1px solid var(--bw-line-strong);
  border-radius: var(--bw-r-full);
  box-shadow: 0 2px 4px rgba(12,10,8,0.18);
  transition: transform var(--bw-dur-fast) var(--bw-ease), background var(--bw-dur-fast);
}
.bw-range::-moz-range-thumb {
  width: 14px; height: 14px;
  background: var(--bw-fg);
  border: 1px solid var(--bw-line-strong);
  border-radius: var(--bw-r-full);
  box-shadow: 0 2px 4px rgba(12,10,8,0.18);
}
.bw-range:hover::-webkit-slider-thumb { transform: scale(1.12); }
.bw-range:active::-webkit-slider-thumb { background: var(--bw-accent); border-color: var(--bw-accent); }

/* Color swatch input */
.bw-color {
  width: 100%;
  height: 30px;
  padding: 3px;
  background: var(--bw-bg-0);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-sm);
  cursor: pointer;
  transition: border-color var(--bw-dur-fast);
}
.bw-color:hover { border-color: var(--bw-line-strong); }
.bw-color::-webkit-color-swatch-wrapper { padding: 0; }
.bw-color::-webkit-color-swatch { border: 0; border-radius: var(--bw-r-xs); }
.bw-color::-moz-color-swatch { border: 0; border-radius: var(--bw-r-xs); }

/* ─────────────────────────────────────────────────────────
   Chips, tabs, list rows
   ───────────────────────────────────────────────────────── */
.bw-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--bw-s-1);
  padding: 2px var(--bw-s-2);
  border-radius: var(--bw-r-full);
  background: var(--bw-bg-0);
  border: 1px solid var(--bw-line);
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-mono);
  font-size: 10.5px;
  line-height: 1.5;
}
.bw-chip--accent { background: var(--bw-accent-soft); border-color: transparent; color: var(--bw-accent); }

.bw-tabs {
  display: flex;
  gap: 2px;
  padding: 3px;
  background: var(--bw-bg-2);
  border: 1px solid var(--bw-line-subtle);
  border-radius: var(--bw-r-md);
}
.bw-tab {
  flex: 1;
  padding: 6px var(--bw-s-3);
  border-radius: var(--bw-r-sm);
  background: transparent;
  border: 0;
  color: var(--bw-fg-muted);
  font-family: var(--bw-font-sans);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background var(--bw-dur-fast), color var(--bw-dur-fast);
}
.bw-tab:hover { color: var(--bw-fg); }
.bw-tab[aria-selected="true"] { background: var(--bw-bg-0); color: var(--bw-fg); box-shadow: var(--bw-sh-sm); }

.bw-list-row {
  display: flex;
  align-items: center;
  gap: var(--bw-s-3);
  padding: 10px var(--bw-s-3);
  border-radius: var(--bw-r-md);
  border: 1px solid var(--bw-line-subtle);
  background: var(--bw-bg-0);
  color: var(--bw-fg);
  font-size: 13px;
  transition: background var(--bw-dur-fast), border-color var(--bw-dur-fast);
}
.bw-list-row:hover { background: var(--bw-bg-2); border-color: var(--bw-line); }
.bw-list-row + .bw-list-row { margin-top: var(--bw-s-2); }

.bw-divider { height: 1px; background: var(--bw-line-subtle); margin: var(--bw-s-3) 0; border: 0; }

/* ─────────────────────────────────────────────────────────
   Modal (backdrop + shell)
   ───────────────────────────────────────────────────────── */
.bw-backdrop {
  position: fixed; inset: 0;
  background: rgba(20,18,14,0.32);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  z-index: 99997;
  display: flex; align-items: center; justify-content: center;
  font-family: var(--bw-font-sans);
  animation: bw-fade-in var(--bw-dur-med) var(--bw-ease);
}
.bw-modal {
  background: var(--bw-bg-0);
  border: 1px solid var(--bw-line);
  border-radius: var(--bw-r-xl);
  box-shadow: var(--bw-sh-xl);
  color: var(--bw-fg);
  font-family: var(--bw-font-sans);
  animation: bw-pop-in var(--bw-dur-slow) var(--bw-ease);
}

/* ─────────────────────────────────────────────────────────
   Chat messages + notices
   ───────────────────────────────────────────────────────── */
.bw-msg {
  max-width: 86%;
  padding: 9px 13px;
  border-radius: var(--bw-r-lg);
  font-size: 13.5px;
  line-height: 1.5;
  word-wrap: break-word;
}
.bw-msg--user {
  align-self: flex-end;
  background: var(--bw-accent);
  color: #fff;
  border-bottom-right-radius: var(--bw-r-xs);
  box-shadow: 0 2px 8px rgba(0,47,167,0.24);
}
.bw-msg--assistant {
  align-self: flex-start;
  background: var(--bw-bg-0);
  color: var(--bw-fg);
  border: 1px solid var(--bw-line-subtle);
  border-bottom-left-radius: var(--bw-r-xs);
}
.bw-msg a { color: var(--bw-accent); text-decoration: underline; text-underline-offset: 2px; text-decoration-thickness: 1.5px; }

.bw-notice {
  padding: 9px 12px;
  border-radius: var(--bw-r-md);
  font-size: 12.5px;
  line-height: 1.45;
  border: 1px solid transparent;
  display: flex; align-items: center; gap: var(--bw-s-2);
}
.bw-notice--pending { background: var(--bw-warn-soft); border-color: rgba(154,100,0,0.28); color: var(--bw-warn-fg); }
.bw-notice--success { background: var(--bw-success-soft); border-color: rgba(15,122,60,0.26); color: var(--bw-success-fg); }
.bw-notice--danger { background: var(--bw-danger-soft); border-color: rgba(176,27,62,0.28); color: var(--bw-danger-fg); }

.bw-pulse {
  width: 8px; height: 8px;
  border-radius: var(--bw-r-full);
  background: currentColor;
  animation: bw-pulse 1.4s ease-in-out infinite;
  flex-shrink: 0;
}

/* ─────────────────────────────────────────────────────────
   Animations
   ───────────────────────────────────────────────────────── */
@keyframes bw-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes bw-pop-in {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes bw-slide-in-right {
  from { transform: translateX(100%); }
  to { transform: translateX(0); }
}
@keyframes bw-pulse {
  0%, 100% { opacity: 0.45; transform: scale(0.9); }
  50% { opacity: 1; transform: scale(1.05); }
}

/* ─────────────────────────────────────────────────────────
   Scrollbar (subtle, paper)
   ───────────────────────────────────────────────────────── */
.bw-scroll { scrollbar-width: thin; scrollbar-color: var(--bw-line-strong) transparent; }
.bw-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
.bw-scroll::-webkit-scrollbar-track { background: transparent; }
.bw-scroll::-webkit-scrollbar-thumb { background: var(--bw-line); border-radius: var(--bw-r-full); }
.bw-scroll::-webkit-scrollbar-thumb:hover { background: var(--bw-line-strong); }
`;
