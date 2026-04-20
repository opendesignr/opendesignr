---
name: boardwright-export-consumer
description: How to consume a Boardwright export bundle. Invoke whenever you see a directory containing EXPORT.md + ir.json + render.png + boards/, or the user mentions resuming, porting, recreating, or rebuilding a Boardwright-exported design — in any target framework (SwiftUI, React, Next.js, Tailwind, Vue, Flutter, etc.).
---

# Consuming a Boardwright Export Bundle

You've been handed a **Boardwright export bundle**. This skill tells you how
to read it and act on it.

## What's in a bundle

```
EXPORT.md                 — human-readable overview + prompt template
render.png                — pixel-true visual (ground truth)
ir.json                   — structured intermediate representation:
                            every element's tag, attrs, computed styles,
                            rect, and children. Already parsed.
boards/<name>.jsx         — the original source. Uses `window.*` primitives
                            + `window.TOKENS`. NOT runtime code anywhere
                            except inside Boardwright itself.
components/*.jsx          — primitive implementations (Box, Card, Text, …)
tokens/tokens.json        — design tokens (Style-Dictionary format)
tokens.js                 — flattened tokens, loaded onto `window.TOKENS`
boardwright.config.js     — board metadata (dimensions, entry path)
canvas.html               — the zero-build runtime
design-systems/*/DESIGN.md — style guide docs (if the user attached any)
.claude/skills/boardwright-export-consumer/SKILL.md
                          — this file (auto-loaded)
```

## How to think about the bundle

Boardwright is a **zero-build React canvas**. Boards are designed at pixel
dimensions (e.g. 1320×2868 for iPhone). Everything is inline `style={{…}}`
referencing `window.TOKENS`. This is a **design spec**, not a runtime — never
ship `window.*` primitives to production.

## Workflow by user intent

### 1. "Port this to <framework>"

Target frameworks: SwiftUI, Tailwind, Next.js, Flutter, plain CSS, etc.

1. Read `EXPORT.md` → then open `render.png` for visual.
2. Open `ir.json`. Each node has `tag`, `attrs`, `computed` (a curated
   subset of CSS props including `rect{x,y,w,h}`), and `children`. Prefer
   this over parsing `boards/*.jsx`.
3. For each node: map `computed.*` to the target framework's equivalent
   primitive. Examples:
   - `display: flex; flex-direction: column; gap: 12px` → SwiftUI `VStack(spacing: 12)` / Tailwind `flex flex-col gap-3`.
   - `background: #f5e6d3; border-radius: 12px` → SwiftUI `.background(...)` `.cornerRadius(12)` / Tailwind `bg-[#f5e6d3] rounded-xl`.
4. For tokens: every `T.color.*` / `T.space[*]` in the JSX has a
   corresponding entry in `tokens/tokens.json`. Map keys to the target
   framework's design-system slots — do NOT hardcode hex/pixel values.
5. For primitives (`Box`, `Text`, etc.): open `components/*.jsx` to see how
   each one maps props → styles, then re-express that in the target.
6. Compare your output visually to `render.png`.

### 2. "Recreate this in <framework> from scratch"

Same as (1), but treat the JSX in `boards/` as a structural hint and rebuild
idiomatically for the target. Do NOT blindly transliterate `<Box>` → `<div>`;
use the target's native semantic primitives.

### 3. "Resume this in Boardwright"

```sh
mkdir resumed && cd resumed
npx boardwright init .
# Overwrite the scaffold with the bundle contents:
cp -r ../boards ../components ../tokens ../boardwright.config.js .
cp ../tokens.js ../canvas.html . 2>/dev/null || true
npm install
npx boardwright serve
# Open the URL printed in your browser.
```

### 4. "Change X about this design"

The user wants iteration, not porting. Resume in Boardwright (workflow 3),
then use the `boardwright-system` skill (also auto-loaded in the resumed
canvas) to edit JSX in `boards/` and tokens in `tokens/tokens.json`.

## Hard rules

1. `render.png` is **pixel ground truth**. If your output diverges, fix your
   output — never "fix" the render.
2. Tokens over literals. Always. If the target framework lacks a token for a
   value, create one; don't inline the hex.
3. Never introduce `boardwright` as a runtime dependency in the target
   project. The bundle is a **spec**.
4. `ir.json` is the source of truth for structure and computed styles. The
   JSX in `boards/` is the source of truth for semantic intent (which
   component was called where).
5. If the user asks you to run the canvas, check `canvas.html` opens in a
   browser first; if not, resume in Boardwright (workflow 3).

## When to fall back to render.png

`ir.json` captures computed styles at render time. Things it does NOT
reliably capture:
- Animations, transitions, hover/focus states (snapshot is static).
- Font rendering artifacts (weights, kerning).
- Exact gradient stops if the browser rounded them.
- Text that wrapped differently at a different viewport width.

For these, trust `render.png` over `ir.json`.
