# OpenDesignr — Marketing Site Build Brief

**Audience of this document:** an AI coding agent (Claude, Codex, Cursor, etc.)
that will build the full production marketing site for OpenDesignr in one shot.

**Your job:** ship a complete, production-grade static site. Zero placeholder
`lorem ipsum`. Zero "coming soon". Every section below exists on the final
site exactly as spec'd, using the voice / palette / typography declared here
and in `DESIGN.md` (adjacent file, authoritative for visual tokens).

> If anything in this file conflicts with `DESIGN.md`, **DESIGN.md wins** for
> color, type, spacing, shadow, radius, motion. This file owns *what goes
> where and why*.

---

## 0. TL;DR for the agent

- Build a **marketing site** (not docs, not app). One long homepage + docs
  stub + pricing-less.
- Stack: **Next.js 15 App Router + TypeScript + Tailwind** (preferred) *or*
  **Astro + TypeScript**. Pick one. No CMS; all copy inline.
- Pull all colors / spacing / shadow / type from the CSS variables in
  `DESIGN.md` § 2. Ship a single `globals.css` that mirrors the `--bw-*`
  custom properties and a Tailwind theme extension that reads them.
- Every image slot has an **exact generation prompt** ready to paste into
  your image tool. Generate them, save under `/public/og/`, wire them in.
- Hero render uses a literal OpenDesignr canvas screenshot style — the site
  demonstrates the tool by looking like its own output.
- Ship SEO (meta, OG, twitter, sitemap.xml, robots.txt), a11y
  (axe-clean, focus states match `DESIGN.md` §4 focus ring), performance
  (Lighthouse ≥ 95 all four).

---

## 1. What OpenDesignr actually is

One-sentence pitch (use verbatim in hero subhead):

> **OpenDesignr is a zero-build React canvas CLI for AI agents — scaffold a design project, live-edit JSX with auto-reload, export pixel-perfect PNGs, and let an agent drive the whole loop over MCP.**

### The problem it solves

Design tools are built for humans dragging shapes. Coding agents can't drag.
They can only read and write text. Every existing design tool — Figma,
Framer, Sketch, even Penpot — forces an agent to juggle file formats,
plugin APIs, or headless renderers. The agent never gets to *see* what it
just built.

OpenDesignr flips the contract:

1. **The canvas is a folder of files.** Boards are `.jsx`. Tokens are `.json`.
   An agent can `grep` to understand the surface area.
2. **Transpilation happens in the browser.** No Webpack, no Vite, no Next.
   The agent edits a file, a watcher triggers, the browser re-runs it in
   ~100ms. Zero build step.
3. **Render is a single MCP tool call.** The agent asks `render_board`, gets
   back a PNG *and* the file path — it literally sees the pixels it just
   produced and can iterate.

This is the loop the industry kept trying to simulate. OpenDesignr builds
it directly.

### Who it's for (in priority order)

1. **AI-first builders** running Claude Code / Cursor / Codex against a
   product. They want the agent to own the visual loop, not dictate to it.
2. **Solo founders and indie makers** shipping App Store screenshots,
   marketing renders, OG cards, landing visuals — on a deadline.
3. **Design engineers** who already live in React and are tired of
   round-tripping to Figma for static artboards.

Explicit non-audience: Figma power users shipping multiplayer UI specs,
production component libraries, or design-system-as-service teams. Those
tools exist and are good; OpenDesignr isn't competing.

### The eight load-bearing features

Each gets its own site section. Numbers map to § 5 (site structure).

| # | Feature | The sentence that proves it |
|---|---|---|
| 1 | **Zero-build React canvas** | "JSX in the browser via `@babel/standalone`. No bundler, no framework lock-in." |
| 2 | **Live-reload dev server** | "Chokidar watches, SSE pushes, a soft-reload swap preserves chat/overview state across edits." |
| 3 | **Overview with live sliders** | "Every board can expose `BOARD_CONTROLS` — sliders, color pickers, text inputs. Tweak values without a chat round-trip, URL-sharable." |
| 4 | **Pixel-perfect PNG export** | "Shared Playwright Chromium, per-board `clip`, any `deviceScaleFactor`. CI-ready." |
| 5 | **MCP server for agents** | "Stdio MCP with `list_boards`, `get_tokens`, `render_board`, `select_by_description`, `patch_selected_style`, and fourteen more tools. The agent sees the pixels it just produced." |
| 6 | **Chat drawer in the canvas** | "Ships with a first-class chat UI that speaks to Claude via the Agent SDK — no API key needed, reuses your Claude Code subscription." |
| 7 | **Design systems + skills** | "69 curated DESIGN.md templates, auto-loaded agent skills (`opendesignr-system`, `opendesignr-tokens`, `dotlottie-web`), and a catalog of community skills installable via CLI." |
| 8 | **Handoff + export bundles** | "Pack a board into a directory with JSX, tokens, shared components, a render PNG, and a `bundle.md`. Drop it into a Claude Code session on your production repo and ask it to port." |

### Motion + video layer (worth its own mention)

