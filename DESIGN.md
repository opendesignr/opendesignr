# OpenDesignr — DESIGN.md

The authoritative design system for OpenDesignr itself: marketing site, docs,
the overview HUD, the chat drawer, modals, dev-server chrome. **Not** the
user's canvas — a scaffolded canvas owns its own look via `tokens/tokens.json`
and `components/*.jsx`.

Implemented values live in `src/server/ui-tokens.ts` (exports `UI_TOKENS` +
`UI_TOKENS_CSS`, served at `/__opendesignr/ui-tokens.css`). If this document
disagrees with the CSS file, the CSS file wins and this doc is the one that
needs a patch.

Codename: **Studio Paper + Klein Blue**. Primary surface: light / white-
leaning warm paper. Secondary theme: dark (§ 14) — optional, tertiary in
importance.

```
Palette:   warm paper + warm-black ink + International Klein Blue (#002FA7)
Type:      Geist sans + Geist Mono
Radius:    4 / 6 / 8 / 12 / 16 px + full
Motion:    cubic-bezier(0.2, 0, 0, 1) @ 120 / 180 / 280 ms
Voice:     builder-to-builder, declarative, no SaaS adjectives
```

---

## Table of contents

1. [Design philosophy](#1-design-philosophy)
2. [Color system](#2-color-system)
3. [Typography](#3-typography)
4. [Spacing & layout](#4-spacing--layout)
5. [Elevation & surfaces](#5-elevation--surfaces)
6. [Borders & radius](#6-borders--radius)
7. [Iconography](#7-iconography)
8. [Motion system](#8-motion-system)
9. [Component recipes](#9-component-recipes)
10. [Content & voice](#10-content--voice)
11. [Imagery & illustration](#11-imagery--illustration)
12. [Accessibility](#12-accessibility)
13. [Responsive behavior](#13-responsive-behavior)
14. [Dark theme (secondary)](#14-dark-theme-secondary)
15. [Do's and don'ts — exhaustive](#15-dos-and-donts--exhaustive)
16. [Agent prompt guide](#16-agent-prompt-guide)

---

## 1. Design philosophy

### 1.1 The one-sentence thesis

OpenDesignr is a **quiet workbench for loud work**. The tool disappears so the
output (renders, boards, motion, handoff bundles) can be the hero. Every
design decision below is chosen to reduce visual noise in the chrome so the
user's artboards — which may be any color, any density, any aesthetic — sit
calmly inside.

### 1.2 Reference points (what we borrow from)

- **Muji packaging** — cream-white surfaces, warm-black type, no decoration
  beyond what a thing needs to be used.
- **Draft paper & studio notebooks** — subtle dot grids, pencil-weight ink,
  tactile feel without skeuomorphism.
- **Dieter Rams / Braun** — one loud color per product, everything else
  neutral; geometry trusted to do the work.
- **Yves Klein's 1957 IKB exhibition** — the argument that a single
  pigment, chosen and deployed with conviction, is louder than any palette.

### 1.3 Reference points (what we deliberately avoid)

- Generic SaaS cobalt gradients.
- Glassmorphism as surface decoration (it's a surface, not a sticker).
- Neon / cyberpunk accent washes.
- Cartoon rounded-everything — radii max at 16px for chrome (pills excluded).
- Dark mode as the default (a light-first tool respects the artboards inside).
- "Dashboard chrome" — no nav spine, no breadcrumb sedimentation, no
  status-bar of badges.

### 1.4 Three non-negotiable rules

1. **No pure black, no pure white.** The floor is warm-black ink
   (`#0E0D12`). The ceiling is warm paper (`#FBFAF6`). Pure `#000000` and
   `#FFFFFF` are reserved — see § 2.4 for the two allowed uses.
2. **One accent per screen.** Either the primary CTA *or* the ✦ brand
   bubble carries the Klein Blue load. Never both competing. If a screen
   has two "primary" actions, you have a design problem, not a color
   problem.
3. **No secondary accent hues on chrome.** Sage, honey, lavender, coral
   — these belong to the user's canvas palette in `tokens/tokens.json`
   and never leak into the tool UI. Semantic colors (success / warn /
   danger) exist for state, never decoration.

### 1.5 Density target

Low. Measured:

| Metric | Minimum | Typical | Reason |
|---|---|---|---|
| Page gutter (mobile) | 20 px | 24 px | fingers + fat-thumb reach |
| Page gutter (desktop) | 24 px | 32 px | keeps reading column legible |
| Panel padding | 16 px | 20 px | dock/drawer breathing room |
| Card padding | 12 px | 16 px | tight but scannable |
| Tap target | 30 px | 36–44 px | WCAG 2.5.5 minimum |
| Text line-height | 1.45 | 1.55 | paper-book reading pace |
| Section vertical rhythm (desktop) | 96 px | 128 px | let sections land |

---

## 2. Color system

### 2.1 Tokens — the full reference

Every color in the system exists as a CSS custom property (`--bw-*`) and
as a typed TypeScript field (`UI_TOKENS.color.*`). Never hard-code hex in
inline styles; always reference a token via class or var. If a value you
need is not in the table below, add a new token to `ui-tokens.ts` before
you ship, rather than branching the scale ad-hoc.

#### Surface scale (warm paper)

| Token | Hex | Role |
|---|---|---|
| `--bw-bg-0` | `#FBFAF6` | Page surface. Modal body. Default canvas behind everything. The warmest tier. |
| `--bw-bg-1` | `#F4F1EA` | Panel body, drawer body, alternating marketing section. First step off the page. |
| `--bw-bg-2` | `#EBE7DE` | Card fill, input trough, tab container, segmented-control fill. |
| `--bw-bg-3` | `#DED9CD` | Hover/pressed surface, range-slider track, disabled fill, skeleton shimmer base. |

#### Ink scale (warm-black with a faint blue tilt)

| Token | Hex | Role |
|---|---|---|
| `--bw-fg` | `#0E0D12` | Primary text, active icon, range thumb, heading color. |
| `--bw-fg-muted` | `#4A4852` | Secondary text, ghost-button label, metadata, inactive-tab label. |
| `--bw-fg-subtle` | `#817F8A` | Tertiary: placeholders, captions, timestamps, eyebrow labels, empty-state prose. |

Three tiers is the entire ink scale. Do not introduce a fourth ("more
muted than subtle"). If you need less weight, reduce font-size or weight,
not opacity.

#### Line scale (warm-black low-alpha)

| Token | Value | Role |
|---|---|---|
| `--bw-line-subtle` | `rgba(12,10,8,0.06)` | Card border, tab container, list-row rest, divider on `--bw-bg-0`. |
| `--bw-line` | `rgba(12,10,8,0.12)` | Default border (buttons, panels, inputs, modal frame). |
| `--bw-line-strong` | `rgba(12,10,8,0.20)` | Hover border, kbd chrome, scrollbar thumb, selected-state border. |

Line colors are alpha-on-paper so they pick up whatever tint the surface
below has. Never substitute a solid gray — it will read flat and wrong.

#### Brand — International Klein Blue (IKB)

| Token | Hex / value | Role |
|---|---|---|
| `--bw-accent` | `#002FA7` | Primary CTA fill, user chat bubble fill, ✦ brand bubble, active link, focus ring, selected chip. |
| `--bw-accent-hover` | `#0039CC` | CTA hover only. Slightly lighter — not brighter. |
| `--bw-accent-press` | `#001F73` | CTA pressed. |
| `--bw-accent-soft` | `rgba(0,47,167,0.10)` | Focus glow (3px outer), accent chip bg, selected-tab highlight. |
| `--bw-accent-softer` | `rgba(0,47,167,0.05)` | Section wash on marketing, table row highlight, blockquote background. |
| `--bw-accent-rgb` | `0, 47, 167` | For dynamically composed `rgba()` calls — never re-derive from hex. |
| `--bw-accent-glow` | `0 10px 30px rgba(0,47,167,0.18)` | Attached drop shadow for IKB surfaces (CTA, bubble). Never on static cards. |

#### Selection

| Token | Hex | Role |
|---|---|---|
| `--bw-select` | `#1E40F0` | Slightly brighter blue for the board-selection gizmo on the overview — stands out on white artboards where `--bw-accent` gets lost. |
| `--bw-select-soft` | `rgba(30,64,240,0.12)` | Selection fill inside artboards. |

#### Drafting-paper grid (overview canvas background)

| Token | Value | Role |
|---|---|---|
| `--bw-grid-minor` | `rgba(12,10,8,0.09)` | Minor dot grid — every 8px. |
| `--bw-grid-major` | `rgba(0,47,167,0.14)` | Major dot grid — every 80px. A faint blue rhythm. |

#### Semantic (state only)

Semantic colors exist **solely** for state feedback: toast, inline
notice, validation message, status badge. Never use as decoration; never
color an icon "success-green because it's a checkmark".

| Scale | Full | Soft | Foreground (for text on soft) |
|---|---|---|---|
| **Success** | `--bw-success` `#0F7A3C` | `--bw-success-soft` `rgba(15,122,60,0.10)` | `--bw-success-fg` `#0A5A2D` |
| **Warn** | `--bw-warn` `#9A6400` | `--bw-warn-soft` `rgba(154,100,0,0.10)` | `--bw-warn-fg` `#6B4600` |
| **Danger** | `--bw-danger` `#B01B3E` | `--bw-danger-soft` `rgba(176,27,62,0.08)` | `--bw-danger-fg` `#7A1128` |

### 2.2 Role recipes

How roles compose into real UI.

| Role | Recipe |
|---|---|
| Primary CTA | `bg: --bw-accent`, `color: #FFFFFF`, border: 0, shadow: `inset 0 1px 0 rgba(255,255,255,0.18)` + `--bw-accent-glow` softened. Hover → `--bw-accent-hover`. Press → `--bw-accent-press`. |
| Secondary button | `bg: --bw-bg-0`, `color: --bw-fg`, border: 1px `--bw-line`. Hover → `bg: --bw-bg-2`, `border: --bw-line-strong`. |
| Ghost button | `bg: transparent`, `color: --bw-fg-muted`, border: 1px `--bw-line`. Hover → `bg: --bw-bg-2`, `color: --bw-fg`. |
| Danger button | `bg: transparent`, `color: --bw-danger`, border: 1px `--bw-line`. Hover → `bg: --bw-danger-soft`, `border: --bw-danger`. Used only for destructive confirm dialogs; never the default action. |
| Subtle destructive | Inline text link in `--bw-danger` with 1.5px underline at 2px offset. Not a button — the phrasing does the work. |
| Focus ring | Universal: `outline: 2px solid --bw-accent; outline-offset: 2px;`. On inputs also add `box-shadow: 0 0 0 3px --bw-accent-soft`. |
| Selected (tab, chip, list row) | `bg: --bw-bg-0` (if sitting in `--bw-bg-2` container), `color: --bw-fg`, `box-shadow: --bw-sh-sm`. |
| Selected (accent) | `bg: --bw-accent-soft`, `color: --bw-accent`, border: 0. For filter chips, tag chips. |
| Empty state | `color: --bw-fg-subtle`, italic optional, background left as surface. No full-page illustrations. |

### 2.3 Pairing rules

Not every ink + surface combination is legal. The matrix:

| Text | On `bg-0` | On `bg-1` | On `bg-2` | On `bg-3` | On `--bw-accent` |
|---|---|---|---|---|---|
| `--bw-fg` | ✅ | ✅ | ✅ | ⚠ avoid — too heavy | ❌ use `#FFFFFF` instead |
| `--bw-fg-muted` | ✅ | ✅ | ⚠ at 14px+ only | ❌ | ❌ |
| `--bw-fg-subtle` | ✅ at 13px+ | ✅ at 14px+ | ❌ | ❌ | ❌ |
| `--bw-accent` | ✅ | ✅ | ⚠ | ❌ | ❌ |
| `#FFFFFF` | ❌ | ❌ | ❌ | ❌ | ✅ the only allowed use |

### 2.4 The two allowed uses of pure `#FFFFFF`

1. Label on a `--bw-accent` fill (primary button text, user chat bubble
   text, ✦ bubble glyph).
2. The small inset highlight on primary buttons: `inset 0 1px 0
   rgba(255,255,255,0.18)`. Alpha only — still never a flat white.

Everywhere else, "white" means `--bw-bg-0`.

### 2.5 Data / visualization palette (auxiliary — only for charts)

If the site ever renders data visualizations (usage stats, benchmark
charts), use this ordered palette. Each color sits on warm paper at AA
contrast against `--bw-fg` labels, and has been picked to stay friendly
with IKB rather than compete.

| # | Name | Hex | Use |
|---|---|---|---|
| 1 | IKB | `#002FA7` | Primary series |
| 2 | Deep Indigo | `#3E3B94` | Secondary series |
| 3 | Slate Teal | `#1C5E6F` | Tertiary / comparison |
| 4 | Clay | `#9A4A3C` | Outlier / highlight |
| 5 | Moss | `#4E6A3B` | Positive delta |
| 6 | Ochre | `#8A6A1E` | Historical / baseline |

Rule: never use more than four series on one chart. If you have six
series, you have a chart problem.

### 2.6 Accessibility contrast quick-check

Verified AA / AAA at 14px+:

- `--bw-fg` on `--bw-bg-0`: **17.4:1** AAA ✅
- `--bw-fg-muted` on `--bw-bg-0`: **8.1:1** AAA ✅
- `--bw-fg-subtle` on `--bw-bg-0`: **4.6:1** AA ✅
- `--bw-accent` on `--bw-bg-0`: **9.5:1** AAA ✅
- `#FFFFFF` on `--bw-accent`: **9.5:1** AAA ✅
- `--bw-fg-subtle` on `--bw-bg-2`: **3.9:1** ⚠ (caption-size only, 12px+)

---

## 3. Typography

### 3.1 Typefaces

| Token | Stack |
|---|---|
| `--bw-font-sans` | `"Geist", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif` |
| `--bw-font-mono` | `"Geist Mono", ui-monospace, SFMono-Regular, Menlo, "Cascadia Mono", monospace` |

Geist is loaded from Google Fonts with `display=swap` — system fallback
renders immediately and swaps in without layout shift. Preload only the
weights actually used (400, 500, 600). If the network is unreachable,
fallback stays and the page still ships.

**Never pair a third typeface.** Serif is not in this system. A display
serif in a hero would break the "quiet workbench" thesis.

### 3.2 Marketing + docs scale

Fluid type via `clamp()` on Display and H1 only; all other sizes are
fixed to preserve rhythm.

| Role | Size | Weight | Tracking | Line-height | Usage |
|---|---|---|---|---|---|
| Display | `clamp(48px, 7vw, 80px)` | 600 | -0.03em | 1.02 | Hero headline only. One per page. |
| H1 | `clamp(36px, 5vw, 48px)` | 600 | -0.02em | 1.1 | Route title (e.g. `/docs`). |
| H2 | 28–32px | 600 | -0.015em | 1.2 | Section heading. |
| H3 | 18–20px | 600 | -0.01em | 1.3 | Card title, FAQ question. |
| H4 | 15px | 600 | 0 | 1.35 | Inline grouping label. |
| Body | 15–16px | 400 | 0 | 1.55 | Paragraph. |
| Small | 13px | 400 | 0 | 1.5 | Secondary copy. |
| Caption | 12px | 500 | 0.1px | 1.45 | Image captions, meta. |
| Eyebrow | 10.5px | 600 | 1.4px | 1.0 | Uppercase label above a heading. |
| Mono code | 13px | 400 | 0 | 1.55 | Code blocks, inline `<code>`. |

### 3.3 Tool-UI scale (matches the implemented `.bw-*` classes)

Do not reinvent — reuse the classes.

| Class | Size | Weight | Notes |
|---|---|---|---|
| `.bw-btn` | 12.5 px | 500 | Default button label, 0.1px tracking. |
| `.bw-btn--sm` | 11.5 px | 500 | Compact action row. |
| `.bw-btn--lg` | 13.5 px | 500 | Hero CTA inside a modal. |
| `.bw-input` | 13 px | 400 | Sans. |
| `.bw-textarea` | 12.5 px | 400 | **Mono**, resize vertical, min-height 72px. |
| `.bw-label` | 10.5 px | 600 | Uppercase eyebrow, 1.4px tracking, `--bw-fg-subtle`. |
| `.bw-hud` | 11.5 px | 400 | Mono, 0.2px tracking, mono chip for coords/board name. |
| `.bw-msg` | 13.5 px | 400 | Chat bubble body. |
| `.bw-chip` | 10.5 px | 400 | Mono, rounded-full tag. |
| `.bw-kbd` | 10.5 px | 400 | Mono, two-tone border chrome. |
| `.bw-pill` | 11.5 px | 500 | Uppercase, 1px tracking, rail badge. |

### 3.4 Prose rules

- **Left-align everything.** No justified text (uneven word-spacing is
  ugly at narrow widths). No centered body paragraphs (centering is for
  headlines and legal-bottom text only).
- **Measure ≤ 68ch.** Wider is hard to track. The reading-column
  utility class is `.bw-reading { max-width: 68ch; }`.
- **Drop-caps, small-caps, numeric variants — none of it.** If it needs
  Open Type tricks to read, the writing is the problem.
- **Paragraph spacing:** `margin-bottom: 1em` (i.e. the current font
  size). Don't stack two `<h2>`s without a paragraph between them.
- **Lists:** bullet items use `--bw-fg-muted` if they're examples or
  support; `--bw-fg` if they're equal-weight content. Bullet marker is a
  `·` (middle dot) for dense lists, standard disc for regular prose.
- **Numbered lists** use Geist Mono for the numeral so the period lines
  up cleanly.
- **Blockquotes**: `padding: 12px 16px; background: --bw-accent-softer;
  border-left: 2px solid --bw-accent; border-radius: 4px;`. Italic off —
  it's a quotation, not a tone.

### 3.5 Link styles

Universal inline link:

```css
a {
  color: var(--bw-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
  text-decoration-thickness: 1.5px;
  text-decoration-color: rgba(0, 47, 167, 0.4);
  transition: text-decoration-color var(--bw-dur-fast) var(--bw-ease);
}
a:hover { text-decoration-color: var(--bw-accent); }
a:visited { color: var(--bw-accent); }   /* no visited fade */
```

Nav links are **not** underlined; they're 500-weight with an active
indicator (2px IKB bar below, 24px wide, centered). Footer links are
underlined but in `--bw-fg-muted` to reduce weight.

### 3.6 Code typography

- Inline `<code>`: mono, 0.92em, `background: --bw-bg-2`, `padding: 1px
  6px`, `border-radius: 4px`, `color: --bw-fg`. Never highlight an
  inline code in accent color — the reader will think it's a link.
- Block code: mono, 13px, `padding: 14px 16px`, `background:
  --bw-bg-0`, 1px `--bw-line-subtle` border, `--bw-r-md` radius, a
  two-dot + three-filename "terminal chrome" row on top (§ 9.13).
- Syntax highlighting: use Shiki with a custom theme that maps tokens to
  our palette — keyword = `--bw-accent`, string = `#4E6A3B` (data palette
  Moss), comment = `--bw-fg-subtle` italic, number = `#8A6A1E`. Never
  import a pre-made "light theme" — it will fight the paper.

### 3.7 Numerals

Geist ships tabular-numeric variant. Always use `font-variant-numeric:
tabular-nums` on:

- Tables (so columns align).
- Code timestamps and coordinates in the HUD.
- Any place where a digit changes in place (timer, counter).

---

## 4. Spacing & layout

### 4.1 Base unit

**4 px.** Everything in the tool and site is a multiple of 4.

### 4.2 Spacing scale

| Token | Value |
|---|---|
| `--bw-s-1` | 4 px |
| `--bw-s-2` | 8 px |
| `--bw-s-3` | 12 px |
| `--bw-s-4` | 16 px |
| `--bw-s-5` | 20 px |
| `--bw-s-6` | 24 px |
| `--bw-s-7` | 32 px |
| `--bw-s-8` | 40 px |
| `--bw-s-9` | 48 px |
| `--bw-s-10` | 64 px |

Additionally for marketing-scale hero sections: **80, 96, 128 px** (use
`clamp()` between these and 48–64 on mobile).

### 4.3 Density per context

| Context | Padding | Gap between items | Row height |
|---|---|---|---|
| Button | 7px / 12px vert/horiz | — | 30–36 px |
| Input | 7px / 12px | — | 30–36 px |
| Card | 12–16 px | 12 px | — |
| Panel | 16–24 px | 16 px | — |
| Drawer | 20–24 px | 16 px | — |
| List row | 10px / 12px | 8 px between rows | 40 px |
| Modal | 24–32 px | 16 px | — |
| Marketing section | 96–128 px vertical, 24–32 px horizontal | 32 px between groups | — |
| Table row | 10 px vertical | — | 36–40 px |

### 4.4 Container & grid (marketing + docs)

- **Max content width:** 1120 px. Anything wider is either a full-bleed
  section background or a specific "looks-at-scale" demo.
- **Reading column:** 68ch (≈ 620 px). Articles, doc pages.
- **Mobile gutter:** 20 px. **Desktop gutter:** 32 px.
- **Grid:** 12 columns desktop, 8 tablet, 4 mobile. 24 px gutter
  constant.
- **Hero:** asymmetric 7/5 split (text / visual). Never a centered hero.
- **Feature rows:** alternate 6/6 left/right. Four rows in a row with
  the same orientation is a red flag — break the rhythm.
- **Feature cards:** three-up desktop (4/4/4), two-up tablet, one-up
  mobile.

### 4.5 Section background alternation

The homepage should alternate surface tiers so the eye finds rhythm:

```
hero          → bg-0
problem       → bg-0
feature 1     → bg-1
feature 2     → bg-0
feature 3     → bg-1 with --bw-accent-softer wash
feature 4     → bg-0
feature 5     → bg-1
…
final CTA     → bg-1 with --bw-accent-softer wash
footer        → bg-1
```

Never two adjacent sections of identical surface tier — if a two-section
transition needs to feel continuous, use a thin `--bw-line-subtle`
divider instead.

### 4.6 Breakpoints

| Name | Min width | Columns | Gutter | Type scale |
|---|---|---|---|---|
| `xs` (default mobile) | 0 | 4 | 20 px | base |
| `sm` | 640 px | 4 | 24 px | base |
| `md` | 768 px | 8 | 24 px | +1 step |
| `lg` | 1024 px | 12 | 32 px | +1 step |
| `xl` | 1280 px | 12 | 32 px | +1 step |
| `2xl` | 1536 px | 12 | 32 px (content still capped at 1120) | — |

---

## 5. Elevation & surfaces

### 5.1 Four elevation tiers

All shadows are warm-black low-alpha layered with a hairline 1px border
alpha to give the "paper cut" feel.

| Token | Value | Use |
|---|---|---|
| `--bw-sh-sm` | `0 1px 2px rgba(12,10,8,0.05), 0 0 0 1px rgba(12,10,8,0.04)` | Selected tab, kbd, chip on a surface. |
| `--bw-sh-md` | `0 6px 16px rgba(12,10,8,0.08), 0 0 0 1px rgba(12,10,8,0.05)` | Panel, toolbar, dropdown. |
| `--bw-sh-lg` | `0 20px 44px rgba(12,10,8,0.12), 0 0 0 1px rgba(12,10,8,0.05)` | Dock, chat drawer, floating rail. |
| `--bw-sh-xl` | `0 40px 90px rgba(12,10,8,0.18), 0 0 0 1px rgba(12,10,8,0.06)` | Modal, confirm dialog, sheet. |

### 5.2 Accent glow (interactive IKB only)

`--bw-accent-glow: 0 10px 30px rgba(0,47,167,0.18)` attaches to
the ✦ brand bubble and primary CTAs **only**. Never on a static card,
never on a heading, never on an image.

### 5.3 Glass surfaces (used sparingly)

Backdrop-filter is reserved for three specific surfaces — dock, HUD
chip, rail pill. Recipe:

```css
.bw-dock {
  background: rgba(255, 253, 248, 0.82);
  backdrop-filter: blur(14px) saturate(1.2);
  -webkit-backdrop-filter: blur(14px) saturate(1.2);
  border: 1px solid var(--bw-line);
  box-shadow: var(--bw-sh-lg);
}
```

Rules:

- **Never stack** backdrop-filter surfaces (dock inside drawer inside
  modal). Pick one glass layer; everything else is opaque paper.
- **Always** include an opaque fallback for Firefox. If `backdrop-filter`
  is unsupported, fall through to `rgba(255, 253, 248, 0.98)` — paper
  stays paper.
- **Never** blur over a busy artboard without a scrim (0.6 alpha warm
  paper underneath) — the blur becomes noise.

### 5.4 Z-index scale

Don't invent z-indexes. Use the scale:

| Token | Value | Layer |
|---|---|---|
| `--bw-z-base` | 0 | Default flow. |
| `--bw-z-sticky` | 10 | Sticky nav. |
| `--bw-z-dropdown` | 100 | Menus. |
| `--bw-z-overview-rail` | 99990 | Overview chrome (rail pill, HUD chips). |
| `--bw-z-brand` | 99996 | ✦ brand bubble. |
| `--bw-z-backdrop` | 99997 | Modal backdrop. |
| `--bw-z-modal` | 99998 | Modal shell. |
| `--bw-z-toast` | 99999 | Top-most transient feedback. |

---

## 6. Borders & radius

### 6.1 Radius scale

| Token | Value | Use |
|---|---|---|
| `--bw-r-xs` | 4 px | Kbd, tiny chip, color swatch inner. |
| `--bw-r-sm` | 6 px | Icon button, small button, range thumb border. |
| `--bw-r-md` | 8 px | Default button, card, input, list row, tab. |
| `--bw-r-lg` | 12 px | Panel, dock, drawer, large button. |
| `--bw-r-xl` | 16 px | Modal, hero card, feature card. |
| `--bw-r-full` | 9999 px | Pill, chip, circular icon, round bubble. |

**Rule:** no radius > 16 px on rectangular chrome. Over-rounded feels
cartoonish and fights the tool's voice. Pills/circles are exempt because
they commit fully to the round shape.

### 6.2 Borders

- **Default weight:** 1 px. 2 px only for focus rings, drop bars under
  active nav links, and the motion filmstrip sprocket frame.
- **Color:** always an alpha from § 2.1 line scale. Never a solid gray.
- **Border radius + border interaction:** use `box-sizing: border-box`
  religiously so 1px borders don't expand layouts.

---

## 7. Iconography

### 7.1 Library

Use **Lucide** icons. Inline SVG, `stroke="currentColor"`, `fill="none"`
except for ✦ and filled-state toggles. Never icon fonts.

### 7.2 Sizes

| Context | Size |
|---|---|
| Inline with 13px body text | 14 px |
| Inline with 15–16px body | 16 px |
| Button icon (adjacent to label) | 14 px |
| Standalone icon button | 18 px inside a 30 px button |
| Section decorative | 20–24 px |
| Hero / empty state | never — use an illustration, not a big icon |

### 7.3 Stroke

`stroke-width: 1.75` universal. 1.5 looks fragile at small sizes; 2
looks clunky next to Geist's medium weight.

### 7.4 Alignment rules

- Icons sit **optically centered**, not geometrically. A heart icon
  needs a hair of margin bottom because the visual mass is in the top.
  Lucide handles this; trust the SVG.
- Adjacent to text, icons anchor to `text-baseline`-ish: roughly
  `translateY(-1px)` from center if the icon reads bottom-heavy.
- Icons **inherit color** from `currentColor` — never hard-code.

### 7.5 The ✦ mark

OpenDesignr's only brand glyph. Six-pointed sparkle. Used:

- In the ✦ brand bubble (filled white on IKB).
- Alongside the `OpenDesignr` wordmark in the nav (18px IKB glyph next to
  18/600 Geist sans wordmark).
- As a favicon / apple-touch-icon (IKB on `#FBFAF6`).
- Never decoratively inside body copy.

---

## 8. Motion system

### 8.1 One curve

`--bw-ease: cubic-bezier(0.2, 0, 0, 1);` — sharp start, gentle settle.
Every transition in the system uses this curve. No bouncy curves, no
linear except for indeterminate-progress sweeps.

### 8.2 Three durations

| Token | Value | Use |
|---|---|---|
| `--bw-dur-fast` | 120 ms | Button hover, input focus, color tint. |
| `--bw-dur-med` | 180 ms | Fade, opacity shifts, small-scale transforms. |
| `--bw-dur-slow` | 280 ms | Pop-in, rail slide, drawer open/close. |

Above 280 ms, the interaction feels slow. Below 120 ms, the change
reads as a jump cut — fine for instant states (selected chip) but not
for hovers.

### 8.3 Motion patterns

#### Enter (small — chip, toast, tooltip)

```
opacity: 0 → 1
transform: translateY(4px) → translateY(0)
duration: var(--bw-dur-med)
```

#### Enter (surface — modal, drawer, sheet)

```
opacity: 0 → 1
transform: translateY(8px) scale(0.98) → translateY(0) scale(1)
duration: var(--bw-dur-slow)
```

Keyframe in CSS:

```css
@keyframes bw-pop-in {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
```

#### Exit

Always faster than enter. A modal enters at 280 ms and exits at 180 ms
— the perception is that dismissals respect you.

#### Slide-in-right (drawer)

```
transform: translateX(100%) → translateX(0)
duration: var(--bw-dur-slow)
```

Backdrop fades in parallel over 180 ms.

#### Pulse (status dots)

```
0%, 100% { opacity: 0.45; transform: scale(0.9); }
50%      { opacity: 1;    transform: scale(1.05); }
duration: 1.4s ease-in-out infinite
```

Used for pending-state notices and the live-reload pulse. **Disable
under `prefers-reduced-motion: reduce`.**

#### Press (buttons)

Translate 1 px down on `:active`. Never scale. Never combine with shadow
change — shadow would lag.

### 8.4 Choreography rules

- **Only one thing moves at a time** per interaction. If a card flips and
  its shadow grows and its border shifts color, that's three concurrent
  animations and the eye loses the point.
- **Enter animations** run on mount / state change. **Exit animations**
  run on unmount. Don't animate a thing both in and out on the same
  state change — pick which transition matters.
- **Stagger** lists with 30–50 ms increments. Longer (100 ms+) feels
  sluggish; shorter reads as unintentional.
- **No autoplay scroll-jacking.** If the user hasn't scrolled, don't
  parallax. Reserve scroll-driven animation for the typewriter quickstart
  demo only.

### 8.5 `prefers-reduced-motion`

Respect it globally.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: var(--bw-dur-fast) !important;
  }
  .bw-pulse { animation: none; opacity: 1; }
}
```

Color transitions at `--bw-dur-fast` remain (120 ms) — those read as
instant polish, not motion. Slide-ins collapse to fade-only.

---

## 9. Component recipes

Every component below has a class already implemented in
`UI_TOKENS_CSS`. The marketing site imports the same stylesheet; **do
not re-implement any component from scratch**. Extend via modifier
classes if you need a new variant.

### 9.1 Button — `.bw-btn`

Default: `bg: --bw-bg-0; color: --bw-fg; border: 1px --bw-line; padding:
7px 12px; radius: 8px; font: 500 12.5px Geist`.

Modifiers (compose):

- `.bw-btn--sm` — padding 4px 8px, 11.5px text, 6px radius.
- `.bw-btn--lg` — padding 10px 16px, 13.5px text.
- `.bw-btn--primary` — IKB fill, white text, accent glow.
- `.bw-btn--ghost` — transparent, muted text, border stays.
- `.bw-btn--danger` — transparent + danger color + danger-soft hover.

States:

| State | Change |
|---|---|
| `:hover` | Secondary: `bg: --bw-bg-2`, `border: --bw-line-strong`. Primary: `bg: --bw-accent-hover`. |
| `:active` | `transform: translateY(1px)`. |
| `:focus-visible` | Universal outline: 2px IKB, 2px offset. |
| `[disabled]` | `opacity: 0.5`, `pointer-events: none`. Labels never gray out — the opacity handles it. |
| Loading | Append a `.bw-spinner` (8px circle with 1.5px IKB arc, 0.7s linear rotation). Disable clicks; keep the label visible for context. |

Never animate the width of a button on state change. Keep the reserved
space (label + optional spinner).

### 9.2 Icon button — `.bw-icon-btn`

30×30 px, `--bw-r-sm`, transparent, `--bw-line-subtle` border, `--bw-fg-
muted` color, 14 px icon inside. Hover paints to `--bw-bg-2` and darkens
to `--bw-fg`. Used for: close, more-menu, copy, expand, collapse.

**Hit target:** the visible 30 px is fine for mouse; on touch surfaces,
wrap in a 44×44 `padding` box to meet WCAG.

### 9.3 Pill — `.bw-pill`

36 px tall, fully rounded, translucent warm paper + blur, `--bw-line`
border. Uppercase 11.5 px label, 1 px tracking. Used for rail badges
(DESIGN pill, theme-toggle pill).

### 9.4 Chip — `.bw-chip`

Inline tag. `bg: --bw-bg-0`, `border: 1px --bw-line`, mono 10.5 px,
padding 2/8 px. Variants:

- `.bw-chip--accent` — soft IKB fill, no border, IKB text. For selected
  tags, "new" labels.
- `.bw-chip--success` / `--warn` / `--danger` — soft semantic fill with
  matching `-fg` text.

### 9.5 Input — `.bw-input` / `.bw-textarea`

Full-width, padding 7/12 px, `bg: --bw-bg-0`, 1px `--bw-line` border,
8 px radius, 13 px Geist. Textarea is **mono** 12.5 px, min-height 72
px, resize vertical.

Focus: border shifts to `--bw-accent`, outline is removed, box-shadow
adds a 3 px `--bw-accent-soft` glow. Never use the native `:focus`
outline plus our ring — duplicate rings look amateur.

Placeholder: `--bw-fg-subtle`. Never placeholder-as-label; always pair
with a `<label>` even if visually hidden.

Error state: border `--bw-danger`, shadow `0 0 0 3px rgba(176,27,62,
0.12)`. Error message below in 12 px `--bw-danger-fg` text, 4 px margin.

### 9.6 Range slider — `.bw-range`

4 px track on `--bw-bg-3`, 14 px ink thumb with warm shadow. Active
thumb flips to `--bw-accent` + matching border. Full code in
`ui-tokens.ts`.

### 9.7 Color swatch — `.bw-color`

30 px tall, 3 px inner padding so the swatch sits cleanly; 1 px
`--bw-line` border, `--bw-r-sm` radius. Hover strengthens border only.

### 9.8 Panel — `.bw-panel` / `.bw-card` / `.bw-dock`

Three surface tiers. See § 5. Use `.bw-panel` for anything with its own
internal structure (multiple sections, header + body). Use `.bw-card`
for atomic units. Use `.bw-dock` only for floating chrome.

### 9.9 HUD — `.bw-hud`

Compact mono chip for at-a-glance info: board coords, zoom level, frame
count. Always translucent, always mono, never more than 24 characters
wide. If you need more, it's a panel, not a HUD.

### 9.10 Chat message — `.bw-msg--user` / `.bw-msg--assistant`

The one place IKB shows up in volume. User bubble is `--bw-accent` fill,
white text, asymmetric `bottom-right-radius: 4px`. Assistant bubble is
`--bw-bg-0`, 1 px `--bw-line-subtle` border, `bottom-left-radius: 4px`.

Max width 86% of container. Never fill the whole row — the asymmetry is
what reads as "conversation".

### 9.11 Notice — `.bw-notice`

Inline feedback. Three variants: `--pending` (warn soft), `--success`,
`--danger`. 9/12 px padding, 8 px radius, icon + text + optional pulse
dot. Used in the chat drawer for tool calls and job status.

### 9.12 Tabs — `.bw-tabs` / `.bw-tab`

Segmented control look: container is `--bw-bg-2` with 1 px
`--bw-line-subtle` border and 3 px inner padding; active tab pulls
`--bw-bg-0` up with `--bw-sh-sm`. Inactive tabs are `--bw-fg-muted`;
hover darkens to `--bw-fg`; active is `--bw-fg`.

### 9.13 Terminal / code block chrome (marketing + docs)

A mono block with a top chrome row: three 12 px circles in `#E5E1D7`,
`#DED9CD`, `#C9C2B2` (warm-paper grays — **never** red/yellow/green
stoplight). Followed optionally by a centered filename in 11 px mono
`--bw-fg-subtle`. Copy button top-right (`.bw-icon-btn`).

Code body: `--bw-bg-0`, 1 px `--bw-line-subtle`, mono 13 px, Shiki
theme. Line numbers are optional, rendered in `--bw-fg-subtle` mono
with a 2 px right padding to the code itself.

### 9.14 Paper frame (marketing image wrapper)

Every embedded render/screenshot/artboard on the site sits inside a
paper frame:

```
outer: padding 16px; background: --bw-bg-1; border: 1px --bw-line;
       border-radius: --bw-r-lg; box-shadow: --bw-sh-md;
image: border-radius: --bw-r-md; display: block; width: 100%;
```

This mimics the overview's board-in-iframe look and unifies
heterogeneous AI-generated imagery.

### 9.15 Modal — `.bw-backdrop` / `.bw-modal`

Backdrop: `rgba(20,18,14,0.32)` + 6 px blur, fade-in 180 ms. Modal
shell: `--bw-bg-0`, 1 px `--bw-line`, `--bw-r-xl` (16 px),
`--bw-sh-xl`, pop-in 280 ms.

Max-width 560 px for confirm dialogs, 720 px for content dialogs,
full-sheet on mobile (slide-up from bottom instead of pop-in).

### 9.16 Toast (new, specify in case the agent builds one)

Top-right, stacked. Each toast: `.bw-card` with 12/16 padding, icon +
text + close button. Auto-dismiss at 4 s for success, 6 s for warn, 8 s
for danger. Enter: slide-in-right 280 ms. Exit: fade + translateX 180
ms.

### 9.17 Skeleton loaders

Use 1 rem lines of `--bw-bg-3` fill with a soft shimmer: linear-gradient
from `--bw-bg-3` through `rgba(255,253,244,0.6)` back to `--bw-bg-3`,
2 s linear infinite. Avoid spinners for content-load states — skeletons
read calmer.

---

## 10. Content & voice

### 10.1 Principles

1. **Builder-to-builder.** The reader is a developer who orchestrates
   AI agents. Assume they read `README.md`s for fun.
2. **Declarative over aspirational.** "OpenDesignr renders a PNG." —
   not "OpenDesignr empowers creators to unlock pixel-perfect output".
3. **Concrete over generic.** "One 320 ms Playwright screenshot." —
   not "lightning-fast rendering".
4. **Short sentences.** Fewer than 20 words, ideally. Long sentences in
   docs paragraphs are fine; long sentences in marketing copy are a
   smell.
5. **Tables, code blocks, and CLI snippets outweigh paragraphs.** The
   site should feel like a well-edited README.

### 10.2 Voice — allowed / forbidden

**Allowed:**

- Developer Twitter one-liners: *"Files are the UI."*, *"The agent sees
  the pixels it just produced."*, *"Your agent has a sketchbook now."*
- Direct second person: *"You scaffold a canvas. You edit a file. The
  browser reloads."*
- Imperative in docs: *"Run `opendesignr init`. Open
  `boards/hello.jsx`. Start typing."*
- Dry humor in empty states: *"No boards yet. `opendesignr add hello`
  to begin."*

**Forbidden:**

- *Unlock / empower / revolutionize / game-changing / next-generation /
  supercharge / transform / elevate / 10x.*
- *"AI-powered"* as a standalone phrase — say *"canvas for AI
  agents"* or *"driven by your agent"* instead.
- *"Seamlessly"* / *"seamless"* — almost always untrue.
- Exclamation marks in body copy. One allowed per page at most, and
  only in quotes.
- Trailing ellipses in CTAs (*"Get started…"*).

### 10.3 Tone per surface

| Surface | Tone |
|---|---|
| Homepage hero | Confident, poetic one-liner. Punch then breath. |
| Feature sections | Direct, concrete, with real commands. |
| Docs | Instructional. No hedging. Use *"use"*, *"run"*, *"add"*. |
| Errors | Honest + actionable. *"Couldn't find board `og-card`. Run `opendesignr list` to see what's scaffolded."* — never *"Oops! Something went wrong."* |
| Empty states | One line of context + one CTA. |
| Loading | A verb, not a noun. *"Rendering…"* (the one permitted ellipsis, because it's literally a duration). |
| Success confirmation | Past tense, quiet. *"Saved."* *"Rendered."* Not *"Awesome!"*. |
| Tooltips | One sentence, 10 words. *"Copy the board URL with current params."* |

### 10.4 Numerals, punctuation, dates

- **Numerals:** spell out zero through nine in prose; use digits from
  10 onward. In tables and code, always digits.
- **Em-dashes** no spaces (`—like this`). En-dashes for ranges (`2020–
  2024`). Hyphens for compound adjectives (`zero-build`).
- **Oxford comma** on.
- **Dates** ISO-ish in metadata (`2026-04-23`) and natural in prose
  (`April 23, 2026`).
- **Code identifiers** always mono, never quoted in body unless the
  quote is part of the syntax.

### 10.5 CTA patterns

| Purpose | Copy |
|---|---|
| Primary on hero | *"Get started"* |
| Primary on final CTA | *"Get started on GitHub →"* |
| Secondary | *"View the docs"*, *"Read the README"* |
| Tertiary link | *"See how MCP works →"* |

Never *"Click here"*, *"Learn more"*, *"Download now"*. Always verb +
object.

---

## 11. Imagery & illustration

### 11.1 The three image categories

1. **Product screenshots** — real captures of the overview, chat drawer,
   canvas board. Wrap in a paper frame (§ 9.14). Crop tight — no macOS
   window chrome unless the dot row is the terminal chrome we drew
   ourselves.
2. **Editorial illustrations** — AI-generated for marketing sections.
   Must match the brief in § 11.2.
3. **Diagrams** — technical (MCP hookup, SSE wire). Flat, warm paper
   background, single IKB accent, handwritten annotations in warm-black
   ink.

### 11.2 AI-generated image brief (apply to every image slot)

Every generation prompt must include:

- Background: warm off-white paper (`#FBFAF6`).
- Ink: warm-black (`#0E0D12`).
- Accent: International Klein Blue (`#002FA7`) — used **once** in the
  composition. A single blue element draws the eye.
- Style: clean vector illustration, soft warm shadows, flat colors.
- Explicit **no**s: no gradients, no glassmorphism, no neon, no stock-
  photo people, no 3D renders with blurry highlights, no "AI sheen".
- Type in image: Geist or Geist Mono — if the tool supports font
  control, request it; if not, say "a clean modern sans" and "a clean
  modern monospace".
- Aspect and pixel target stated explicitly (e.g. "16:10, 1920×1200").

### 11.3 What never appears

- Stock photos of people high-fiving at laptops.
- Dashboards with fake charts that don't correspond to anything.
- 3D isometric "metaverse" devices.
- Robots or brains as metaphors for AI.
- Lens-flare, bokeh, film grain overlays.

### 11.4 Favicons and social

- `favicon.svg`: ✦ glyph in IKB on `#FBFAF6`, 32 square viewport.
- `apple-touch-icon.png`: same, padded to 180 px, with `--bw-r-xl`
  corners baked in.
- Open Graph default (1200×630): wordmark + one-line tagline + ✦,
  centered, warm paper background, 1 px `--bw-line-subtle` border.

---

## 12. Accessibility

### 12.1 Contrast minimums

Already spot-checked in § 2.6. Per-component targets:

| Element | Minimum ratio |
|---|---|
| Body text (15–16 px) | 4.5:1 (AA) |
| Small text (< 14 px) | 7:1 (AAA preferred) |
| Large text (18.66 px+) or bold 14 px+ | 3:1 |
| Interactive control boundaries (button border, input border vs. page) | 3:1 |
| Icon-only buttons against their background | 3:1 |
| Focus ring vs. adjacent colors | 3:1 |

### 12.2 Focus states

Every interactive element is reachable by keyboard and shows a 2 px IKB
outline at 2 px offset on `:focus-visible`. Never remove outlines
without replacement. Inputs add a 3 px soft glow in addition.

### 12.3 Keyboard shortcuts

| Key | Action |
|---|---|
| `Tab` / `Shift+Tab` | Standard focus traversal. |
| `Enter` | Submit focused button / form. |
| `Space` | Toggle focused checkbox / switch. |
| `Esc` | Close modal / drawer / dropdown. |
| `/` | Focus chat drawer input (when drawer open). |
| `g d` | Go to docs (marketing site). |
| `g m` | Go to MCP page. |
| `?` | Show keyboard-shortcut overlay. |

All chord shortcuts must be declared in the `?` overlay — never
undocumented.

### 12.4 Motion + sensory

- Respect `prefers-reduced-motion` globally.
- No color-only information. If a chart series or state is color-coded,
  it also has a label, pattern, or icon.
- Audio: none. If a future feature ships audio feedback, provide a mute
  toggle persistent in `localStorage`.
- Text can be resized to 200 % without breaking layout (no fixed
  `px`-heights on containers that hold text).

### 12.5 Forms

- Every input has an associated `<label>`.
- Required fields are marked with an asterisk **and** the word
  "required" in the description (not color alone).
- Error messages appear below the input in `--bw-danger-fg`, 12 px, with
  an `aria-describedby` link.
- Success states announce via `aria-live="polite"`.

### 12.6 Semantic HTML

- `<button>` for actions, `<a>` for navigation — never swap.
- `<h1>` → `<h2>` → `<h3>` in order; no skipping levels.
- Tables use `<thead>` / `<tbody>` and `<th scope>`.
- Use `<dialog>` for modals where supported, with a polyfill fallback.
- Use `<details>`/`<summary>` for FAQ.

---

## 13. Responsive behavior

Three breakpoints, one rule per surface.

### 13.1 Mobile (≤ 640 px)

- Single column, 20 px gutter.
- Hero collapses: headline → subhead → CTA stack → terminal chip → mosaic image below (not beside).
- ✦ bubble relocates to bottom-right corner, stays 44 px, keeps IKB glow.
- Chat drawer becomes a full-height bottom sheet, slides up from bottom.
- Nav collapses to hamburger → full-sheet menu.
- Type scale drops one step on H1, stays on H2 and body.
- Touch targets: range slider track thickens 4 → 6 px, thumb 14 → 18 px. Buttons min 44×44.

### 13.2 Tablet (641–1023 px)

- Two-column feature grids.
- Hero stays asymmetric but drops any artboard tilt on the mosaic image.
- Dock condenses: icons only, labels drop. Hover reveals label tooltip.
- Chat drawer is a side panel at 360 px wide with a scrim behind it.

### 13.3 Desktop (≥ 1024 px)

- Full 12-column grid, 32 px gutter, 1120 max content.
- Overview rail sits at 56 px right margin.
- Hero uses `clamp()` display type to its full 80 px ceiling.
- All hover states active (tooltips on icon buttons, menu expansions).

### 13.4 Fluid type

Only Display and H1 scale with viewport via `clamp()`. Everything else
is step-based because fluid body text makes reading rhythm unpredictable.

---

## 14. Dark theme (secondary)

Documented for completeness — the primary theme is light / white paper.
Users opt in via the moon/sun toggle in the top chrome, which sets
`body.bw-theme-dark`. The user's iframe boards are **never** affected;
auto-swapping artboards would break visual diff.

### 14.1 Tokens (only the ones that change)

| Token | Light | Dark |
|---|---|---|
| `--bw-bg-0` | `#FBFAF6` | `#0E0D12` |
| `--bw-bg-1` | `#F4F1EA` | `#17161C` |
| `--bw-bg-2` | `#EBE7DE` | `#1F1E26` |
| `--bw-bg-3` | `#DED9CD` | `#2A2932` |
| `--bw-fg` | `#0E0D12` | `#F4F1EA` |
| `--bw-fg-muted` | `#4A4852` | `#B9B6AF` |
| `--bw-fg-subtle` | `#817F8A` | `#7A7880` |
| `--bw-line-subtle` | `rgba(12,10,8,0.06)` | `rgba(255,253,244,0.06)` |
| `--bw-line` | `rgba(12,10,8,0.12)` | `rgba(255,253,244,0.14)` |
| `--bw-line-strong` | `rgba(12,10,8,0.20)` | `rgba(255,253,244,0.26)` |
| `--bw-accent` | `#002FA7` | `#002FA7` *(unchanged — identity)* |
| `--bw-accent-soft` | `rgba(0,47,167,0.10)` | `rgba(30,64,240,0.18)` |
| `--bw-grid-major` | `rgba(0,47,167,0.14)` | `rgba(0,47,167,0.28)` |

IKB is the constant. The system *is* paper + IKB; dark mode flips paper
to ink but refuses to abandon the blue.

### 14.2 Rules specific to dark

- Shadow alphas double (light warm-black doesn't read in dark — switch
  to `rgba(0,0,0,0.5)`–`rgba(0,0,0,0.8)` for equivalent perceptual
  weight).
- Glass surfaces use the dark bg at 0.72 alpha with the same 14 px blur.
- Links keep the underline at 2 px offset; text-decoration-color raises
  to 0.6 alpha for visibility.
- Images intended to be shown on light (hero mosaic, filmstrip) do not
  invert — display on a `--bw-bg-1` dark tile with their natural light
  paper background. The paper frame does the transition work.

---

## 15. Do's and don'ts — exhaustive

### 15.1 Color

- **Do** use CSS variables from `--bw-*` everywhere. No inline hex in
  style props.
- **Do** pair `--bw-accent` with an event — tap, focus, selection. Not
  with decoration.
- **Do** reserve `--bw-accent-softer` (5 %) for large area tints (section
  washes). Use `--bw-accent-soft` (10 %) only for small, bounded regions
  (chip bg, focus glow).
- **Don't** introduce a second brand hue. If a section needs a color, it
  needs content, not a color.
- **Don't** use pure `#fff` except on IKB fills.
- **Don't** use pure `#000` anywhere.
- **Don't** use opacity to fake a color. If you need `--bw-fg` at 50 %,
  you actually need `--bw-fg-muted` or `--bw-fg-subtle`.

### 15.2 Type

- **Do** use `font-variant-numeric: tabular-nums` on tables and HUDs.
- **Do** keep reading column ≤ 68ch.
- **Don't** mix Geist with a serif display. No serif in the system.
- **Don't** set body below 14 px on mobile.
- **Don't** center paragraphs; left-align always.

### 15.3 Layout

- **Do** alternate surface tiers between sections.
- **Don't** stack two adjacent sections of the same tier.
- **Don't** center-narrow a card that could be full-width in its
  section. If a card is 720 px wide and the section is 1120 px, you're
  wasting the frame.

### 15.4 Motion

- **Don't** use bouncy curves (`cubic-bezier` with overshoot). The tool
  voice is confident, not playful.
- **Don't** animate multiple properties concurrently in a single
  interaction.
- **Don't** autoplay parallax or scroll-jack.

### 15.5 Surfaces

- **Don't** stack backdrop-filter layers.
- **Don't** use `--bw-sh-xl` on anything that isn't modal-class.
- **Don't** attach accent glow to a static card.

### 15.6 Copy

- **Don't** use "unlock", "empower", "revolutionize", "supercharge",
  "elevate", "10x", "next-generation", "seamless".
- **Don't** use exclamation marks in body copy.
- **Don't** write CTAs without a verb.
- **Don't** hedge in errors. Say what broke and what to do.

### 15.7 Agent-specific

- **Don't** re-implement a component that already exists as `.bw-*`.
- **Don't** invent new color variables. Add to `ui-tokens.ts` if the
  system genuinely needs a role; branch the scale locally, never.
- **Don't** ship a design review without `grep`-ing for hardcoded hex
  in the diff.

---

## 16. Agent prompt guide

When an AI agent is asked to generate a OpenDesignr-branded surface
(landing section, doc page, dashboard tile, marketing image, social
card), paste the block below into the conversation. It is the minimum
bar to match the system without reading this entire document.

```
## OpenDesignr brand lock

Theme:     Light / white (warm paper). Dark theme secondary.
Surface:   var(--bw-bg-0)  #FBFAF6
Ink:       var(--bw-fg)    #0E0D12
Accent:    var(--bw-accent) #002FA7  ← International Klein Blue, used once per screen
Panels:    var(--bw-bg-1)  #F4F1EA
Cards:     var(--bw-bg-2)  #EBE7DE

Type:      Geist sans body / headings, Geist Mono for code, paths, tokens
Radius:    4 / 6 / 8 / 12 / 16 px + pill for badges
Shadow:    sm / md / lg / xl — warm-black low-alpha, 1px border layered in
Spacing:   4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64 px
Ease:      cubic-bezier(0.2, 0, 0, 1) at 120 / 180 / 280 ms
Focus:     2px IKB outline, 2px offset, 3px soft glow on inputs

Voice rules
- builder-to-builder, short declarative sentences, tables + code > prose
- no: unlock / empower / revolutionize / 10x / seamless / supercharge
- link: IKB, 1.5px underline at 2px offset
- errors: honest + actionable, no "oops"

Visual rules
- no pure #fff (except label-on-IKB)
- no pure #000
- one IKB element per screen — CTA or ✦ bubble, never both
- no secondary accent hues; sage/honey/lavender live in the user canvas, not here
- no gradients, no glassmorphism-as-decoration, no neon
- radii ≤ 16px on rectangular chrome; pills/circles exempt
- shadows are warm-black low-alpha; accent glow reserved for interactive IKB
- every image goes in a paper frame (16px padding, bg-1, sh-md, r-lg)

Component hygiene
- always reuse .bw-* classes from /__opendesignr/ui-tokens.css
- extend with modifiers (.bw-btn--new-variant), never fork the base rules
- never add a new color variable without adding it to ui-tokens.ts first

Motion
- one curve (the one above), three durations, respect prefers-reduced-motion
- only one property animates per interaction
- buttons translate 1px on :active, never scale

Image generation (for any AI image tool)
- background: warm paper (#FBFAF6)
- ink: warm-black (#0E0D12)
- accent: exactly one IKB (#002FA7) element
- style: clean vector, soft warm shadows, flat colors
- explicit NO: gradients, glassmorphism, neon, 3D renders, stock photos of people, brains/robots as AI metaphor, lens-flare, film grain
- always state aspect + target pixel size
```

End of DESIGN.md.
