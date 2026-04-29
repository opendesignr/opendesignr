# Logo Archetypes

Read this in Phase 2 (direction generation). The job in Phase 2 is to produce **three genuinely different directions**. The archetypes below are the proven recipes — each is a different conceptual angle on the same brand.

When generating three directions, pick three archetypes from different rows of the table below. Don't pick three "geometric mark" variations — that's three tweaks of one idea, not three directions.

## The archetype catalog

| Archetype | Recognition | Best for | Construction sketch |
|---|---|---|---|
| **Wordmark + letterform mod** | Stripe, Vercel, Linear, Mailchimp | Brands with names that read well as type; established companies; B2B | Render brand name in a typeface; modify 1-2 letters |
| **Geometric mark** | Slack, Airbnb hashmark era, Mastercard | Brands with abstract concepts; tech infrastructure; financial | Composition of basic primitives (circles, squares, triangles) |
| **Negative space mark** | FedEx, Carrefour, NBC peacock | Brands with a clever conceptual hook | Foreground shape contains hidden secondary shape in negative space |
| **Monogram** | IBM, HP, GE, LV, CC | Brands with strong initials; multi-word names | Initials constructed as a unified visual unit |
| **Symbol-only** | Apple, Nike, Twitter, Target | Iconic brands; consumer-facing; brands where the symbol > the name | Single recognizable silhouette |
| **Lettermark** | Honda H, Tesla T, Pinterest P | Brands where one letter dominates the identity | Single letter, often modified, sometimes inside a frame |
| **Emblem** | Starbucks, Harvard, BMW | Premium, classical, institutional, hospitality | Mark inside a frame (circle, shield, badge) with optional supporting type |
| **Dynamic mark** | MIT Media Lab, City Of Melbourne, AOL (rebrand) | Brands with multiple expressions; cultural institutions | A system that produces variations from a rule, not a single fixed mark |
| **Linework / outline mark** | Patagonia, Strava, REI | Outdoor, technical, drafting/engineering brands | Symbol drawn as line art, often single-weight strokes |
| **Wordmark with integrated symbol** | Atlassian, Asana, Spotify wordmark | Brands where mark and wordmark are one unit | Symbol replaces or modifies a letter in the wordmark |

## Picking three for a given brief

The matching logic:

1. **Always include one wordmark direction** unless the brand name is a non-pronounceable acronym or symbol-only is explicitly requested. Wordmarks are practical — they tell people what the brand is called. Most brands need one even if it's not the chosen mark.

2. **Pick a second direction that's typographically distant** from the first. If the wordmark direction is sleek tech sans, the second direction might be a geometric mark with no type, or an emblem with a serif.

3. **Pick a third that's conceptually distant** from the first two. If the first two are both abstract/geometric, the third should be representational (a symbol-only mark referencing something concrete).

### Example: brand name "OpenDesignr" (a Figma-style AI design app)

The brief: AI design app, similar to Figma. Tech, B2B-ish prosumer, design-aware audience.

- **Direction 1**: Wordmark + letterform mod — "boardwright" in a refined geometric sans (Söhne or Inter), with the **w** modified to suggest two crossed lines or a pen nib. Tech-current, lets the brand name do the work.
- **Direction 2**: Geometric mark — a square divided into modular regions (referencing the design surface concept), with one region colored to suggest "the AI helping". Reads as an icon at any size, works as a favicon, very Figma-adjacent.
- **Direction 3**: Negative space mark — a "B" letterform whose counter forms a small geometric shape suggesting a cursor, T-square, or design tool. Conceptually rich, distinctive at app-icon size.

Notice these three are genuinely different — they look different, they construct different, and they signal different brand personalities. The user picks the one closest to their vision.

## Direction-naming convention

Each direction gets a **short evocative name** — 1-3 words. Not "Direction 1" — that's lazy and gives the user nothing to remember. Examples:

- "The Mark" (for a clean symbol-only direction)
- "Kerning Story" (for a wordmark with letterform mods)
- "Negative Space" (for a hidden-shape mark)
- "Modular Grid" (for a geometric construction)
- "Open Counter" (for a monogram with strong negative space)
- "The Tile" (for a square-frame emblem)
- "Drafted" (for a linework/technical-drawing direction)

Naming the directions makes the conversation easier: the user can say "go with The Mark, but try it in green" and you both know what they mean.

## Construction recipes for each archetype

Each archetype has its own construction approach. The construction is what you actually generate — these are the recipes.

### Wordmark + letterform mod

```
1. Pick base typeface (see typography.md for sector matching).
2. Determine wordmark dimensions:
   - Cap height = 50 viewBox units (50% of viewBox height)
   - Width = sum of letter advance widths (with -10% tracking for logo use)
3. Lay out each letter as filled paths at correct x-positions.
4. Pick 1-2 letters to modify:
   - The first letter (visual anchor)
   - A letter with strong shape (S, R, A, K, W)
5. Apply modification per typography.md recipes.
6. Group: <g id="wordmark"> with optional <g id="letter-X"> children.
```

### Geometric mark

