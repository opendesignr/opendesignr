import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig, findBoard } from "../config.js";
import { startDevServer, type DevServer } from "../server/dev-server.js";
import { createCapturer, type Capturer } from "../render/capture.js";
import {
  flattenTokens,
  hasTokensSource,
  TOKENS_SOURCE_REL,
} from "../tokens/sync.js";
import { runExport, type ExportFormat } from "../export/pipeline.js";
import {
  SELECTION_TOOL_DEFS,
  toolGetCurrentSelection,
  toolPatchSelectedStyle,
  toolPatchLoc,
  toolAlignSelection,
  toolDistributeSelection,
  toolSetLayerOrder,
  toolReplaceText,
  toolInsertComponent,
  toolProposeChange,
  toolSelectByDescription,
  type SelectByDescArgs,
} from "./tools/selection.js";

interface StartOptions {
  cwd: string;
}

export async function startMcpServer(opts: StartOptions): Promise<void> {
  // MCP stdio transport owns stdout — reroute stray logs to stderr so they
  // don't corrupt the JSON-RPC framing.
  const writeErr = (...parts: unknown[]) => {
    process.stderr.write(parts.map(String).join(" ") + "\n");
  };
  console.log = writeErr;
  console.info = writeErr;
  console.warn = writeErr;

  // Persistent, MCP-session-scoped dev server. Lazily started on the first
  // render_board / watch_url call, kept alive until the stdio transport
  // closes, so the user can open the URL in a browser and watch the canvas
  // hot-reload while the agent iterates.
  let devServer: DevServer | null = null;
  let capturer: Capturer | null = null;
  let starting: Promise<DevServer> | null = null;

  async function ensureDevServer(cwd: string): Promise<DevServer> {
    if (devServer) return devServer;
    if (starting) return starting;
    starting = (async () => {
      const port = 9000 + Math.floor(Math.random() * 900);
      const s = await startDevServer({ cwd, port, host: "localhost" });
      writeErr(`boardwright MCP: dev server live → ${s.url}`);
      devServer = s;
      starting = null;
      return s;
    })();
    return starting;
  }

  async function ensureCapturer(): Promise<Capturer> {
    if (capturer) return capturer;
    capturer = await createCapturer();
    return capturer;
  }

  async function cleanup(): Promise<void> {
    try {
      if (capturer) await capturer.close();
    } catch {
      // ignore
    }
    try {
      if (devServer) await devServer.close();
    } catch {
      // ignore
    }
    capturer = null;
    devServer = null;
  }

  // Graceful shutdown when the MCP client disconnects or the process is
  // signalled. stdin 'end' fires on stdio pipe close (the Claude Code
  // scenario); SIGTERM/SIGINT cover manual kills.
  const shutdown = (): void => {
    cleanup().finally(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  process.stdin.on("end", shutdown);
  process.stdin.on("close", shutdown);

  const server = new Server(
    { name: "boardwright", version: "0.2.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: "list_boards",
        description:
          "List all boards defined in boardwright.config.js. Returns each board's name, entry JSX path, and dimensions (width × height).",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "get_tokens",
        description:
          "Return the current design tokens (colors, spacing, radius, shadows, fonts) as a flat JSON object. Source: tokens/tokens.json flattened. Use this to discover what T.color.* / T.space.* values exist before editing JSX boards.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "watch_url",
        description:
          "Start (or return) the URL of the persistent dev server that the MCP session owns. The human user can open this URL in a browser to watch the canvas live while the agent edits and re-renders. The server hot-reloads on every JSX/token change.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "render_board",
        description:
          "Render a board to PNG with headless Chromium and return BOTH the image content (so you can see it) and the saved file path. Reuses a persistent dev server so the user can open its URL in a browser and watch. The URL is included in the text response.",
        inputSchema: {
          type: "object",
          properties: {
            board: {
              type: "string",
              description:
                "Board name as declared in boardwright.config.js (e.g. 'hello', 'og-card').",
            },
            scale: {
              type: "number",
              description:
                "Device scale factor. 1 = native pixels, 2 = retina. Default 1.",
              default: 1,
            },
          },
          required: ["board"],
        },
      },
      {
        name: "list_export_formats",
        description:
          "List the export formats boardwright can produce, with a one-line description of each. Use this to discover export options before calling export_board.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "export_board",
        description:
          "Export a board to one or more target formats. Returns the absolute path to each produced artifact (never raw content — files can be large). Formats: 'zip' = resumable project snapshot; 'agent' = ZIP + EXPORT.md + ir.json + render.png + auto-loading consumer skill for a third-party AI agent; 'html' = static HTML + CSS; 'react' = clean React (.tsx) + components + tokens; 'figma' = boardwright.figma.json payload + companion plugin template (or SVG if figmaMode='svg-fallback'); 'vite' = runnable Vite + React starter project; 'next' = runnable Next.js 15 App Router starter project; 'png'/'jpeg' = raster image at the board's authored pixel size; 'pdf' = single-page PDF (vector text preserved). Set allBoards: true to export every board in the project in one call.",
        inputSchema: {
          type: "object",
          properties: {
            board: {
              type: "string",
              description:
                "Board name as declared in boardwright.config.js (e.g. 'hello'). Omit when using allBoards.",
            },
            allBoards: {
              type: "boolean",
              description:
                "When true, export every board in the project. Mutually exclusive with `board`.",
            },
            formats: {
              type: "array",
              items: {
                type: "string",
                enum: ["zip", "agent", "html", "react", "figma", "vite", "next", "png", "jpeg", "pdf"],
              },
              description:
                "Formats to emit. Any combination. Default: ['zip','agent'] if omitted.",
            },
            target: {
              type: "string",
              description:
                "Optional free-text hint propagated into the agent bundle's EXPORT.md (e.g. 'port to SwiftUI' or 'recreate in Next.js Tailwind').",
            },
            scale: {
              type: "number",
              description: "Render scale for embedded previews. 1 or 2. Default 1.",
              default: 1,
            },
            reactStyle: {
              type: "string",
              enum: ["css-modules", "tailwind", "styled", "inline"],
              description: "React emitter style. Default 'inline'.",
            },
            figmaMode: {
              type: "string",
              enum: ["plugin-json", "svg-fallback"],
              description: "Figma emitter mode. Default 'plugin-json'.",
            },
            responsive: {
              type: "string",
              enum: ["off", "scale", "breakpoints"],
              description:
                "Responsive wrapper. 'off' (default) preserves the board's authored pixel size. 'scale' wraps HTML/Vite/Next output in a transform: scale wrapper so the whole design shrinks proportionally on narrower viewports. 'breakpoints' captures the board at each entry in BoardConfig.breakpoints[] (manage via `boardwright breakpoint add`) and emits @media queries — real responsive behavior, but only as strong as the board's useBreakpoint() authoring. scale/breakpoints are ignored by zip/agent/figma.",
            },
          },
          required: ["board"],
        },
      },
      ...SELECTION_TOOL_DEFS,
    ],
  }));

  server.setRequestHandler(
    CallToolRequestSchema,
    async (req): Promise<CallToolResult> => {
      const { name, arguments: args } = req.params;
      try {
        if (name === "list_boards") return await toolListBoards(opts.cwd);
        if (name === "get_tokens") return await toolGetTokens(opts.cwd);
        if (name === "watch_url") {
          const s = await ensureDevServer(opts.cwd);
          return {
            content: [
              {
                type: "text",
                text: `Open this in your browser to watch the canvas live:\n${s.url}\n\nThe server reloads on every JSX/token change and will stay up for as long as this MCP session lasts.`,
              },
            ],
          };
        }
        if (name === "render_board")
          return await toolRenderBoard(
            opts.cwd,
            (args ?? {}) as RenderArgs,
            ensureDevServer,
            ensureCapturer,
          );
        if (name === "list_export_formats") return toolListExportFormats();
        if (name === "export_board")
          return await toolExportBoard(
            opts.cwd,
            (args ?? {}) as ExportArgs,
            ensureDevServer,
          );
        if (name === "get_current_selection") {
          const s = await ensureDevServer(opts.cwd);
          return await toolGetCurrentSelection(s.url);
        }
        if (name === "patch_selected_style") {
          const s = await ensureDevServer(opts.cwd);
          return await toolPatchSelectedStyle(
            s.url,
            (args ?? {}) as { styles?: Record<string, string> },
          );
        }
        if (name === "patch_loc") {
          const s = await ensureDevServer(opts.cwd);
          return await toolPatchLoc(
            s.url,
            (args ?? {}) as {
              board?: string;
              loc?: string;
              text?: string;
              styles?: Record<string, string>;
            },
          );
        }
        if (name === "align_selection") {
          const s = await ensureDevServer(opts.cwd);
          return await toolAlignSelection(
            s.url,
            (args ?? {}) as { mode?: "left" | "center" | "right" | "top" | "middle" | "bottom" },
          );
        }
        if (name === "distribute_selection") {
          const s = await ensureDevServer(opts.cwd);
          return await toolDistributeSelection(
            s.url,
            (args ?? {}) as { axis?: "horizontal" | "vertical" },
          );
        }
        if (name === "set_layer_order") {
          const s = await ensureDevServer(opts.cwd);
          return await toolSetLayerOrder(
            s.url,
            (args ?? {}) as {
              board?: string;
              srcLoc?: string;
              destLoc?: string;
              position?: "before" | "after" | "child-start" | "child-end";
            },
          );
        }
        if (name === "replace_text") {
          const s = await ensureDevServer(opts.cwd);
          return await toolReplaceText(
            s.url,
            (args ?? {}) as {
              board?: string;
              loc?: string;
              text?: string;
              newText?: string;
            },
          );
        }
        if (name === "insert_component") {
          const s = await ensureDevServer(opts.cwd);
          return await toolInsertComponent(
            s.url,
            (args ?? {}) as {
              board?: string;
              targetLoc?: string;
              targetText?: string;
              position?: "before" | "after" | "child-start" | "child-end";
              snippet?: string;
              componentName?: string;
            },
          );
        }
        if (name === "propose_change") {
          const s = await ensureDevServer(opts.cwd);
          return await toolProposeChange(
            s.url,
            (args ?? {}) as Parameters<typeof toolProposeChange>[1],
          );
        }
        if (name === "select_by_description") {
          const s = await ensureDevServer(opts.cwd);
          const cap = await ensureCapturer();
          const cfg = await loadConfig(opts.cwd);
          const getCatalog = async (boardName: string) => {
            const b = findBoard(cfg, boardName);
            if (!b) {
              const names = cfg.boards.map((x) => x.name).join(", ");
              throw new Error(
                `Board '${boardName}' not found. Available: ${names || "(none)"}`,
              );
            }
            return cap.catalog({ serverUrl: s.url, board: b });
          };
          return await toolSelectByDescription(
            (args ?? {}) as SelectByDescArgs,
            getCatalog,
          );
        }
        return {
          content: [{ type: "text", text: `Unknown tool: ${name}` }],
          isError: true,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: "text", text: `Error: ${msg}` }],
          isError: true,
        };
      }
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function toolListBoards(cwd: string): Promise<CallToolResult> {
  const cfg = await loadConfig(cwd);
  const summary = cfg.boards.map((b) => ({
    name: b.name,
    width: b.width,
    height: b.height,
    entry: b.entry,
  }));
  return {
    content: [
      {
        type: "text",
        text:
          summary.length === 0
            ? "No boards configured. Add entries to boardwright.config.js."
            : JSON.stringify(summary, null, 2),
      },
    ],
  };
}

