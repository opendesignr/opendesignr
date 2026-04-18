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
import { drainComments, nextComment } from "./inbox.js";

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
        name: "await_comment",
        description:
          "BLOCK until the human user drops a comment pin on the canvas (by pressing C in the browser, clicking a spot, and typing a note), or until timeout. Returns the comment with its board, board-space x/y coordinates, and text. Call this in a loop when you want the user to guide design edits from the browser — each comment becomes a human-in-the-loop instruction from the canvas.",
        inputSchema: {
          type: "object",
          properties: {
            timeout_seconds: {
              type: "number",
              description:
                "How long to wait before giving up. Default 60. Max 300.",
              default: 60,
            },
          },
        },
      },
      {
        name: "poll_comments",
        description:
          "Drain all currently-pending canvas comments without blocking. Returns an array (possibly empty) and clears the queue. Use when you want to sweep anything the user dropped while you were busy. For blocking behavior use await_comment.",
        inputSchema: { type: "object", properties: {} },
      },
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
        if (name === "await_comment") {
          await ensureDevServer(opts.cwd); // server must be up for the user to POST
          const timeoutSec = Math.max(
            1,
            Math.min(300, Number((args as { timeout_seconds?: number })?.timeout_seconds ?? 60)),
          );
          const c = await nextComment(timeoutSec * 1000);
          if (!c) {
            return {
              content: [
                {
                  type: "text",
                  text: `No comment received within ${timeoutSec}s. Queue empty. Call await_comment again to keep listening.`,
                },
              ],
            };
          }
          return {
            content: [
              {
                type: "text",
                text:
                  `New canvas comment:\n` +
                  `  board: ${c.board ?? "(unknown)"}\n` +
                  `  x,y  : ${c.x ?? "?"}, ${c.y ?? "?"} (board coords)\n` +
                  `  time : ${new Date(c.createdAt).toISOString()}\n` +
                  `  text : ${c.text}\n\n` +
                  `Respond to the user's intent, then call await_comment again to keep the loop open.`,
              },
            ],
          };
        }
        if (name === "poll_comments") {
          const all = drainComments();
          if (all.length === 0) {
            return {
              content: [
                { type: "text", text: "No pending canvas comments." },
              ],
            };
          }
          const formatted = all
            .map(
              (c, i) =>
                `[${i + 1}] ${c.board ?? "?"} @ ${c.x ?? "?"},${c.y ?? "?"}: ${c.text}`,
            )
            .join("\n");
          return {
            content: [
              {
                type: "text",
                text: `${all.length} comment(s), queue cleared:\n${formatted}`,
              },
            ],
          };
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
