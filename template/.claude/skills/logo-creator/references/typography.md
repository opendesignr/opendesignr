# Typography Reference

Read this whenever the logo includes any text. Every wordmark is typography. Every monogram is typography. Even most "symbol-only" logos sit next to type in real-world use.

The single biggest leverage point in logo design is **letterform modification** — taking a base typeface and modifying one or two letters in a way that's specific to the brand. This is what gives Stripe, Vercel, Linear, Airbnb, Headspace, and basically every modern tech wordmark its distinctive feel. Without modification, you're just typing a brand name in a font, which any user can do themselves.

## Typeface selection by sector

When picking a base typeface for a wordmark, default to these choices unless the brief contradicts. These are widely available and produce reliable results:

### Tech, SaaS, fintech, infrastructure
- **Inter** — geometric sans, very neutral, the Stripe/Linear/Vercel default
- **Söhne** (or fallback: **Helvetica Now**) — more humanist warmth than Inter
- **GT America** (or fallback: **Inter**) — slightly more character than Inter
- Avoid: serifs (too traditional), display fonts (too quirky), monospace (too "developer-y" unless that's the point)

### Consumer, lifestyle, wellness, DTC
- **Söhne** — friendly geometric sans
- **Untitled Sans** — slightly quirky, warm
- **Recoleta** — friendly serif, distinctive without being showy
- Avoid: over-corporate sans (Helvetica), over-serif Didone fonts

### Editorial, premium, fashion, hospitality
- **Tiempos Headline** — modern serif, premium feel
- **GT Sectra** — contrast serif, editorial weight
- **PP Editorial New** — modern editorial serif
- Avoid: bubbly sans, geometric sans (too "tech")

### Industrial, technical, enterprise
- **Suisse Int'l** — Swiss-style sans, technical feel
- **NB International** — neo-grotesque, very precise
- **Inter** with all-caps and tight tracking — works as a fallback
- Avoid: rounded sans, friendly fonts

### Creative, agency, studio, portfolio
- **Söhne Breit** — extended sans, distinctive
- **PP Neue Montreal** — geometric with personality
- **GT Maru** — rounded geometric, very current
- Avoid: anything too corporate

### When you don't know the sector
Default to **Inter** (or any geometric humanist sans) at weight 600 (Semibold). It's the safest choice and the most modifiable — Inter's open letterforms take well to custom modifications. **Avoid Helvetica as a default** — it's too neutral to be distinctive without modification, and modified Helvetica looks dated.

### A note on availability

The host app may not have all of these typefaces. In the brand metadata, name the typeface and a fallback ("Inter, fallback to Helvetica Neue"). If the SVG renders the wordmark as **paths rather than `<text>` elements**, the typeface doesn't need to be installed — the paths embed the shapes. This is the standard for production logos.

## When to use `<text>` vs paths

| Approach | When |
|---|---|
| `<text>` element | Quick concept previews; when typeface is guaranteed available; when wordmark must remain editable as text in the host app |
| Filled paths | Final production logos; whenever letterform modifications are applied; whenever typeface availability is uncertain |

Default for production output: **paths**. The host app can re-render from `<text>` if it wants to (OpenDesignr likely does for the unmodified case), but production-ready means paths.

If the user requests "keep it editable as text," use `<text>` with a `font-family` and `font-weight`, and document the exact spec in metadata so the host app can re-render.

## Letterform modification — the core technique

This is the most important section in the typography reference. The "designed feel" of every modern wordmark logo (Stripe, Linear, Vercel, Mailchimp, Notion, Figma, Loom) comes from small, specific letterform modifications. Without them, you have a font sample.

### The principle

Pick **one or two letters** in the brand name to modify. Not all of them — that's a custom typeface, not a logo. The modification should:

1. Be specific enough that someone could recognize the logo from that letter alone
2. Reference the brand's domain or personality (not arbitrary)
3. Fit naturally with the unmodified letters (no awkward seams)

### Modification recipes

**Cut a stroke**
- Replace a counter (the enclosed space in O, B, P, R) with negative space that suggests motion or transformation
- Cut the crossbar of A or H to imply openness or speed
- Truncate the tail of Q or R for a more minimal look

**Add a custom ligature**
- Connect two adjacent letters with a continuous stroke (think "ff", "ti", "rt")
- Especially powerful for two-letter brand names or initials

**Replace a counter or terminal**
- Replace the dot of i or j with a brand-relevant shape (a square, a slash, a small icon)
- Replace the crossbar of A with a horizontal mark suggesting the brand's logo
- Replace the apex of A with a custom shape

**Custom curve termination**
- Round the terminal of a stroke that's normally squared (S, C, J)
- Square the terminal of a stroke that's normally rounded (lowercase a, e, g)
- Add a slight angle to a horizontal terminal (Stripe-style "S" with slight angled cut)

**Letter substitution**
- Replace one letter entirely with a custom-drawn version that reads as that letter but with brand-specific construction
- Caution: easy to do badly. Only attempt if the substitution is significantly more evocative than the rest.

**Custom kerning negative space**
- Tighten letter pairs to create a unified silhouette
- Especially effective with M/N, V/W, T/H combinations

### Don't do these

- **Don't slant the type** unless the brand is explicitly about motion (italic logos almost always look dated).
- **Don't add a swoosh under, over, or through the wordmark** unless the brand is athletic. The "underline" treatment is the most overused logo cliché.
- **Don't gradient the letters.** Flat fill, single color (or two-tone if the brief calls for it).
- **Don't mix wildly different weights in the same wordmark.** Consistent weight = unified mark.
- **Don't replace letters with cute pictograms.** "I" → palm tree, "O" → coffee cup. This is dated and reads as amateur.

## Kerning in SVG paths

When the wordmark is rendered as paths, there's no automatic kerning — you're placing each letter manually via x-coordinates. Rules:

1. **Start with the typeface's natural advance widths** as a baseline (look up the font's metrics or measure from a reference render).
2. **Tighten by 5-15%** for logo use — the natural spacing in body type is too loose for logos.
3. **Optical kerning matters more than metric kerning.** Specific pairs need attention:
   - `Tr`, `Te`, `To` — tighten significantly; the T's overhang creates excess space
   - `LA`, `WA`, `AV` — tighten; angular shapes already create implied space
   - `OO`, `OC`, `CC` — slightly loosen; round shapes already crowd
   - `il`, `ll` — slightly loosen; vertical shapes need air