async function toolGetTokens(cwd: string): Promise<CallToolResult> {
  if (await hasTokensSource(cwd)) {
    const src = resolve(cwd, TOKENS_SOURCE_REL);
    const raw = await readFile(src, "utf-8");
    const parsed = JSON.parse(raw);
    const flat = flattenTokens(parsed);
    return {
      content: [{ type: "text", text: JSON.stringify(flat, null, 2) }],
    };
  }
  // Fallback: no tokens.json — user is using tokens.js only.
  const jsPath = resolve(cwd, "tokens.js");
  if (existsSync(jsPath)) {
    const raw = await readFile(jsPath, "utf-8");
    return {
      content: [
        {
          type: "text",
          text: `No tokens/tokens.json found. Raw tokens.js contents:\n\n${raw}`,
        },
      ],
    };
  }
  return {
    content: [
      {
        type: "text",
        text: "No tokens found. Expected tokens/tokens.json or tokens.js in project root.",
      },
    ],
    isError: true,
  };
}

interface RenderArgs {
  board?: string;
  scale?: number;
}

interface ExportArgs {
  board?: string;
  allBoards?: boolean;
  formats?: string[];
  target?: string;
  scale?: number;
  reactStyle?: string;
  figmaMode?: string;
  responsive?: string;
}

