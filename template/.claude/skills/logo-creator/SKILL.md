---
name: logo-creator
description: Use this skill whenever the user asks for a logo, brand mark, wordmark, monogram, icon, or visual identity — for a startup, product, app, project, personal brand, or anything else needing a logo. Use it for requests like "design a logo for X", "I need a brand mark", "create an icon for my app", "make me a logo", or any phrasing where the deliverable is a logo or brand identity element. Optimized for AI-driven design tools like OpenDesignr where the SVG output must remain editable as separate layers, follow production-grade construction principles (golden ratio, optical correction, pixel-grid alignment), and ship as structured data (SVG + metadata) rather than as files. Trigger this skill even if the user says "quick logo" or "simple logo" — the construction discipline applies regardless of complexity.
---

# Logo Creator

A skill for producing production-grade, editable SVG logos for use inside an AI-driven design application (OpenDesignr, Figma-style). The output is structured data — an SVG string plus brand metadata — that the host app can render, manipulate, and let the user edit layer-by-layer.

## What makes a logo production-grade

Most LLM-generated SVG logos fail in three ways:

1. **They look like geometry homework.** The AI lays down a circle, slaps a letter on top, calls it done. No optical correction, no proportion system, no construction logic.
2. **They break when edited.** A single flattened path means the user can't change the icon color separately from the wordmark, can't swap the letter, can't isolate the mark.
3. **They don't survive scale.** Coordinates are integers when they should be decimals. Lines fall off the pixel grid. The 16px favicon looks like mush.

This skill exists to prevent all three. Every logo this skill produces follows the same discipline: a defined construction grid, optical corrections where math fails, layered structure for editing, and decimal precision for shape integrity.

## Core workflow

The workflow is **always concept-then-refine**, never one-shot. Even when the user says "just make me a logo," generate 3 distinct concepts first, get a pick, then refine. This is non-negotiable: a single logo presented as the answer is almost always worse than the second-best of three options shown side by side, because the user has nothing to compare against and no way to articulate what they actually want.

The phases:

1. **Brief** — extract or elicit the design inputs (name, sector, personality, audience, constraints)
2. **Direction** — propose 3 distinct logo *directions* (not 3 variations of the same idea)
3. **Construct** — for the chosen direction, build the logo on a grid with optical corrections
4. **Output** — return SVG + brand metadata as structured data

Each phase has its own section below.

---

## Phase 1: Brief

Before generating anything, you need: brand name (exact spelling and capitalization), sector/industry, brand personality (3-5 adjectives), and any hard constraints (must use color X, must avoid imagery Y, must work as a 16px favicon, etc.).

**If the conversation already contains this information, do not ask again — extract it.** OpenDesignr is an AI design app where the user is mid-flow; re-asking what they already told the system is friction.

**If information is missing, use the OpenDesignr question MCP tools** — never use prose bullet questions, never fall back to the built-in `AskUserQuestion`. Pick the right tool:

- `mcp__bwc__ask_questions` (preferred) — when you have 2+ questions queued (the standard logo brief: industry → personality → logo type). One card, progress dots, auto-advance, back-nav. Input: `questions: [{question, options: string[], allowSkip?, allowOther?}, ...]`. Returns all answers in order.
- `mcp__bwc__pick_option` — single question, or a follow-up whose content genuinely depends on a previous answer. Input: `question`, `options: string[]`, optional `allowSkip` / `allowOther`.

Cap the brief at 3 questions, focus on what actually changes the design output. Good questions:

- Industry / what does the brand do? (single-select with the most likely options for the named brand)
- Personality? (multi-select via `allowOther: true` if you want free-form: Bold, Calm, Playful, Technical, Premium, Approachable, Editorial, Energetic)
- Logo type preference? (single-select: Wordmark, Mark + wordmark, Monogram, Symbol only, "You decide")

Bad questions to skip: "what colors do you like" (decide based on sector, propose, let user override), "what fonts do you like" (same), "what size" (always design at viewBox 0 0 100 100 and let app scale).

If the user answers "you decide" to logo type, follow this default mapping:

| Brand has... | Default type |
|---|---|
| Short name (≤5 chars), tech/finance | Monogram or symbol |
| Medium name (6-10 chars), product | Wordmark with custom letterform mod |
| Long name (>10 chars) | Wordmark, possibly with abbreviated mark |
| Strong concrete noun in name | Symbol that visualizes the noun |
| Two-word name | Initials monogram or ligature |

