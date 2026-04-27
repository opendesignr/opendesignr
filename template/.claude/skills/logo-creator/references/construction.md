# Construction Reference

This is the technical core of the skill. Read this every time you enter Phase 3 (the construction phase). The rules here turn a sketched idea into a production-grade SVG.

## The grid

All logos are designed on a **100×100 unit grid** for symbols/monograms, expressed as `viewBox="0 0 100 100"`. For wordmarks where the natural aspect is wider, use `viewBox="0 0 W 100"` where W is computed from the actual letterform widths plus inter-letter spacing — never just guess `0 0 200 100`.

Why 100×100? Because every position in the logo can be expressed as a percentage and the math stays mental: "the mark sits at 25% from the left" → x=25. Coordinates compose cleanly.

### The base unit

Within the 100-unit grid, work in multiples of a base unit. Pick one of these depending on logo complexity:

| Base unit | When to use | Resulting precision |
|---|---|---|
| 5 units | Simple geometric marks (≤4 elements) | Coarse, very stable, very "Bauhaus" |
| 4 units | Most monograms and symbols | Standard — good balance |
| 2 units | Detailed marks (5-8 elements) | Fine, allows nuance |
| 1 unit | Very detailed marks or wordmarks | Pixel-perfect at 100px |

Sub-unit values (decimals) are allowed and required for **curves and optical corrections**, but the *primary anchor points* should land on the base unit grid. This is what gives a logo the "designed" feel rather than the "drawn-by-hand-in-a-hurry" feel.

### The construction frame

Inside the 100×100 viewBox, leave a 10-unit margin (10%) on all sides as breathing room for the logo. So the live design area is the 80×80 region from (10,10) to (90,90). This margin doubles as the **clear space** in the brand metadata.

For symbols, center the mark in this 80×80 area. For wordmarks, the wordmark fills the live area horizontally, and the height is whatever the letterform ascender-to-descender height is.

## Decimal precision rules

This is where most AI-generated SVGs fail. **Integer-only coordinates produce visibly wrong curves.** When the math demands a non-integer, write the decimal — do not round.

### Bezier circle constants (memorize these)

A perfect circle made of four cubic bezier curves uses the magic number **κ = 0.5522847498**, which is `4(√2-1)/3`. To draw a circle of radius `r` centered at `(cx, cy)` using cubic beziers:

```
Control point offset from each cardinal point = r × 0.5523
```

For a unit circle (r=1) centered at origin, the SVG path is:

```
M 1,0 C 1,0.5523 0.5523,1 0,1 C -0.5523,1 -1,0.5523 -1,0 C -1,-0.5523 -0.5523,-1 0,-1 C 0.5523,-1 1,-0.5523 1,0 Z
```

For a circle of radius `r` centered at `(cx, cy)` in your viewBox: scale and translate. The control point offset is `r × 0.5523`, **not `r × 0.55` and definitely not `r × 0.5`**.

In practice, for most logos you should use the `<circle>` element instead of a path:

```xml
<circle cx="50" cy="50" r="30" fill="#000"/>
```

But when you need a *partial* circle, an arc, or a circle with intentional asymmetry, the bezier form is required and the κ constant is mandatory.

### Other useful constants

| Shape | Constant | Use |
|---|---|---|
| 30°-60°-90° triangle | sin(60°) ≈ 0.8660 | Equilateral triangle height |
| Equilateral triangle apex | h = side × 0.8660 | If side=60, height=51.96 |
| Hexagon vertex offset | sin(60°) ≈ 0.8660 | Regular hexagon construction |
| Golden ratio | φ ≈ 1.6180 | Letterform width:height ratios |
| Inverse golden | 1/φ ≈ 0.6180 | Symbol:wordmark size ratio |
| 45° rotation point | cos/sin(45°) ≈ 0.7071 | Square-to-diamond conversion |

Write these to **4 decimal places** in your SVG. Do not round to 0.87 or 0.62 or 0.71 — the difference is visible at small sizes.

## Optical correction table

The human eye does not see geometric centers as visual centers. Apply these corrections.

### Vertical centering corrections