OpenDesignr also ships a **video composition engine**: scenes, `motion.jsx`
helpers, keyframed interpolation, and export to **MP4, GIF, or frame
sequence** via Playwright + ffmpeg. This is unusual for a "canvas tool"
— call it out in the motion section (§ 5.9).

### CLI surface area (reference for docs page)

```
opendesignr init [dir] [--force] [--no-skills]
opendesignr serve [--port N]
opendesignr render [--board X] [--out DIR] [--scale N] [--motion-at start|end|MS]
opendesignr add NAME [--from TEMPLATE]
opendesignr duplicate SRC DST
opendesignr rename SRC DST
opendesignr resize NAME WxH
opendesignr remove NAME
opendesignr handoff NAME --target "description"
opendesignr import <path-or-url>
opendesignr breakpoint add|remove|list
opendesignr auth
opendesignr skills install|list|remove|catalog|refresh-builtin
opendesignr design-system catalog|add <slug>|new <name>|list|remove <name>
opendesignr video add|remove|rename|add-scene|remove-scene|list|export
opendesignr export NAME --format png|jpeg|pdf|frames|gif|mp4|zip|agent|html|react|figma|vite|next
opendesignr mcp [--cwd DIR]
```

### Technical non-negotiables (link them on the site, don't hide)

- **Node ≥ 20**, MIT license.
- **Reuses Claude Code subscription** via `@anthropic-ai/claude-agent-sdk` —
  no separate API key required in the default path.
- **Uses OpenAI Codex + Anthropic SDKs** side-by-side (deps include both).
  A side-by-side provider mention on the site = honest marketing.
- **Playwright shared browser instance** → fast repeated renders.
- **Skills auto-discovered** from `.claude/skills/<name>/SKILL.md` — bundled
  ones ship via `init`.

---

## 2. Brand + Voice

Full visual system lives in `DESIGN.md` (Studio Paper + Klein Blue). Summary
so the agent doesn't have to context-switch:

- **Palette:** warm paper surfaces (`#FBFAF6` → `#DED9CD`), warm-black ink
  (`#0E0D12`), one accent — **International Klein Blue `#002FA7`** — used
  exactly once per screen as the primary CTA or the ✦ brand bubble, not both.
- **Type:** Geist (sans) + Geist Mono (code/paths/tokens). Load via Google
  Fonts `display=swap`.
- **Radius scale:** 4 / 6 / 8 / 12 / 16px + `pill` for badges.
- **Shadow:** warm-black low-alpha, 4 tiers. Accent glow *only* on IKB
  surfaces.
- **Motion curve:** `cubic-bezier(0.2, 0, 0, 1)` @ 120 / 180 / 280ms. No
  bouncy, no linear. 1px translate on `:active`, never scale.

### Voice (copy rules)

Builder-to-builder. No "unlock", "empower", "10x", "transform your
workflow". Real commands, real paths, real output. Short declarative
sentences. Tables and code blocks outweigh paragraphs.

Allowed swagger: one-liners that sound like developer Twitter. Example
templates we'll use below:
- "Files are the UI."
- "The agent sees the pixels it just produced."
- "Your agent has a sketchbook now."

Disallowed:
- "Supercharge your design workflow"
- "AI-powered canvas" (too generic — say *"canvas for AI agents"* instead)
- Any "revolutionize" / "game-changer" / "next generation"

### Tone of code blocks

The site should feel like it *is* a OpenDesignr board. Use monospace
liberally in hero, features, CLI section. Put real commands, real file
paths (`boards/og-card.jsx`, `tokens/tokens.json`), real output snippets.

---

## 3. Visual language cheat-sheet

(For the agent to implement per-section layouts without re-reading DESIGN.md.)

- Section background alternation: `bg-0` → `bg-1` → `bg-0` → `accent-softer
  wash` → `bg-0`. Never two identical adjacent sections.
- Grid: 12-col desktop, 4-col mobile, 24px gutter. Max content width
  `1120px`, reading column 68ch.
- Section vertical rhythm: 96–128px top/bottom padding desktop; 56–72px
  mobile.
- Cards use `--bw-bg-2` fill with `--bw-line-subtle` border, `--bw-r-md`
  (8px). Hover: border strengthens to `--bw-line`, no lift.
- Buttons: primary = IKB fill + white label + `--bw-accent-glow`; secondary
  = `.bw-btn--ghost` style (transparent + border).
- Every screenshot/render is embedded in a **paper frame**: 16px inner
  padding, 1px `--bw-line` border, `--bw-sh-md` shadow, `--bw-bg-1` background.
  This mimics the overview's board-in-iframe look and makes heterogeneous
  images feel unified.
- Every "terminal block" on the site is a mono code block with a three-dot
  macOS chrome row above (gray circles `#E5E1D7` / `#DED9CD` / `#C9C2B2`
  — not stoplight red/yellow/green; stays on brand).

---

## 4. Site structure

Routes (Next.js App Router assumed):

```
/                   → Long-form homepage (all sections below)
/docs               → Single-page CLI reference + quickstart (markdown rendered)
/mcp                → "Use OpenDesignr from Claude Code" page (install snippet + tool reference)
/legal/privacy      → Minimal privacy page (no tracking beyond Plausible if added)
/legal/license      → MIT license, verbatim
```