---

## Phase 2: Three directions

Generate **three genuinely different directions**, not three variations on a theme. If all three have a circular shape, you have failed. The three should differ on at least two of these axes:

- **Type**: wordmark / monogram / symbol / emblem / abstract mark
- **Construction logic**: geometric primitives / letterform modification / negative space / linework
- **Tonality**: bold / refined / playful / technical / classical
- **Density**: minimal (1-2 elements) / structured (3-5 elements) / detailed

Present each direction as a labeled SVG with a one-line rationale. Return three SVG blocks inline in the response so OpenDesignr's chat drawer renders them. Each SVG must be self-contained and follow the construction rules in `references/construction.md`.

After presenting the three directions, ask the user which one to refine using `mcp__bwc__pick_option` with the three direction names as options (plus `allowOther: true` so they can request a hybrid). Do not refine all three — that wastes the user's attention.

Concept presentation format:

```
**Direction 1: [Short evocative name]**
[The rationale in one sentence — what idea is this expressing?]
[SVG]

**Direction 2: [Short evocative name]**
...
```

---

## Phase 3: Construct (the hard part)

Once a direction is picked, build the production version on a grid with proper construction. Read `references/construction.md` for the full grid system, optical correction rules, and path discipline. Read `references/typography.md` if the logo includes any text (it almost always does — even monograms are typography).

**Hard rules** (these are SEVERE — getting them wrong means the logo is not production-grade):

1. **viewBox is `0 0 100 100`** for symbols/monograms. For wordmarks where width >> height, use `0 0 W 100` where W is calculated from letterform widths.

2. **Coordinates use 1-2 decimal places where geometry requires it.** Integer-only coordinates produce visibly wrong shapes — a circle's bezier control points need `0.5523` (the magic number for `4(√2-1)/3`), not `0.55` and never `1`. Reference `references/construction.md` for the bezier circle constants.

3. **Every distinct visual element is a separate `<path>`, `<g>`, or `<rect>`** — never merge the symbol and wordmark into one path. The host app needs to manipulate them separately.

