---
name: boardwright-tokens
description: Design-token discipline for Boardwright canvases. Invoke whenever you pick a color, spacing value, corner radius, shadow, or font — in a board, component, or style patch. Read `tokens/tokens.json` to see what's available before styling.
license: MIT
---

# Boardwright tokens skill

Tokens are the **only source of truth** for visual values in a Boardwright canvas. A hardcoded hex, px, or font-family is always a bug.

## The rule

In any JSX file (boards and components alike):

```jsx
const T = window.TOKENS;
```

Then reference the token tree:

- `T.color.<name>` — brand, ink, inkSoft, cream, white, plus whatever the user has defined.
- `T.space[<step>]` — numeric steps (`1..8`), each a px value. Use for padding, margin, gap.
- `T.radius.<size>` — `sm` / `md` / `lg` / `xl`, numeric px.
- `T.shadow.<size>` — `sm` / `md` / `lg`, full `box-shadow` strings.
- `T.font.family` — the font stack.

## Never hardcode

Wrong:

```jsx
<div style={{ color: "#FF5E7E", padding: 24, borderRadius: 32 }}>
```

Right:

```jsx
<div style={{ color: T.color.brand, padding: T.space[5], borderRadius: T.radius.xl }}>
```

If the value you want doesn't exist as a token, **add it to `tokens/tokens.json`** — don't inline it. The dev server re-emits `tokens.js` on every save, so the new token is immediately available as `T.<group>.<newName>`.

## Discovering what exists

Before picking values, Read `tokens/tokens.json` — it's the source of truth. The shape is Style-Dictionary style:

```json
{
  "color": {
    "brand": { "value": "#FF5E7E", "comment": "Primary brand color" },
    ...
  },
  "space": { "1": { "value": 4 }, ..., "8": { "value": 64 } },
  "radius": { "sm": { "value": 8 }, ..., "xl": { "value": 32 } },
  "shadow": { "md": { "value": "0 8px 24px rgba(0,0,0,0.10)" }, ... },
  "font":   { "family": { "value": "..." } }
}
```

The flattened `window.TOKENS` drops the `{value, comment}` wrapper, so in JSX you just read `T.color.brand`.

## Adding a token

Edit `tokens/tokens.json`:

```json
"color": {
  "brand": { "value": "#FF5E7E" },
  "ocean": { "value": "#2E5FB5", "comment": "New accent for Q2 campaign" }
}
```

Save. `tokens.js` is regenerated automatically. The board soft-reloads. `T.color.ocean` is now live.

## Composing with tokens

Spacing rhythm: always use the `T.space` scale. If you need an in-between value, add a new step to the scale rather than hardcoding — it keeps the whole canvas visually consistent.

Color pairs: text-on-surface combinations should both come from `T.color`. If a new surface needs a readable text color, add a token for it (e.g. `color.inkOnBrand`) instead of reaching for `#fff`.

Shadows: the full CSS string lives in the token. Don't inline a second shadow or combine with a raw value — compose new shadows by adding another token entry.

## When the user says "change the brand color to X"

Edit `tokens/tokens.json` — **not** every board that references it. That's the whole point of tokens. Every board using `T.color.brand` updates automatically on the next soft reload.