| Element | Adjustment | Reason |
|---|---|---|
| Triangle pointing up | Shift up by 3% of height | Mass concentrated at base; geometric center looks low |
| Triangle pointing down | Shift down by 3% of height | Inverse |
| Letter with round bottom (O, C, G, Q, U) | Extend ~1.5% below baseline | "Overshoot" — flat-bottom letters appear larger if not corrected |
| Letter with pointed bottom (V, W, A) | Extend ~2% below baseline | More overshoot than round |
| Letter with flat bottom (H, T, L, M, N) | Sits exactly on baseline | No correction |
| Star, asterisk, plus | Geometric center = optical center | No correction |
| Arrow pointing right | Shift left by 2-3% of width | Tip pulls visual mass right |

### Horizontal balance corrections

| Element | Adjustment | Reason |
|---|---|---|
| Circle next to square at "same size" | Circle radius = square edge × 1.02-1.04 | Circle has less corner mass |
| Symbol left of wordmark | Symbol height = ~110-120% of cap height | Visual weight match |
| Mark inside a square frame | Mark fills 65-75% of frame | More breathing room than you'd think |

### Stroke weight optical corrections

| Stroke pair | Adjustment | Reason |
|---|---|---|
| Vertical stroke (in letter) | Standard weight | Reference |
| Horizontal stroke (in letter) | ~85-90% of vertical weight | Horizontals look heavier at equal weight |
| Diagonal stroke | ~92-95% of vertical | Between horizontal and vertical |
| Curve stroke (in O, C) | ~95% of vertical | Slight reduction for visual balance |

These corrections are why custom logo typography looks better than just typing the brand name in Helvetica. Even if you can't render a custom typeface, applying these corrections to a wordmark via SVG paths produces a noticeably more "designed" feel.

## Anchor point discipline

A production logo has the **minimum number of anchor points** that produce the desired shape. Excess points are the #1 cause of bloat and the #1 visual tell of "AI-generated."

Rules:

1. **Straight lines need exactly 2 points.** A 4-sided rectangle has 4 points, not 8.
2. **Quarter-circle curves need exactly 2 points** with one cubic bezier between them. Not 4 points with linear approximations.
3. **Smooth corners** (like a rounded square) need exactly 8 points — 2 per corner. If you find yourself with 12+ points, you're approximating curves with line segments. Use cubic beziers instead.
4. **Custom letterforms** typically have 12-30 anchor points per letter. More than 40 means you're over-modeling.

If the entire logo has more than ~80 anchor points, it's probably too detailed for a logo. Logos must reduce gracefully to 16px favicons — every anchor point that disappears at 16px was unnecessary.

## Path command preferences

Use these path commands strategically. They are not interchangeable; each has a use:

- `M x,y` — MoveTo. Start of every subpath.
- `L x,y` — LineTo absolute. Use when the next coordinate is an exact value.
- `H x` — Horizontal line absolute. **Always prefer over `L x,y`** when y is unchanged.
- `V y` — Vertical line absolute. **Always prefer over `L x,y`** when x is unchanged.
- `C x1,y1 x2,y2 x,y` — Cubic bezier. The workhorse for curves.
- `Z` — Close path. Always end closed shapes with Z, not with another `L` back to start. Z is shorter and produces a proper join.

