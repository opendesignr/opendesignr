# design-systems/

Drop one or more `DESIGN.md` files here — one per style guide.

Each subfolder holds a single design system:

```
design-systems/
  linear.app/
    DESIGN.md
  my-brand/
    DESIGN.md
```

Managed by the `boardwright` CLI:

| Command | What it does |
|---|---|
| `boardwright ds catalog` | List 69 curated systems (linear.app, stripe, notion, …). |
| `boardwright ds add <slug>` | Download the curated `DESIGN.md` into `design-systems/<slug>/`. |
| `boardwright ds new <name>` | Scaffold a blank 9-section template for a custom system. |
| `boardwright ds list` | Show what's installed here. |
| `boardwright ds remove <name>` | Delete a design system folder. |

Once a `DESIGN.md` is present, tell the chat drawer:

> Use `design-systems/linear.app/DESIGN.md` as the style guide for this board.

The agent will read it before styling and fall back to `tokens/tokens.json` for
the Boardwright-specific `T.color.*`, `T.space[*]`, etc. tokens.

`DESIGN.md` format reference: https://stitch.withgoogle.com/docs/design-md/format/
Curated source: https://github.com/VoltAgent/awesome-design-md
