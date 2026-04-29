// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Ahmet Gül

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { createServer as createHttpServer } from "node:http";
import { randomUUID } from "node:crypto";
import { loadConfig, findBoard } from "../config.js";
import { startDevServer, type DevServer } from "../server/dev-server.js";
import { createCapturer, type Capturer } from "../render/capture.js";
import {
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
  toolGenerateImageForElement,
  type SelectByDescArgs,
} from "./tools/selection.js";
import { MCP_TOOL_DEFS } from "./tools/defs.js";
import {
  toolExportBoard,
  toolExportVideo,
  toolListExportFormats,
  type ExportArgs,
  type ExportVideoArgs,
} from "./tools/export.js";
import { toolListBoards, toolListVideos, toolGetTokens } from "./tools/project.js";
import { toolRenderBoard, type RenderArgs } from "./tools/render.js";
import { readEnv } from "../env-alias.js";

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
    // When spawned by `opendesignr serve`'s Codex provider, reuse the parent
    // dev-server instead of booting a second one — otherwise the child MCP
    // sees its own (empty) selection state while the user clicks in the
    // parent's browser. `OPENDESIGNR_SERVER_URL` carries the parent URL.
    const parentUrl = readEnv("OPENDESIGNR_SERVER_URL", "BOARDWRIGHT_SERVER_URL");
    if (parentUrl) {
      writeErr(`opendesignr MCP: attached to parent dev server → ${parentUrl}`);
      const stub: DevServer = {
        url: parentUrl,
        close: async () => {
          /* not ours — leave alone */
        },
        broadcast: () => {
          /* parent owns SSE clients */
        },
      };
      devServer = stub;
      return stub;
    }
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
    { name: "opendesignr", version: "0.2.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: MCP_TOOL_DEFS,
  }));

  server.setRequestHandler(
    CallToolRequestSchema,
    async (req): Promise<CallToolResult> => {
      const { name, arguments: args } = req.params;
      try {
        if (name === "list_boards") return await toolListBoards(opts.cwd);
        if (name === "list_videos") return await toolListVideos(opts.cwd);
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
        if (name === "export_video")
          return await toolExportVideo(
            opts.cwd,
            (args ?? {}) as ExportVideoArgs,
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
        if (name === "generate_image_for_element") {
          const s = await ensureDevServer(opts.cwd);
          return await toolGenerateImageForElement(
            s.url,
            (args ?? {}) as unknown as Parameters<typeof toolGenerateImageForElement>[1],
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

  // OPENDESIGNR_MCP_HTTP_PORT (legacy: BOARDWRIGHT_MCP_HTTP_PORT) switches the
  // transport from stdio to Streamable HTTP. Cloud tenants run with this set so
  // external Claude Code can drive the remote canvas; local users leave it
  // unset and keep stdio (regression-free).
  const httpPortEnv = readEnv("OPENDESIGNR_MCP_HTTP_PORT", "BOARDWRIGHT_MCP_HTTP_PORT");
  if (httpPortEnv) {
    const port = Number(httpPortEnv);
    if (!Number.isFinite(port) || port <= 0) {
      throw new Error(`Invalid OPENDESIGNR_MCP_HTTP_PORT: ${httpPortEnv}`);
    }
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });
    await server.connect(transport);
    const httpServer = createHttpServer((req, res) => {
      transport.handleRequest(req, res).catch((err) => {
        writeErr("[mcp-http] handleRequest failed:", err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.end();
        }
      });
    });
    httpServer.listen(port, "0.0.0.0", () => {
      writeErr(`boardwright MCP: HTTP transport listening on :${port}`);
    });
    return;
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