No pricing page (open source). No blog (yet). No "about us" (solo maintainer
— Ahmet Gül — credited in footer only).

Homepage order is:
1. Nav
2. Hero
3. "The problem" (4-line build)
4. Feature block 1: Zero-build canvas
5. Feature block 2: Live-reload + soft reload
6. Feature block 3: Overview + live sliders
7. Feature block 4: Playwright export
8. Feature block 5: MCP for agents
9. Feature block 6: Chat drawer
10. Feature block 7: Skills + design systems
11. Feature block 8: Handoff bundles
12. Motion + video section
13. CLI cheat sheet (visual)
14. Quickstart (terminal demo)
15. FAQ
16. Final CTA
17. Footer

---

## 5. Section-by-section content + image prompts

Every section below has: **purpose · layout · copy (verbatim) · image slot
prompt (if any)**.

### 5.1 Nav

- Fixed top, 64px tall, `--bw-bg-0` at 82% alpha + `backdrop-filter: blur(10px)`, bottom border `--bw-line-subtle`.
- Left: wordmark `OpenDesignr` in Geist 18px/600 + a ✦ mark in IKB immediately preceding, 22px.
- Center-right nav links: `Docs` · `MCP` · `GitHub`.
- Right: **Get started** primary button (IKB) linking to `#quickstart`.
- Mobile: hamburger → full-sheet menu, same links.

No image.

---

### 5.2 Hero

**Purpose:** convince a developer in 5 seconds.

**Layout:** asymmetric. Left 7 cols: headline, subhead, CTA pair, command
snippet. Right 5 cols: **board gallery mosaic** (see image slot below).

**Copy (verbatim):**

```
Eyebrow (10.5px label, 1.4px tracking, `fg-subtle`, uppercase):
  A design canvas for AI agents

Headline (display, clamp(48px, 7vw, 80px), weight 600, tracking -0.03em):
  Your agent has a sketchbook now.

Subhead (20px, 1.5 line-height, `fg-muted`, max-width 56ch):
  OpenDesignr is a zero-build React canvas CLI. Scaffold a design
  project, live-edit JSX in the browser, and let Claude or Codex drive
  the whole render loop over MCP.

Primary CTA:   Get started   (IKB filled)
Secondary CTA: View on GitHub → (ghost)

Below the CTAs, a mono terminal chip:
  $ npx opendesignr init my-canvas

Under the chip, 11.5px mono text, `fg-subtle`:
  macOS · Linux · Windows · Node ≥ 20 · MIT
```

**Image slot — hero mosaic** (place inside a `--bw-bg-1` card with 16px
padding, `--bw-sh-lg` shadow, `--bw-r-lg` radius, slight 2° tilt on desktop):