Avoid:
- `Q` (quadratic bezier) — most logo curves are smoother as cubic; use `C` for consistency.
- `A` (arc) — looks tempting for partial circles, but renders inconsistently across browsers and design tools. Use `C` beziers with the κ constant.
- Lowercase relative commands (`m, l, c, h, v`) — fine for compactness, but harder to read and reason about. **For logos, prefer absolute (uppercase) commands** unless minimizing file size matters more than legibility (it usually doesn't for logos under 2KB).

## Stroke-to-fill conversion

Strokes in SVG don't scale predictably under transforms, can render differently across browsers, and break when the host app applies its own transforms. **For final output, prefer filled paths over stroked paths.**

The exception: line-art icons designed at a specific stroke weight. If the logo is intentionally a line-art mark (think the Strava logo, the Patagonia mountain logo), keep strokes but:

1. Use viewBox-relative weight: `stroke-width="2"` on a 100x100 viewBox = 2% line weight.
2. Set `stroke-linecap="round"` and `stroke-linejoin="round"` unless the design specifically calls for square ends.
3. Ensure all stroke widths in the logo are the same value or in a documented ratio (e.g., main: 2, accent: 1).

To convert a stroked path to a filled path:
- Vertical stroke of width `w` from `(x, y1)` to `(x, y2)` becomes a rect or path: `M x-w/2,y1 H x+w/2 V y2 H x-w/2 Z`
- For curves with strokes, the conversion is harder; designed line-art marks may legitimately need to keep strokes.

## Layer structure (the editability requirement)

The host app needs to manipulate the logo's parts independently. Structure every output like this:

```xml
<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <g id="container">
    <!-- frame, background shape, or container — only if the logo has one -->
  </g>
  <g id="mark">
    <!-- the symbolic/iconic part -->
  </g>
  <g id="wordmark">
    <!-- the brand name in type -->
    <g id="letter-S"><!-- per-letter group if letters are custom paths --></g>
    <g id="letter-T">...</g>
  </g>
</svg>
```

Rules:

- Use `id` not `class` — IDs are unique per logo and the host app uses them as selectors.
- Letter groups are useful for wordmarks where individual letters might be modified (color, position, custom letterform).
- Don't over-nest. Three levels of group is the practical maximum (svg → mark/wordmark → letter).
- Don't put `transform=` on the root svg or on container groups unless absolutely necessary — transforms on parents make the host app's manipulation logic harder.

## Common construction archetypes

These are the proven recipes. Each is described in detail in `archetypes.md`; this section gives the construction skeleton.

### Wordmark with custom letterform mod

The "Stripe / Vercel / Linear" recipe.

1. Pick a base typeface (see `typography.md` for selection).
2. Render the brand name in that typeface.
3. Pick **one or two letters** to modify in a way that's evocative of the brand. Examples:
   - Cut the crossbar of an A to suggest motion
   - Replace the dot of an i with a brand-relevant shape (Stripe's i has a credit-card-like rectangle)
   - Connect two letters with a custom ligature
   - Truncate a letter where the brand name "ends"
4. Render as filled paths, group by letter, no kerning sidebearings — design the spacing into the path coordinates.

### Geometric mark with negative space

The "Airbnb / Slack / Mailchimp" recipe.

1. Pick a primitive: circle, rounded square, hexagon.
2. Define the negative space cutout that suggests a letter, object, or concept.
3. Use the `evenodd` fill-rule on a single compound path, or two paths with a mask.
4. The cutout should be optically balanced inside the primitive (not geometrically centered).

### Monogram

The "IBM / GE / HP" recipe.

1. Construct each initial letter on its own grid (typically 80% of the symbol height).
2. Either juxtapose them with consistent spacing (IBM-style) or interlock them with a shared stroke or counter.
3. Decide if the monogram lives inside a frame (square, circle) or stands free.

### Symbol-only mark

The "Apple / Nike / Twitter" recipe.

1. Identify the most iconic visual reference for the brand.
2. Reduce it to its most simplified silhouette — keep removing detail until further removal would lose recognizability.
3. Apply optical corrections rigorously; symbol-only marks live or die on optical balance.

### Lockup (mark + wordmark)

The "Slack / Notion / Figma" recipe.

1. Construct mark and wordmark independently first.
2. Decide on horizontal vs. vertical lockup.
3. For horizontal: mark height = 100-120% of wordmark cap height; gap between mark and wordmark = ~50-75% of mark height.
4. For vertical: wordmark sits below mark with gap = ~25-40% of mark height; baseline-align center.

## When in doubt

- **Less is more.** Remove an element and check — does the logo still work? If yes, keep it removed.
- **Trust the eye, then check the math.** If the optically-corrected version looks wrong, your eye is probably right and the math reference table is wrong for your specific case. Adjust by feel and document the correction.
- **Test mentally at 16px.** Imagine the logo at favicon size. Are there elements that would disappear or merge? They're not pulling their weight.
- **A black-and-white version must work.** If the logo only reads in color, color is doing the work the construction should be doing.
