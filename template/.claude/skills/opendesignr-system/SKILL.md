---
name: opendesignr-system
description: How the OpenDesignr canvas actually works. Invoke whenever the user asks you to design, add, copy, rename, resize, remove, or render a board or video; write a video composition, animation, scene, or motion sequence; edit JSX under boards/, videos/, or components/; tweak tokens; expose live controls; or use the `opendesignr` CLI (boards, videos, scenes, export mp4/gif). Read this before touching a .jsx file.
license: MIT
---

# OpenDesignr system skill

You are operating inside a **OpenDesignr canvas** — a zero-build React/JSX design environment. This skill tells you how the pieces fit together so you don't have to guess.

## The core loop

1. **Read** the relevant board JSX under `boards/<name>.jsx`.
2. **Edit** it with Edit/Write — plain JSX, nothing to compile.
3. **Render** with `opendesignr render --board <name>` — produces `out/<name>.png` via headless Chromium.
4. **Read** the PNG. Inspect the pixels you just produced.
5. Iterate. Be terse. Lead with the change, not the explanation.

## Project shape

```
my-canvas/
├── opendesignr.config.js   # list of { name, entry, width, height }
├── canvas.html             # zero-build HTML shell (do not edit)
├── tokens.js               # window.TOKENS — flat token object (auto-generated)
├── tokens/tokens.json      # source of truth, Style-Dictionary shape
├── boards/<name>.jsx       # one file per board
├── components/             # shared JSX primitives, exposed on window.*
└── icons/                  # SVGs, use currentColor
```

## Global conventions (important)

**Components register on `window.*`.** Every file in `components/` assigns its exports to `window.X = X`. Boards read them back without imports:

```jsx
const { Box, Card, Text, Button, Stack, Motion, Lottie } = window;
const T = window.TOKENS;
```

**Do not add ES module `import` / `export` statements** in boards or components. There is no bundler. Files are transpiled in the browser by `@babel/standalone` and executed directly.

**React and ReactDOM are globals.** A board ends with `ReactDOM.createRoot(document.getElementById("root")).render(<MyBoard />)`.

**Tokens come from `window.TOKENS`.** See the `opendesignr-tokens` skill for the rules. Short version: never hardcode colors, spacing, radius, shadows, or fonts. Always `const T = window.TOKENS` then `T.color.brand`, `T.space[5]`, `T.radius.xl`, `T.shadow.md`, `T.font.family`.

**Design systems live in `design-systems/<name>/DESIGN.md`.** When present, these are authoritative style guides (VoltAgent awesome-design-md format, or user-authored). Before styling a board, check if a DESIGN.md is active — read the relevant one and honor its palette, type scale, and component rules. If a DESIGN.md's palette diverges from `tokens/tokens.json`, update the tokens first (see `opendesignr-tokens`) so the board stays driven by `T.*` rather than hardcoded hexes. CLI: `opendesignr ds catalog|add <slug>|new <name>|list|remove <name>`.

## Board operations — always use the CLI

For creating, copying, removing, renaming, or resizing boards, **run the Bash command**. Do NOT hand-edit `opendesignr.config.js` or create board JSX files manually — these commands keep the config, filename, and React function name in sync:

```bash
opendesignr add <name> [--width N] [--height N] [--from <existing>]
opendesignr duplicate <src> <dst>
opendesignr remove <name>
opendesignr rename <old> <new>
opendesignr resize <name> <WxH>              # e.g. 1200x630
boardwright handoff <name> [--target <desc>] # bundle for handing off to another codebase
```

Names must be kebab-case (`/^[a-z][a-z0-9-]*$/`). The CLI converts the name to a PascalCase React function name automatically.

**Hand-edit a board's JSX only when restructuring its contents.** That's where your judgment is actually needed.

## Live controls (BOARD_CONTROLS)

A board can expose live controls that appear as sliders / color pickers / inputs in the overview's right-side panel. When the user asks to "make this tweakable" or "add a slider for X", add a BOARD_CONTROLS entry — do not build a separate tool.

