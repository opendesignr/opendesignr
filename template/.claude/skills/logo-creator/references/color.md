# Color Reference

Read this in Phase 3 when picking colors. Color is the second most decisive logo decision after construction — wrong color undermines correct construction.

## The default rule: one color

**Most production logos are one color.** A single fill is what makes a logo work in every context: black-on-white print, white-on-dark UI, embroidery, single-color screen printing, foil stamping, embossing. The moment you go to two colors, you've eliminated a bunch of real-world placements.

Default to a single fill. Only go to two-tone or gradient if the brief explicitly demands it.

## Single-color picking by sector

When you have one color choice, pick from this matrix. The ranges are HSL, but output as hex.

### Tech, SaaS, fintech
- **Indigo / electric blue** — `#4F46E5`, `#3B82F6`, `#1E40AF`. Default tech color. Read as: trust, precision, intelligence.
- **Near-black** — `#0F172A`, `#171717`. Read as: premium, refined, infrastructure-grade.
- **Vivid green** — `#10B981`, `#059669`. Read as: growth, fintech-positive (think Robinhood, Stripe legacy).
- **Electric purple** — `#7C3AED`, `#8B5CF6`. Read as: modern, AI-adjacent, creator-tools.

### Consumer, lifestyle, wellness
- **Warm coral / red** — `#EF4444`, `#F87171`. Read as: energetic, friendly.
- **Forest green** — `#15803D`, `#16A34A`. Read as: natural, grounded, wellness.
- **Warm cream / off-white on dark** — `#F5F5F4` background with `#0C0A09` mark. Read as: refined, considered.
- **Terracotta / clay** — `#C2410C`, `#EA580C`. Read as: earthy, artisanal.

### Editorial, premium, fashion, hospitality
- **Pure black** — `#000000`. Read as: timeless, luxury, certain.
- **Deep navy** — `#0F172A`, `#1E293B`. Read as: premium without austerity.
- **Burgundy / oxblood** — `#7F1D1D`, `#991B1B`. Read as: heritage, sommelier.
- **Cream + black** — wordmark in `#000` on `#FEFCE8` background as part of the brand metadata.

### Industrial, technical, enterprise
- **Steel gray** — `#475569`, `#64748B`. Read as: precise, engineered.
- **Deep blue** — `#1E3A8A`, `#1E40AF`. Read as: enterprise, trusted.
- **Pure black** — `#000`. Read as: technical, no-nonsense.

### Creative, agency, studio
- Often **near-black** (`#0F172A`) for the wordmark and a single accent color for the mark.
- Avoid prescribing — creative brands often want to define their own color.

### When the user names a color preference
Take it. Don't argue with stated preferences. But:
- If they say "blue", pick a *specific* blue from the matrix above and propose it. Don't use `#0000FF` (pure RGB blue is rarely a good logo color).
- If they say "make it green", pick a green that fits their sector — fintech green is different from wellness green is different from tech green.
- Always name the specific hex in the metadata so the host app can use it as a token.

## When two colors are right

Two-color logos work when:

1. **The mark and the wordmark are deliberately distinct** — mark in a brand color, wordmark in near-black. (Slack-style.)
2. **The mark has internal contrast** — a circle with a cutout where the cutout reveals the page, but is rendered as a different color for emphasis.
3. **The brief explicitly calls for "two-tone" or "duo-color"**.

Pairing rules:

- **Brand color + neutral** is safest. The neutral is near-black (`#0F172A`) or a very dark gray.
- **Two saturated colors** is risky. Almost always reads as "design student" rather than "production logo." Avoid unless the brief is a children's brand or explicitly playful.
- **Tonal pairing** (two shades of the same hue) is sophisticated. `#1E40AF` mark + `#3B82F6` accent works.

## When gradients are right (rarely)

Gradients work when:

1. **The brand is explicitly "Web 3.0", AI-generation, or futurist** — Anthropic uses gradient, Stripe sometimes does for accent visuals.
2. **The brief specifically requests it.**
3. **The gradient is subtle** — within ~15% hue shift, low contrast.

Gradient rules:

- **Linear gradients only** for logos. Radial gradients almost always look amateurish in logo contexts.
- **Two color stops** — never three.
- **Direction is top-left → bottom-right (135°)** by default. Other angles read as "trying too hard."
- **Document both stops in metadata** so the host app can use them as tokens.

Example metadata for a gradient logo:
```
Primary fill: linear-gradient(135deg, #3B82F6 0%, #8B5CF6 100%)
Stop 1: #3B82F6 (blue)
Stop 2: #8B5CF6 (purple)
Solid fallback (for monochrome contexts): #6366F1
```

The solid fallback is critical — gradients break in single-color contexts (printing, embroidery, dark mode that flattens), so always provide one.

## Contrast minimums

Logos must meet contrast requirements against the backgrounds they'll be placed on:

| Use | Minimum contrast ratio |
|---|---|
| Logo on white background | 4.5:1 |
| Logo on dark background | 4.5:1 |
| Logo as part of UI (next to body text) | 4.5:1 |
| Logo at very small sizes (<24px) | 7:1 |

If your color choice fails contrast on white or dark, you need a variant. Always include in metadata:

```
Variants:
- Primary: #4F46E5 on light backgrounds (contrast: 7.2:1 on #FFF)
- White-on-dark: #FFFFFF on backgrounds darker than #1E293B
- Black-on-white: #000000 fallback for print or single-color contexts
```

## Dark mode considerations

Modern apps render in both light and dark mode. The brand metadata should specify:

- **Light mode color**: the primary brand color, used on light backgrounds
- **Dark mode color**: usually a slightly lighter / more saturated version, OR the same color if it has enough contrast on dark
- **Inversion rule**: when does the logo flip? (e.g., "logo flips to white when background luminance < 50%")

Default behavior: if the primary brand color has 4.5:1 contrast on both light and dark mode UI background, use it on both. If not, specify a dark mode variant.

## Why this matters for AI design apps

Boardwright (or any AI design app) will use the brand color metadata to:

1. Generate a brand color token system in the project
2. Suggest matching UI accents elsewhere in the design
3. Handle light/dark mode logo swaps automatically
4. Warn the user if they place the logo on a low-contrast background

If the metadata doesn't specify these, the host app falls back to inferring from the SVG fill — which is a strictly worse experience than getting them named.

## Output format reminder

In the output metadata block, list colors as:

```
Primary color: #4F46E5 (Indigo)
Secondary color: #FFFFFF (White, used for negative space and dark-mode logo)
Background recommendation: #FFFFFF light / #0F172A dark
```

Always name the color (Indigo, Forest, Terracotta) in addition to the hex. Names are how design teams actually communicate about colors — "use indigo" is faster than "use #4F46E5".