> **Image prompt:** "Overhead orthographic composition of a design canvas
> interface on warm off-white paper background (#FBFAF6). Four rounded-
> corner artboards arranged in a loose mosaic: (1) a mobile App Store
> screenshot with a deep-blue iPhone mockup, (2) an Open-Graph card with
> the word 'Ship it' in bold rounded sans-serif, (3) a square product
> render of a single white device against International Klein Blue
> (#002FA7) flat background, (4) a wide banner with abstract geometric
> shapes in sage, honey, lavender. Each artboard has a subtle 1px
> warm-black border and a soft warm shadow. Top-right corner shows a
> floating round IKB bubble with a ✦ glyph. Bottom-left corner shows a
> tiny mono-font HUD chip reading '1200 × 630'. Subtle drafting-paper
> dot grid visible between boards. No gradients, no glassmorphism, flat
> colors only. Feel: Muji notebook meets design studio. Resolution 1600×
> 1200, aspect ratio 4:3, render style: clean vector illustration with
> soft paper shadows."

Save to `/public/og/hero-mosaic.png`. Generate also `@2x` for retina.

---

### 5.3 "The problem"

Short transitional section. One-column centered, 640px max.

**Copy:**

```
Heading (H2, 32px, 600):
  Design tools were built for humans dragging shapes.

Paragraph (17px body, `fg-muted`):
  Coding agents can't drag. They can only read and write text. Every
  existing design tool makes the agent juggle file formats, plugin APIs,
  or headless renderers. The agent never gets to see what it just built.

Paragraph (17px, `fg`):
  OpenDesignr flips the contract: the canvas is a folder of .jsx files,
  transpilation happens in the browser, and render is one MCP call. The
  agent reads pixels back and iterates. That's the whole loop.
```

No image — deliberate breathing room.

---

### 5.4 Feature 1 — Zero-build React canvas

**Layout:** two-column, text-left (6 cols), code-right (6 cols).

**Copy left:**

```
Eyebrow: 01 · zero build
H2: JSX in the browser. No bundler in sight.
Body: React 18, ReactDOM, and @babel/standalone load from unpkg. Every
      board is a plain .jsx file, transpiled per-request in the browser.
      Components register themselves on window.* so boards just use <Card>
      without imports. Your agent can grep `components/` and know exactly
      what's available.
Bullet list (✓ 13px fg-muted, tight 8px gap):
  ✓ No Webpack, no Vite, no Next.js to fight
  ✓ Edit → reload in under 100ms
  ✓ Agents discover the surface area by reading files
```

**Code block right** (actual content, syntax-highlighted via shiki, Geist Mono):

```jsx
// boards/og-card.jsx
const { Box, Card, Text } = window;
const T = window.TOKENS;

function OgCard() {
  return (
    <Box width={1200} height={630} bg={T.color.cream}>
      <Card top={80} left={80} width={1040}>
        <Text size={96} weight={800} color={T.color.brand}>
          Ship it
        </Text>
      </Card>
    </Box>
  );
}

ReactDOM.createRoot(document.getElementById("root"))
  .render(<OgCard />);
```

No image beyond the code itself.

---

### 5.5 Feature 2 — Live-reload dev server

**Layout:** text-right (5 cols), visual-left (7 cols).

**Copy:**

```
Eyebrow: 02 · dev server
H2: Soft reload that keeps your state.
Body: Chokidar watches your project, an SSE connection pushes change
      events, and a custom soft-reload re-runs every script while
      preserving the chat drawer and overview state across edits. Full
      reload is the fallback, not the default.
Small print (mono 12px, fg-subtle):
  localhost:8765 · iframe-safe · per-origin 6-connection cap respected
```

**Image slot — "SSE wire"**:

> **Image prompt:** "Minimal technical diagram on warm paper (#FBFAF6).
> Left side: a stylized file icon labeled 'boards/hello.jsx' with a
> small pencil edit indicator. Middle: a horizontal pipe drawn in
> International Klein Blue (#002FA7) with three glowing dots travelling
> along it left-to-right, labeled 'SSE /__opendesignr/events'. Right
> side: a browser window frame showing a half-rendered artboard with a
> faint 'reloading' overlay. Below the pipe, tiny warm-black handwritten
> annotations: '~100ms', 'state preserved'. No gradients, flat colors,
> warm-black ink, one blue accent. Aspect 5:3, 1500×900, clean technical
> illustration style, generous whitespace."

Save `/public/og/sse-wire.png`.

---

### 5.6 Feature 3 — Overview + live sliders

**Layout:** full-bleed dark-ish section (`--bw-bg-1` wash), then a hero
screenshot of the overview with a right-panel controls card floated over
it, slight lift via `--bw-sh-lg`.

**Copy:**

```
Eyebrow: 03 · overview
H2: Every board, zoomable on one canvas. Every param, a live slider.
Body: The overview page hosts each board in its own iframe on a pan/zoom
      canvas. If a board exposes BOARD_CONTROLS — padding, colors, text,
      booleans, selects — the right-side panel renders them as live
      inputs. Drag a slider, the board repaints. Tweaked values persist
      in the URL, so a link is a configuration.
Code chip (mono 12px, inside a small paper frame):
  window.BOARD_CONTROLS = {
    padding: { type: "range", min: 0, max: 120, default: 48 },
    bg:      { type: "color", default: T.color.cream },
    heading: { type: "text",  default: "Ship it" },
  };
```

**Image slot — "overview screenshot"**:

> **Image prompt:** "Product screenshot mockup of a design canvas
> overview interface on warm paper background (#FBFAF6) with a subtle
> drafting-paper dot grid. Six diverse artboards tiled in a loose
> 3×2 arrangement at varying zoom levels: an iPhone App Store screenshot,
> a square product render, a wide hero banner, an OG card, a mobile
> onboarding screen, a data dashboard tile. Each board has a 1px warm-
> black border, soft warm shadow, and a tiny label below in monospace
> font. Top-right corner shows a floating round International Klein Blue
> (#002FA7) bubble containing a ✦ glyph, with a matching blue glow.
> Right side of the frame shows a translucent warm-paper controls panel
> (backdrop-blurred) with three labeled sliders, one color swatch input,
> and one text input — all rendered in Geist font. Bottom-left shows a
> compact mono HUD chip reading 'zoom 1.0 · 6 boards'. No gradients,
> flat colors, warm-black ink, single IKB accent, feels like a real
> application screenshot. Aspect 16:10, 1920×1200."

Save `/public/og/overview.png`.

---

### 5.7 Feature 4 — Playwright export

**Layout:** centered single column, 860px max, with a row of three
"output" paper frames below (PNG / MP4 / GIF thumbnails).

**Copy:**

```
Eyebrow: 04 · export
H2: Real Chromium. Pixel-exact renders. Any device scale.
Body: A single shared Playwright browser instance opens your board,
      waits for React to mount, clears the auto-fit transform, and
      screenshots with an explicit clip. The MCP render_board tool
      returns both the image bytes and the saved path — so an agent can
      literally see the pixels it just produced.
Commands (mono, stacked):
  $ opendesignr render
  $ opendesignr render --board og-card --scale 2
  $ opendesignr export og-card --format mp4 --motion-duration 1200
```

**Image slot — "three exports row"**:

> **Image prompt:** "Three rounded-corner artboards in a row on warm
> paper (#FBFAF6), each labeled in monospace font below with its format.
> Left: a crisp App Store screenshot labeled 'PNG · @2x · 1320×2868'.
> Middle: a filmstrip of four motion frames labeled 'MP4 · 30fps · 1.2s'
> with faint motion-blur lines between frames. Right: a looping-arrow
> icon over a square artboard labeled 'GIF · 24fps'. Each artboard has
> 1px warm-black border, soft warm shadow, International Klein Blue
> accents used sparingly for the play triangle and timestamp overlays.
> Background has a subtle drafting-paper dot grid. Flat colors, no
> gradients, no glassmorphism. Aspect 16:5, 1800×560, clean editorial
> illustration."

Save `/public/og/exports.png`.

---

### 5.8 Feature 5 — MCP for agents

**Layout:** two-column. Left: copy + install snippet. Right: a paper-framed
list of MCP tools rendered as a mono catalog.

**Copy left:**

```
Eyebrow: 05 · MCP
H2: Your agent drives the canvas natively.
Body: OpenDesignr ships an MCP server — stdio transport, 20+ tools. Claude
      Code picks it up from `~/.claude.json`. Ask your agent "render the
      og-card and show me" and it will call render_board, get the PNG
      back, see it, and suggest edits. Selection tools let it point at a
      specific element ("the heading") and patch its style. It's the
      whole design loop, agent-driven.
Install snippet (mono block, paper frame):

  // ~/.claude.json
  {
    "mcpServers": {
      "opendesignr": {
        "command": "opendesignr",
        "args": ["mcp", "--cwd", "/abs/path/to/your/canvas"]
      }
    }
  }
```

**Right — MCP tool catalog** (render as a real list, IKB chip per tool name):

```
list_boards                   get_tokens            watch_url
render_board                  export_board          export_video
list_videos                   list_export_formats

get_current_selection         select_by_description
patch_selected_style          patch_loc
replace_text                  insert_component
align_selection               distribute_selection
set_layer_order               propose_change
generate_image_for_element
```

No image for this section (the tool catalog IS the visual).

---

### 5.9 Feature 6 — Chat drawer

**Layout:** right-side drawer screenshot at two-thirds width, left 1/3 is
copy.

**Copy:**

```
Eyebrow: 06 · chat
H2: A first-class chat drawer. No API key required.
Body: The browser ships a full chat UI that speaks to Claude through
      @anthropic-ai/claude-agent-sdk — reusing your Claude Code
      subscription credentials. Auto-loads the skills in your canvas's
      .claude/skills/ so Claude knows the house rules before you type a
      single word. Or run `opendesignr auth` to plug in your own
      ANTHROPIC_API_KEY.
```

**Image slot — "chat drawer screenshot"**:

> **Image prompt:** "Product UI mockup of a right-side chat drawer
> overlaying a design canvas on warm paper (#FBFAF6). The drawer is 420px
> wide, warm paper surface with 1px warm-black border and soft shadow.
> Four stacked chat messages: (1) user bubble in International Klein
> Blue (#002FA7) with white text 'make the hero font 20% bigger and try
> a denim palette', asymmetric bottom-right radius; (2) assistant reply
> card in warm paper with 1px subtle border, containing short text and a
> small inline render thumbnail of an artboard; (3) another user bubble;
> (4) another assistant reply with a mono code block preview. At the
> bottom, a chat input with a monospace placeholder '/' command hint and
> a send button in IKB. Top of drawer shows a small 'opendesignr' header
> with a ✦ glyph. Behind the drawer, a faded overview with 3 artboards
> visible. Geist font throughout. No gradients, flat colors, warm-black
> ink. Aspect 4:5, 1200×1500, clean screenshot style."

Save `/public/og/chat-drawer.png`.

---

### 5.10 Feature 7 — Skills + design systems

**Layout:** two-column-of-cards. Left card: Skills. Right card: Design
systems. Each card is `bw-card` styled with an icon + copy + mini list.

**Copy left card (Skills):**

```
Title: Skills (SKILL.md)
Body: Every canvas scaffolds with bundled skills the agent auto-loads:
      opendesignr-system (canvas mechanics), opendesignr-tokens (no
      hardcoded colors), dotlottie-web (Lottie runtime), and
      opendesignr-export-consumer (port a bundle anywhere).
Sub-actions (mono):
  opendesignr skills catalog
  opendesignr skills install <name>
```

**Copy right card (Design systems):**

```
Title: 69 curated DESIGN.md templates
Body: Pick a style once. `opendesignr ds add linear.app` drops a full
      design brief into ./design-systems/. Point the chat drawer at it
      and every board that follows respects the same palette, type, and
      component rules.
Sub-actions (mono):
  opendesignr ds catalog
  opendesignr ds add stripe
  opendesignr ds new my-brand
```

**Image slot — "skills constellation"** (decorative, place above the two
cards as a divider illustration, full-width 1440×240):

> **Image prompt:** "Horizontal decorative banner on warm paper (#FBFAF6)
> showing a loose constellation of rounded rectangular 'card' shapes,
> each containing a tiny label: 'opendesignr-system', 'dotlottie-web',
> 'frontend-design', 'react-best-practices', 'web-design-guidelines',
> 'linear.app', 'stripe.com', 'notion.so', 'opendesignr-tokens'. Cards
> are connected by thin warm-black line segments forming an irregular
> network. Three of the cards are highlighted with an International
> Klein Blue (#002FA7) 1px border and a subtle blue glow. Background
> has a drafting-paper dot grid, very faint. Geist Mono font on the
> labels. Aspect 6:1, 1440×240, clean technical illustration, no
> gradients."

Save `/public/og/skills-constellation.png`.

---

### 5.11 Feature 8 — Handoff bundles

**Layout:** centered single column, 720px max, followed by a paper-framed
directory tree visual.

**Copy:**

```
Eyebrow: 08 · handoff
H2: When it's ready, pack it and ship it.
Body: `opendesignr handoff og-card --target "marketing hero"` writes a
      self-contained directory: the board JSX, the token snapshot, any
      shared components, a pixel-true PNG, and a bundle.md with a ready-
      to-paste prompt template. Drop it into a Claude Code session on
      your production repo and ask it to port — no manual
      context-stitching, no stale screenshots.
```

**Visual — not an image, a rendered directory tree** in a paper frame,
mono, with IKB accents on the filenames:

```
out/handoff/og-card/
├── bundle.md           ← paste-ready prompt for the next agent
├── board.jsx           ← the actual board source
├── tokens.js           ← snapshot of your tokens.json at export time
├── components/         ← every custom component the board used
│   ├── card.jsx
│   └── primitives.jsx
└── render.png          ← 1200×630 pixel-true Playwright capture
```

---

### 5.12 Motion + video

**Layout:** full-bleed tinted section (`--bw-accent-softer` wash), content
centered 960px, with a filmstrip visual.

**Copy:**

```
Eyebrow: motion
H2: Scenes, keyframes, MP4. In the same folder as your stills.
Body: Boards animate. Add a scene, interpolate values across a timeline
      with the built-in motion helpers, capture frames via Playwright,
      and stitch them with ffmpeg into MP4, GIF, or a raw PNG frame
      sequence. The App Store trailer, the OG GIF, and the still image
      live in the same project and share the same tokens.
Commands (mono):
  opendesignr video add trailer --width 1920 --height 1080
  opendesignr video add-scene trailer:intro
  opendesignr export trailer --format mp4 --motion-duration 4000 --fps 30
```

**Image slot — "filmstrip"**:

> **Image prompt:** "Horizontal filmstrip of eight motion frames on warm
> paper (#FBFAF6). Each frame is a rounded-corner artboard showing a
> product animation progression: a hero headline growing in scale across
> frames, with subtle motion-blur streaks between frames. The words
> 'Ship faster' build letter-by-letter across the first four frames,
> then settle in the last four. International Klein Blue (#002FA7) used
> for the progress bar running along the bottom edge of the strip, with
> a circular timestamp indicator at '2.3s / 4.0s' in monospace. Sprocket
> holes along the top and bottom edges in warm-black. Flat colors, no
> gradients, Geist Mono font on timestamps. Aspect 16:6, 1920×720, clean
> editorial illustration."

Save `/public/og/filmstrip.png`.

---

### 5.13 CLI cheat sheet

**Layout:** a single paper-framed block that looks like a terminal. Full
width at max 960px. Render the CLI surface area from § 1 as a four-column
grid inside the paper frame, mono, with IKB on the command name and
muted text on the description.

Example row rendering:
```
init        scaffold a canvas project
serve       run the dev server on :8765
render      export every board to PNG
handoff     pack a board for a downstream repo
…
```

No image beyond the cheat sheet itself.

---

### 5.14 Quickstart (terminal demo)

**Layout:** single column, 720px, with a "fake terminal" block that
types itself out on scroll-into-view (use CSS `steps()` animation or a
tiny JS typewriter — respect `prefers-reduced-motion`).

**Copy:**

```
Eyebrow: quickstart
H2: Four lines. Two minutes.
```

**Terminal content (exact):**

```
$ npx opendesignr init my-canvas
  ✓ scaffolded my-canvas/
$ cd my-canvas && npm install
  ✓ playwright installed
$ opendesignr serve
  ✓ listening on http://localhost:8765
$ opendesignr render
  ✓ wrote out/hello.png (1320×2868)
```

Below, a row of three small next-step cards:
- "Open the canvas" → localhost screenshot thumbnail
- "Connect Claude Code" → `~/.claude.json` snippet
- "Read the docs" → `/docs` link

No new image needed (reuse hero-mosaic.png at small size for the first
card; generate a tiny claude-code logo card visual for the second).

**Image slot — "claude-code hookup"** (small 600×400 card thumbnail):

> **Image prompt:** "Minimal illustration on warm paper (#FBFAF6) showing
> a stylized terminal window on the left connected by an animated dotted
> line in International Klein Blue (#002FA7) to a simplified canvas
> artboard on the right. Between them, a small labeled node reading 'MCP
> stdio' in monospace font. Warm-black ink, flat colors, no gradients.
> Aspect 3:2, 600×400, clean technical illustration."

Save `/public/og/mcp-hookup.png`.

---

### 5.15 FAQ

**Layout:** two-column on desktop (collapse to one on mobile), each Q is
a `<details>` with a `summary` styled like `.bw-list-row` and an answer
card inside.

**Content (verbatim):**

```
Q: Is this a Figma replacement?
A: No. Figma is a multiplayer design platform. OpenDesignr is a canvas
   for a single developer (or agent) to produce static and motion
   renders from code. If you need comments, prototypes, or a team
   handoff tool, use Figma. If you need an agent to edit a file and see
   the result, use OpenDesignr.

Q: Do I need an API key?
A: No. The default chat drawer reuses your existing Claude Code
   subscription via the Agent SDK. Run `opendesignr auth` if you'd
   rather supply an explicit ANTHROPIC_API_KEY.

Q: Does it work with Codex / Cursor / other agents?
A: Yes via MCP. Any agent that speaks the Model Context Protocol can
   drive OpenDesignr. The package even bundles both the OpenAI and
   Anthropic SDKs so custom providers slot in without forks.

Q: Why no bundler?
A: Because the user is an agent. Agents need to discover the surface
   area by reading files, not by parsing a dependency graph. @babel/
   standalone in the browser is the shortest path from "edit a file" to
   "see the result".

Q: Can I use it without AI agents, as a human?
A: Absolutely. The overview with live sliders, the `render` command, and
   the handoff bundles work great without ever opening the chat drawer.
   Lots of people ship App Store screenshots this way.

Q: How do I install it?
A: npm install -g opendesignr  ·  or  ·  npx opendesignr init my-canvas

Q: What does it cost?
A: Free. MIT license. If you use the chat drawer, you pay for Claude
   tokens through your own Anthropic / Claude Code subscription.

Q: Is there a GUI to create boards?
A: No, and that's on purpose. Boards are files. Files are the UI. Use
   `opendesignr add <name>` or tell your agent to add one.
```

No image.

---

### 5.16 Final CTA

**Layout:** full-bleed IKB wash at `--bw-accent-softer` (5%), centered
column 720px, big headline, single primary button, one mono line below.

**Copy:**

```
H2 (40px, 600): Your next board is a `opendesignr init` away.
Primary button: Get started on GitHub →   (IKB filled)
Mono line below (13px, fg-muted):
  $ npx opendesignr init my-canvas
```

**Image slot — "✦ mark standalone"** (small, centered above headline,
80×80px):

> **Image prompt:** "A single six-pointed ✦ sparkle glyph on transparent
> background, rendered in International Klein Blue (#002FA7), with a
> soft warm halo around it suggesting paper underlay. Clean vector, no
> gradients, no texture. 256×256, PNG with transparency."

Save `/public/og/spark.png`.

---

### 5.17 Footer

**Layout:** four columns on desktop, stacked on mobile. `--bw-bg-1`
surface, `--bw-line-subtle` top border, 48px vertical padding.

**Columns:**

1. Wordmark + one-line tagline + version badge (read from `package.json`
   at build time). `v0.2.0` chip.
2. Product: Docs · MCP · CLI reference · Changelog (link to GitHub releases)
3. Community: GitHub · Issues · Discussions · RSS feed of releases
4. Legal: License · Privacy · Built by [Ahmet Gül](https://github.com/ahmetbgul)

Bottom bar: `© 2026 · MIT · Made with OpenDesignr.` (last phrase is
genuinely true — hero mockups can be re-rendered by the project itself).

---

## 6. Docs page (`/docs`)

Single scrollable page. Table of contents sticky on left (desktop only),
content on the right, 68ch reading column.

Sections to render (pull verbatim from existing `README.md` where
applicable, but restyle to match the brand):

1. Install & requirements
2. Quickstart (duplicate of homepage quickstart but with more exposition)
3. CLI reference — every command from § 1 CLI surface, with flags and an
   example. Render as `<dl>`-style rows, Geist Mono for commands.
4. `opendesignr.config.js` reference
5. Writing a board (JSX, window.* globals, T.* tokens)
6. BOARD_CONTROLS (live sliders)
7. Design systems (DESIGN.md)
8. Skills
9. MCP tool reference — every tool from § 5.8 with its input schema
   summary (the agent should parse `src/mcp/tools/defs.ts` +
   `src/mcp/tools/selection/defs.ts` at build time and auto-render these)
10. Handoff bundles
11. Video + motion
12. Troubleshooting (Playwright install, port conflicts, SSE caps)
13. FAQ (link back to homepage FAQ)

No images on /docs — density + type only.

---

## 7. MCP page (`/mcp`)

Three-part page:

1. **Why MCP** — short paragraph lifting the hero subhead with an MCP
   spin.
2. **Install snippet** — the Claude Code JSON from § 5.8 verbatim, with
   a "copy" button.
3. **Tool reference** — full detail of every tool (same data source as
   `/docs` section 9 but with examples). Each tool gets a card: name,
   schema, one-line summary, example call.

**Image slot — "MCP hookup diagram"** (wide hero of this page):

> **Image prompt:** "Technical diagram on warm paper (#FBFAF6). Three
> rounded boxes in a horizontal row connected by International Klein
> Blue (#002FA7) lines. Left box labeled 'Claude Code' showing a
> stylized terminal prompt icon. Middle box labeled 'MCP (stdio)' with a
> small bi-directional arrow icon. Right box labeled 'OpenDesignr
> canvas' showing three miniature artboards stacked. Underneath, tiny
> warm-black handwritten annotations: 'list_boards', 'render_board',
> 'patch_selected_style', 'watch_url'. Geist Mono font on labels. Flat
> colors, no gradients. Aspect 16:7, 1600×700."

Save `/public/og/mcp-diagram.png`.

---

## 8. Social + OG

Ship three OG cards, 1200×630 each, reusing site design (not separately
branded):

- `/public/og/default.png` — wordmark + tagline + ✦
- `/public/og/docs.png` — title "OpenDesignr · Docs" + mono list of section names
- `/public/og/mcp.png` — title "OpenDesignr · MCP" + the three-box diagram reused

Generate via the same prompt style or by rendering static pages at build
time (Next.js `opengraph-image.tsx` is the cleanest path).

Twitter card: `summary_large_image`, same images.

---

## 9. Technical acceptance criteria

- **Lighthouse** (mobile + desktop): Performance ≥ 95, A11y ≥ 95, Best
  Practices ≥ 95, SEO = 100.
- **Contrast:** every text block passes WCAG AA against its surface.
  Confirm IKB on `#FBFAF6` is AA at 14px+ (it is: ~9.5:1).
- **Keyboard:** every interactive element reachable by Tab, every focus
  state matches the 2px IKB outline at 2px offset from `DESIGN.md`.
- **Reduced motion:** respect `prefers-reduced-motion` — disable
  typewriter quickstart, replace slide-ins with fade-only, keep color
  transitions ≤ 120ms.
- **Fonts:** Geist + Geist Mono via Google Fonts, `display=swap`, subset
  to Latin. Preload the two most used weights only (400, 600).
- **Images:** all generated images exported as PNG + AVIF + WebP; Next
  `<Image>` handles srcset. `@2x` versions for retina.
- **No tracking** by default. If adding Plausible, self-host and mention
  in privacy.
- **SEO:** `<title>` + meta description per route, JSON-LD `SoftwareApplication`
  schema on `/`, sitemap.xml, robots.txt.
- **Analytics events:** if added, only `cta_click`, `docs_section_view`,
  `github_out`. No scroll heatmaps, no session replay.

---

## 10. Content deliverables checklist

Use this as the final build checklist. Ship nothing until every box ticks.

- [ ] Homepage renders every section in § 5 with the verbatim copy.
- [ ] `/docs` renders every subsection listed in § 6.
- [ ] `/mcp` renders all three parts in § 7.
- [ ] All eight image slots generated and placed (hero-mosaic, sse-wire,
      overview, exports, chat-drawer, skills-constellation, filmstrip,
      mcp-hookup, spark, mcp-diagram).
- [ ] All three OG cards generated and wired per-route.
- [ ] CSS variables from `DESIGN.md` §2 exist in `globals.css` and
      `tailwind.config.ts` (or Astro equivalent).
- [ ] Dark theme toggle (optional) respects `body.bw-theme-dark` from
      `DESIGN.md` §2.
- [ ] Navigation is sticky, backdrop-blur, and hides on scroll-down /
      reappears on scroll-up (optional polish).
- [ ] Quickstart terminal block has a typewriter animation that respects
      `prefers-reduced-motion`.
- [ ] FAQ is built with `<details>`/`<summary>` (native disclosure) for
      a11y.
- [ ] Footer shows the correct version from `package.json` at build time.
- [ ] Lighthouse scores hit the § 9 bar on a deployed preview.
- [ ] `README.md` of the site repo explains how to regenerate OG images
      and how to redeploy.

---

## 11. Deploy

Target: **Vercel** (Next.js) or **Cloudflare Pages** (Astro). Domain:
`opendesignr.dev` (assume DNS provisioned; if not, deploy to the
preview URL and hand back the target domain's DNS records in the
README).

Environment: none required. Zero build-time secrets. The site is
fully static.

---

## 12. Style of your own work (for the agent reading this)

- **Do not invent features.** Only what appears in `README.md`, `CLAUDE.md`,
  and this brief exists. If you see a gap, leave it gappy — don't fill
  with hallucinated features.
- **Do not rephrase the voice.** The tagline is `Your agent has a
  sketchbook now.` — not "The sketchbook your agent deserves" or any
  variant. Trust the copy.
- **Do not add decorative illustrations outside the ten declared image
  slots.** More images will dilute, not help.
- **Do not add dark overlays, gradients, glassmorphism, parallax, or
  neon accents.** The brand is paper + one blue.
- **Ship.** When in doubt between "add one more polish pass" and "deploy",
  deploy.

End of brief.