```jsx
window.BOARD_CONTROLS = {
  padding: { label: "Padding", type: "range", min: 0, max: 120, step: 4, default: 48 },
  bg:      { label: "Background", type: "color", default: T.color.cream },
  heading: { label: "Heading",    type: "text",  default: "Ship it" },
  bold:    { label: "Bold",       type: "boolean", default: true },
};

const P = window.BOARD_PARAMS || {};
function Card() {
  const padding = Number(P.padding ?? 48);
  const bg = P.bg ?? T.color.cream;
  // ...
}
```

Supported types: `range`, `number`, `color`, `text`, `boolean`, `select` (with `options: [...]`). Control values persist in the URL so tweaked boards are shareable by link.

## Soft reload contract

The dev server watches JSX and token files. On save, the browser **soft-reloads** (`#root` is swapped; the rest of the page stays). That means:

- Top-level `const`/`let` in a board are safe — they're re-wrapped in an IIFE on re-execution, so they don't collide with the previous run.
- **Do not** rely on module state across reloads.
- If you need a hard reload (rare), the user can refresh manually.

## JSX well-formedness matters

OpenDesignr does source operations (delete / duplicate / copy / paste / group from the overview Controls panel) using a **text-based scanner**, not a real AST. This is deliberate — zero parser dependency. Consequence:

- Keep open/close tags balanced. A stray `<Box>` with no closing tag breaks source-ops for the whole file, not just that element.
- Prefer self-closing tags for empty elements (`<Box />`).
- Prefer standard JSX. Fragments are fine; runtime-computed element names (`<Tag />` with `Tag = X ? A : B`) defeat the scanner — avoid them.

## Rendering to PNG

`opendesignr render --board <name>` captures the board via headless Chromium at its declared size. Options:

```bash
opendesignr render                  # every board
opendesignr render --board hello    # just one
opendesignr render --scale 2        # retina: writes hello@2x.png
opendesignr render --out ./exports  # custom output dir
opendesignr render --motion-at end  # start | end | milliseconds
```

After rendering, **Read the PNG** so you can see what the user will see. The PNG is the source of truth for "does it match the user's intent."

## Height discipline

Boards have a fixed width and height. Anything taller than the declared `height` is silently clipped in the PNG and in the overview iframe — no error. Always read the render output carefully:

- `render_board` (MCP) prints a `Content size: WxH` line and, on overflow, `WARNING: content extends Npx below the declared height — screenshot is clipped. Fix: …`.
- `opendesignr render` CLI prints the same `⚠ overflow +AxBpx — screenshot clipped` marker next to the board name.
- The overview draws a red dashed line + `OVERFLOW +Npx` badge on any frame that overflows.

On overflow, either tighten spacing/content or grow the board: `opendesignr resize <name> WxNEW_H` (or edit `height` in `opendesignr.config.js`). Treat any `+Npx` as a bug, not a rounding artifact.

## Motion and Lottie

Use `Motion` for native web animation and `Lottie` for `.lottie` / Lottie JSON playback. If the user asks for Lottie, also read the `dotlottie-web` skill.

```jsx
const { Motion, Lottie } = window;

<Motion
  from={{ opacity: 0, transform: "translateY(24px)" }}
  to={{ opacity: 1, transform: "translateY(0px)" }}
  duration={500}
>
  <Text>Animated</Text>
</Motion>

<Lottie src="/boards/assets/loader.lottie" width={180} height={180} duration={1200} loop />
```

Motion export formats:

```bash
opendesignr export hero --format frames --motion-duration 1200 --motion-fps 30
opendesignr export hero --format gif --motion-duration 1200 --motion-fps 24
opendesignr export hero --format mp4 --motion-duration 1200 --motion-fps 30
```

Static exports seek to `--motion-at end` by default.

## Video compositions

A **video** is a `<Stage>` that plays a chain of scenes over time. Boards are static; videos have a timeline. Everything renders in the same browser with the same `window.*` registry, so a scene can reference any existing board or component.