function toolListExportFormats(): CallToolResult {
  const formats = [
    { name: "zip", summary: "Resumable project snapshot (boards/components/tokens/config/assets)." },
    { name: "agent", summary: "ZIP + EXPORT.md + ir.json + render.png + auto-loading consumer skill for a third-party AI agent." },
    { name: "html", summary: "Static HTML + deduplicated CSS classes. Framework-free." },
    { name: "react", summary: "Clean .tsx React package (board + components + tokens) with window.* plumbing unwrapped." },
    { name: "figma", summary: "boardwright.figma.json payload + companion plugin (or SVG with figmaMode='svg-fallback')." },
    { name: "vite", summary: "Runnable Vite + React starter project (pnpm install && pnpm dev)." },
    { name: "next", summary: "Runnable Next.js 15 App Router starter project (pnpm install && pnpm dev)." },
    { name: "png", summary: "Raster PNG at the board's authored pixel size (@2x if scale=2)." },
    { name: "jpeg", summary: "Raster JPEG (quality 92) at the board's authored pixel size." },
    { name: "pdf", summary: "Single-page PDF via Chromium print-to-PDF (vector text preserved)." },
  ];
  return { content: [{ type: "text", text: JSON.stringify(formats, null, 2) }] };
}

async function toolExportBoard(
  cwd: string,
  args: ExportArgs,
  ensureDevServer: (cwd: string) => Promise<DevServer>,
): Promise<CallToolResult> {
  if (!args.allBoards && (!args.board || typeof args.board !== "string")) {
    throw new Error("either `board` or `allBoards: true` is required");
  }
  const formats = (args.formats && args.formats.length > 0
    ? args.formats
    : ["zip", "agent"]) as ExportFormat[];
  const validFormats: ExportFormat[] = [
    "zip",
    "agent",
    "html",
    "react",
    "figma",
    "vite",
    "next",
    "png",
    "jpeg",
    "pdf",
  ];
  for (const f of formats) {
    if (!validFormats.includes(f)) {
      throw new Error(`unknown format "${f}". Valid: ${validFormats.join(", ")}.`);
    }
  }

  const server = await ensureDevServer(cwd);

  const results = await runExport({
    cwd,
    board: args.allBoards ? undefined : args.board,
    allBoards: args.allBoards,
    formats,
    scale: args.scale ?? 1,
    port: 0,
    target: args.target,
    reactStyle: (args.reactStyle as "css-modules" | "tailwind" | "styled" | "inline" | undefined) ?? undefined,
    figmaMode: (args.figmaMode as "plugin-json" | "svg-fallback" | undefined) ?? undefined,
    responsive: (args.responsive as "off" | "scale" | "breakpoints" | undefined) ?? undefined,
    reuseServerUrl: server.url,
  });

  const lines: string[] = [];
  for (const r of results) {
    lines.push(`Board: ${r.board}`);
    lines.push(`  outDir: ${r.outDir}`);
    for (const a of r.artifacts) {
      const sz = a.bytes ? ` (${a.bytes} bytes)` : "";
      const sum = a.summary ? ` — ${a.summary}` : "";
      lines.push(`  ${a.format}: ${a.path}${sz}${sum}`);
    }
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}

async function toolRenderBoard(
  cwd: string,
  args: RenderArgs,
  ensureDevServer: (cwd: string) => Promise<DevServer>,
  ensureCapturer: () => Promise<Capturer>,
): Promise<CallToolResult> {
  if (!args.board || typeof args.board !== "string") {
    throw new Error("`board` argument is required");
  }
  const cfg = await loadConfig(cwd);
  const board = findBoard(cfg, args.board);
  if (!board) {
    const names = cfg.boards.map((b) => b.name).join(", ");
    throw new Error(
      `Board '${args.board}' not found. Available: ${names || "(none)"}`,
    );
  }
  const scale = Math.max(1, Math.floor(args.scale ?? 1));
  const server = await ensureDevServer(cwd);
  const capturer = await ensureCapturer();
  const outDir = resolve(cwd, ".boardwright/mcp-renders");
  const file = await capturer.capture({
    serverUrl: server.url,
    board,
    outDir,
    scale,
  });
  const buf = await readFile(file);
  const b64 = buf.toString("base64");
  const boardUrl = `${server.url}/?board=${encodeURIComponent(board.name)}`;
  return {
    content: [
      {
        type: "image",
        data: b64,
        mimeType: "image/png",
      },
      {
        type: "text",
        text: `Rendered '${board.name}' at ${board.width}×${board.height} (scale ${scale}x).\nSaved: ${file}\nWatch live: ${boardUrl}`,
      },
    ],
  };
}
