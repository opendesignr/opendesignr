# Boardwright

Zero-build React canvas CLI for AI agents.

Scaffold a design project, live-edit JSX with auto-reload, export pixel-perfect PNGs via Playwright. No bundler, no framework lock-in, no ceremony — just JSX, tokens, and a browser.

Built so Claude Code (or any AI coding agent) can edit a component, read back the rendered pixels, and iterate — the loop that a designer-in-a-box actually needs.

## Why

Most design tools are built for humans dragging shapes. Boardwright is built for agents editing code.

- **Zero build step.** Components are plain JSX, transpiled in the browser via `@babel/standalone`. No Webpack/Vite/Next.js to fight.
- **`window.X` globals.** Components register themselves globally so boards just use `<Card>` without imports. This lets agents discover the component surface area by scanning `components/`.
- **Board-first, not story-first.** A board is an artboard: fixed width × height, one JSX entry, direct DOM render. Perfect for App Store screenshots, OG cards, marketing shots.
- **Playwright export.** Real Chromium → pixel-accurate PNG at any `deviceScaleFactor`.

## Install

```bash
npm install -g boardwright
# or run without install:
npx boardwright init my-canvas
```

## Quick start

```bash
npx boardwright init my-canvas
cd my-canvas
npm install               # pulls Playwright
boardwright serve         # http://localhost:8765
```

Edit `boards/hello.jsx`. The browser reloads within ~100 ms.

## Commands

```bash
boardwright init [dir]              # scaffold template into dir (default: .)
boardwright init my-canvas --force  # overwrite non-empty dir

boardwright serve                   # dev server @ localhost:8765
boardwright serve --port 3000

boardwright render                  # render every board → ./out/<name>.png
boardwright render --board hello    # single board
boardwright render --out ./exports  # custom output dir
boardwright render --scale 2        # retina (./out/hello@2x.png)
```

## Project layout

After `boardwright init`:

```
my-canvas/
├── boardwright.config.js   # list your boards here
├── canvas.html             # zero-build HTML shell
├── tokens.js               # window.TOKENS for boards
├── tokens/tokens.json      # source of truth (Style Dictionary shape)
├── boards/
│   └── hello.jsx           # one file per board
├── components/
│   ├── primitives.jsx      # Box, Card, Text, Button, Stack
│   └── icon.jsx            # <Icon name="…" /> from ./icons/
├── icons/                  # SVGs — paths use currentColor
└── package.json
```

## Writing a board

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

ReactDOM.createRoot(document.getElementById("root")).render(<OgCard />);
```

Then register it in `boardwright.config.js`:

```js
export default {
  boards: [
    { name: "hello", entry: "boards/hello.jsx", width: 1320, height: 2868 },
    { name: "og-card", entry: "boards/og-card.jsx", width: 1200, height: 630 },
  ],
};
```

Visit `http://localhost:8765/?board=og-card`.

## Why it works for AI agents

- **Files are the UI.** No Figma file format, no API call — the agent edits `.jsx` and reads back HTML + a PNG.
- **Token file is a flat JS object.** Agents can grep `T.color.brand` and know what's available.
- **Each board is isolated.** One JSX file = one board. Small context window, big signal.
- **`boardwright render` is deterministic.** Run it from CI or an agent loop; the PNG is the source of truth for visual diff.

## MCP (Claude Code, agents)

Boardwright ships an MCP server so agents can drive the canvas natively:

```bash
boardwright mcp           # stdio transport
```

Tools exposed:
- `list_boards` — returns `[{name, width, height, entry}]`
- `get_tokens` — returns flat token JSON (colors, spacing, radius, shadows, fonts)
- `render_board` — renders a board and returns BOTH the PNG as image content AND the saved file path, so the agent can literally see the pixels it just produced

### Hook into Claude Code

Add to your `~/.claude.json` (or project-level `.mcp.json`):

```json
{
  "mcpServers": {
    "boardwright": {
      "command": "boardwright",
      "args": ["mcp", "--cwd", "/absolute/path/to/your/canvas"]
    }
  }
}
```

Then ask Claude Code things like *"render the og-card board and show me"* — it'll call `render_board`, get the PNG back, see it, and suggest edits.

File editing (JSX, tokens) uses Claude Code's built-in `Read`/`Edit` tools, so MCP stays minimal and focused on the board/token/render triangle.

## What's next

- Platform-specific token emit (Swift enums, CSS custom properties) from `tokens/tokens.json`.
- Storybook-style MDX docs per board (optional).

## License

MIT