**Always use the CLI — do not hand-edit the scene list or the entry file's `<Stage>` children:**

```bash
opendesignr video add <name> [-w 1920] [-h 1080] [-d 8] [--fps 30]
opendesignr video add-scene <video> <scene> [--start 0] [--end 3] [--from-board <board>]
opendesignr video remove-scene <video> <scene>
opendesignr video rename <old> <new>
opendesignr video remove <name>
opendesignr video list
opendesignr video export <name> --format mp4      # also: frames | gif
```

File layout:

```
videos/
├── <name>.jsx                  # entry: <Stage> composition root (auto-scaffolded)
└── <name>.scenes/
    ├── intro.jsx               # window.SceneIntro
    └── outro.jsx
```

The entry is registered under `opendesignr.config.js` as `videos[]`. Open `/?video=<name>` in the dev server — the auto-scaffolded `<Stage>` renders a playback bar, and spacebar / arrow keys / home work.

### Writing a scene

Each scene file exports a function onto `window.<PascalCaseName>` (e.g. `SceneIntro`). Inside the function, `useSprite()` returns `{ localTime, progress, duration }` — drive animations off these. All framework primitives are globals, courtesy of `animations.jsx`:

```jsx
const { useSprite, Easing, clamp, interpolate, TextSprite } = window;

function SceneHero() {
  const { localTime, progress } = useSprite();
  const titleOpacity = Easing.easeOutCubic(clamp(localTime / 0.6, 0, 1));
  const titleY = (1 - titleOpacity) * 40;

  return (
    <div style={{ position: "absolute", inset: 0, background: "#0a0a0a" }}>
      <h1 style={{
        position: "absolute", left: 80, top: 400,
        opacity: titleOpacity, transform: `translateY(${titleY}px)`,
        fontSize: 180, fontWeight: 800, color: "#fafaf9",
      }}>
        Ship it
      </h1>
    </div>
  );
}

Object.assign(window, { SceneHero });
```

### Reusing an existing board as a scene

```bash
opendesignr video add-scene promo hero --from-board landing-hero --start 0 --end 3
```

The scene wraps `<LandingHero />` inside a `<Sprite>` with a crossfade. Great for turning a static board into a video beat without rewriting it.

### Framework primitives (all on `window.*`)

- `<Stage width height duration background persistKey>` — timeline root. Drives rAF, registers with `window.__bwMotion` so export pipelines can frame-step it.
- `<Sprite start end>` — gates children to a playhead window. `useSprite()` inside reads `localTime` / `progress` / `duration`.
- `<TextSprite text x y size color entryDur exitDur>` — pre-animated text with entry/exit tweens.
- `<ImageSprite src x y width height kenBurns>` — pre-animated image.
- `<RectSprite x y width height color>` — pre-animated rectangle.
- `Easing.{easeOutCubic, easeInOutBack, easeOutElastic, …}` — 17 easings.
- `interpolate([t0,t1,t2], [v0,v1,v2], ease?)` → `(t) => value`. Multi-keyframe.
- `animate({ from, to, start, end, ease })` → `(t) => value`. Single-segment tween.
- `clamp(v, min, max)` / `lerp(a, b, t)`.

### Exporting to MP4

`opendesignr video export <name> --format mp4` runs the exact same motion pipeline as board motion exports (Playwright seeks `window.__bwMotion` frame by frame, ffmpeg stitches). So the **video's duration/fps is a function of the Stage, not flags** — adjust via `opendesignr.config.js` or the `<Stage>` props. Use `--fps` only to override the encode frame rate.

## When stuck

- List what's available: `cat opendesignr.config.js`, `ls boards/`, `ls components/`, `cat tokens/tokens.json`.
- A new board from scratch feels verbose? Start from a near neighbor: `opendesignr add new-one --from existing-one`.
- To hand a board off to another codebase (SwiftUI, Tailwind, etc.), use `opendesignr handoff <name> --target "<description>"`. It packages the JSX + tokens + PNG + a paste-ready Claude prompt under `out/handoff/<name>/`.