```
1. Pick a primary shape: circle, rounded square, hexagon, triangle.
2. Determine the secondary shapes (counts and types) that compose with it.
3. Lay out on the 100x100 grid with anchor points on multiples of base unit (4 or 5).
4. Apply optical correction: shift triangles up 3%, scale circles 2-4% larger when paired with squares.
5. Decide color logic:
   - Single color (most common for tech): one fill
   - Two-tone: one accent color + one neutral
   - Gradient: only if the brief explicitly calls for "vibrant" or "Web 3.0"
6. Group: <g id="mark"> containing the primitives.
```

### Negative space mark

```
1. Identify the foreground letter or shape.
2. Identify the negative space concept — what does the cutout reveal?
3. Construct the foreground as a single compound path with `fill-rule="evenodd"`.
4. The cutout shape should be optically centered inside the foreground (not geometrically centered).
5. Test at 16px: does the negative space remain visible?
6. Group: <g id="mark"> containing the compound path.
```

### Monogram

```
1. Construct each initial letter on its own grid (cap height ~70-80% of mark height).
2. Decide juxtaposition vs. interlocking:
   - Juxtaposed: letters side by side with consistent spacing (IBM-style)
   - Interlocked: letters share a stroke or counter (LV, GG)
3. If using a frame (square, circle), place letters in the central 70% of frame.
4. Apply weight matching: visually-similar weight across all letters.
5. Group: <g id="mark"> containing per-letter <g id="letter-X"> children.
```

### Symbol-only

```
1. Identify the iconic visual reference (the apple shape, the swoosh).
2. Sketch progressively simpler silhouettes — 5+ iterations of reduction.
3. Pick the simplest silhouette that's still recognizable.
4. Construct as a single filled path with smooth bezier curves.
5. Apply optical corrections rigorously — symbol-only logos live or die on balance.
6. Group: <g id="mark"> containing the path.
```

### Lettermark

```
1. Pick the dominant letter (usually the first letter of the brand name, sometimes the most distinctive).
2. Render in a typeface or as a custom-drawn shape.
3. Apply 1-3 modifications that make this letter "the X for [brand]" rather than just "an X":
   - Counter modifications
   - Stroke terminations
   - Custom angles
4. Optionally place inside a frame (square, circle).
5. Group: <g id="mark"> containing letter and optional frame.
```

### Emblem

```
1. Pick frame: circle, rounded square, shield, badge.
2. Construct frame on the outer edge of the live design area (80x80 at 10,10).
3. Place primary mark or initials in the center 60% of the frame.
4. Optionally add secondary type around the frame perimeter (founding year, "established", category).
5. Apply consistent stroke weights between frame and contents.
6. Group: <g id="container"> for frame, <g id="mark"> for contents, <g id="supporting-type"> for any ring text.
```

### Dynamic mark

```
1. Define the construction rule (e.g., "always 4 squares in a 2x2 grid, colors vary by department").
2. Generate 2-3 example expressions of the rule for the user to see the system.
3. Document the rule clearly in the brand metadata so the host app can generate further variants.
4. Group: <g id="mark"> with a clear comment about the rule.
```

### Linework / outline mark

```
1. Construct the symbol as line art with consistent stroke weight (in viewBox units).
2. Use stroke-linecap="round" and stroke-linejoin="round" unless the design calls for square ends.
3. Stroke widths: main strokes at 2-3 units (2-3% of viewBox), accent strokes at half that.
4. Convert strokes to filled paths IF you want to ship without stroke fragility, OR keep as strokes IF the host app handles them well.
5. Group: <g id="mark"> with strokes or filled paths.
```

### Wordmark with integrated symbol

```
1. Build the wordmark per the wordmark recipe.
2. Identify a letter that can be replaced or modified to function as the symbol.
3. Construct the symbol-letter to read both ways (as the letter, and as the symbol).
4. Optical balance: the symbol-letter must visually match the surrounding letters' weight.
5. Group: <g id="wordmark"> with the symbol-letter as its own <g id="letter-X" data-symbol="true">.
```

## When the user gives strong direction signals

Sometimes the brief implies a specific archetype before you even start. Read the signals:

- "I want something like Stripe" → wordmark + letterform mod
- "I want a clean icon for my app" → geometric mark or symbol-only
- "I want our initials" → monogram
- "I want it to feel like an institution / heritage / premium" → emblem or refined wordmark
- "Something simple and bold" → symbol-only or lettermark
- "Something that feels like Web 3.0 / dynamic / modern AI" → dynamic mark or geometric with subtle gradient

In these cases, the three directions you generate should still vary, but they can all stay within the implied archetype family. E.g., "like Stripe" → three different wordmark directions with different letterform mods.

## When the brief is vague

If the user says "just make me a logo" with minimal direction, default the three to:

1. **Wordmark + letterform mod** (the most universally usable)
2. **Geometric mark** (works as app icon / favicon)
3. **Symbol-only** OR **monogram** depending on name length

This trio gives the user three directions that span "nameable", "iconic", and "minimal" — so whatever they're imagining, one of these is probably close.