4. **Test with a flat-bottomed and a round-bottomed letter side by side** — they need different baselines per the optical correction table in `construction.md`.

## Capitalization

| Style | When to use |
|---|---|
| All lowercase | Modern tech feel (linear, vercel, stripe). Default for tech wordmarks. |
| Sentence case | Editorial, friendly. (Notion, Airbnb) |
| All uppercase | Industrial, premium, classical. (IBM, FENDI, NIKE — though Nike is also a swoosh) |
| Mixed | Avoid. Specific brand names with intentional capitalization (eBay, iPhone) only. |

Default for new wordmarks: **lowercase** unless the brand is editorial/premium/classical. Lowercase reads as more current and gives more letterform-modification opportunity (lowercase has more curves and more variation than uppercase).

## Weight selection

| Weight | When |
|---|---|
| Light (300) | Premium, editorial, fashion. Risky — looks weak at small sizes. |
| Regular (400) | Almost never for logos — too generic. |
| Medium (500) | Editorial, refined. |
| Semibold (600) | **Default for tech wordmarks.** Strong without being heavy. |
| Bold (700) | Bold-statement brands, consumer-facing, kid-friendly. |
| Extrabold (800) / Black (900) | Sports, energy, impact brands. Dated for tech. |

Don't go heavier than Bold for a tech/SaaS wordmark unless the brand explicitly demands impact.

## Tracking (letter-spacing)

For wordmarks rendered as paths, "tracking" is built into your inter-letter coordinate spacing. Rules:

- **All-lowercase wordmarks**: slight negative tracking (tighten 2-5% from default)
- **All-uppercase wordmarks**: slight positive tracking (loosen 5-10% from default — uppercase needs more breathing room)
- **Sentence case**: default tracking
- **Sub-200px display sizes**: add ~5% tracking for legibility

Avoid tracking that's so tight letters touch (unless intentional ligature) or so loose they fragment.

## Typeface in brand metadata

When outputting the brand metadata, name the typeface specifically:

```
Recommended typeface: Inter Semibold (600), tracking -10
```

Not:
```
Recommended typeface: A geometric sans-serif
```

The first lets the host app render the wordmark consistently anywhere. The second is useless metadata.

If letterform modifications were applied, note them:

```
Recommended typeface: Inter Semibold (600), with custom modifications:
- Lowercase 't' has truncated horizontal bar (right side cut at 75% length)
- Lowercase 'a' has connected to following 'r' via custom ligature
```

This way the host app (and the user) understands what's custom vs. what's the typeface.