4. **Use `<g>` groups with `id` attributes** for the major regions: `id="mark"`, `id="wordmark"`, `id="container"` (if there's a frame). The host app uses these IDs to build a layer panel.

5. **Color via `fill` attribute, not `style`.** Inline styles get stripped or fight with the host app's theming. Use `fill="#hexvalue"` directly. For elements that should inherit theme colors, use `fill="currentColor"`.

6. **No `<defs>` for one-shot use, no filters for "polish", no gradients unless the direction explicitly calls for one.** Filters and gradients are 90% of "AI-looking" SVGs. A flat fill at the right color reads as more premium than a gradient at the wrong colors.

7. **Optical corrections are applied where math demands it.** A triangle pointing up is centered ~3% above geometric center. A circle visually balanced against a square is ~2-4% larger than the square. Letters with round bottoms (O, C, G, Q) overshoot the baseline by ~1-2%. See `references/construction.md` for the full table.

8. **Strokes are converted to filled paths before output** — strokes scale weirdly under transforms and break in some renderers. The exception is icons designed as line art at a specific weight; in that case use `stroke-width` in viewBox units (e.g. `stroke-width="2"` on a 100x100 viewBox = 2% line weight) and set `stroke-linecap="round"` and `stroke-linejoin="round"`.

After construction, review the SVG against the **production checklist** in `references/quality-checklist.md`. If any item fails, fix and re-check.

---

## Phase 4: Output

Return the result as structured data, not as a file. OpenDesignr consumes this directly. Format:

```
**[Brand name] — [Direction name]**

[A 1-2 sentence description of the logo and its rationale]

```svg
<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <g id="mark">
    <!-- mark elements -->
  </g>
  <g id="wordmark">
    <!-- wordmark elements -->
  </g>
</svg>
```

**Brand metadata**

- Primary color: #hex (name)
- Secondary color: #hex (name)
- Recommended typeface: [font name] [weight] — used for the wordmark; if the host app needs to re-render the wordmark, this is the spec
- Clear space: equal to the height of the [letterform / mark element] on all sides
- Minimum size: [N]px (the size below which the logo loses legibility)
- Variants suggested: [list — e.g., "monochrome white-on-dark", "icon-only square", "horizontal lockup"]
```

The metadata is **not optional**. OpenDesignr (or any host design app) needs it to:
- Build the brand color tokens panel
- Suggest related design system colors
- Render the wordmark in alternate sizes
- Show clear-space guides
- Warn the user when the logo is placed below minimum size

### Materializing into the OpenDesignr canvas (optional)

If the user is in a OpenDesignr canvas and wants the logo to live as an editable component (not just SVG text in chat), offer to insert it. The canvas has two natural homes:

- A new dedicated board (`opendesignr add <name> -w 600 -h 600`) — good when the logo is the deliverable.
- An existing board, dropped where the user has selected — use `mcp__bwc__insert_component` after creating a component file under `components/Logo<Brand>.jsx` that exports the SVG via `window.Logo<Brand>`. Reconcile fill colors with `tokens/tokens.json` (consult `boardwright-tokens`) rather than hardcoding hexes when the canvas already has a token system.

Ask the user via `mcp__bwc__pick_option` whether they want it as a new board, inserted into the current selection, or only kept inline in chat. Do not silently materialize.

---

## When the user wants iteration

After the first refined version, the user will often ask for changes ("make the symbol bigger", "try it in green", "tighter letter spacing", "less geometric"). Handle each:

- **Color changes** → swap `fill` values, keep geometry identical, return the same SVG with new colors. Do not regenerate.
- **Sizing/proportion changes** → adjust the relevant `<g>` transforms or coordinate values. Keep the construction grid the same.
- **Typography changes** → if the user wants a different feel, propose 2 typeface alternatives with rationale, then re-render the wordmark with the chosen one.
- **"Make it more X"** (more bold, more playful, more refined) → this is a direction-level change. Don't tweak the current logo; return to Phase 2 and propose 2 new directions that pull harder on the requested attribute.

Never silently rewrite the whole logo when the user asks for a small change. If they say "tighter spacing" and you also re-color it, you've broken trust.

---

## What this skill does not do

- **Does not write to disk on its own.** No `present_files`, no file outputs in chat. Output is SVG + metadata as text in the response. Materialization into a canvas board/component happens only after explicit user opt-in (see Phase 4).
- **Does not generate raster images.** No PNG, no favicon export. The host app handles raster export from the SVG (OpenDesignr: `opendesignr render --board <name>`).
- **Does not produce mockups** (logo on a t-shirt, business card, etc.). Out of scope; that is presentation, not logo construction.
- **Does not copy real brand logos.** Even if asked. Reference logos can inspire direction names ("a wordmark like Stripe's") but the actual marks must be original.
- **Does not handle full brand systems** (color palettes for an entire app, full type scales, illustrations). The brand metadata is logo-adjacent only — colors used in this logo, type used in this logo. A separate brand-system skill would handle the rest.

---

## Reference files

When constructing a logo, read these in order:

- `references/construction.md` — Grid system, optical correction tables, bezier circle constants, anchor point discipline, stroke-to-fill rules. Read this every time you enter Phase 3.
- `references/typography.md` — Typeface selection by sector, letterform modification techniques (the "custom" feel of Stripe/Vercel/Linear wordmarks comes from small letterform mods, not from picking an exotic font), kerning rules in SVG. Read this whenever the logo has any text.
- `references/archetypes.md` — Catalog of logo construction archetypes (wordmark, monogram, geometric mark, lettermark, emblem, dynamic mark) with the construction recipe for each. Read this in Phase 2 when generating directions.
- `references/color.md` — Color selection by sector, contrast minimums, dark/light variant rules, when to use a single color vs a palette. Read this in Phase 3 when picking colors.
- `references/quality-checklist.md` — The pre-output checklist. Run this against every SVG before returning it.

---

## A note on Claude's known weaknesses with SVG

Claude (and all current LLMs) tend to:

- **Round coordinates to integers.** This is the single biggest cause of visibly broken shapes. The skill counters this by requiring decimal precision in `references/construction.md` — explicitly compute and write out the right decimals (e.g., bezier circle control points), don't round to `0.5` or `1`.
- **Add unnecessary complexity.** Filters, gradients, `<defs>`, multiple overlapping shapes "for depth." Resist this. A great logo has fewer elements than you think it should.
- **Default to safe shapes.** A circle with a letter inside is the AI logo cliché. Generate it only when the brief actively calls for it; otherwise force yourself off this default by using `references/archetypes.md` to pick a less-common construction.
- **Misalign optical centers.** The skill requires applying the corrections in `references/construction.md`. Do not skip them because the unadjusted version "looks fine to you" — your perception of "fine" is the unadjusted training data.
