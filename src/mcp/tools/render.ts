import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { findBoard, loadConfig } from "../../config.js";
import type { Capturer } from "../../render/capture.js";
import type { DevServer } from "../../server/dev-server.js";

export interface RenderArgs {
  board?: string;
  scale?: number;
}

export async function toolRenderBoard(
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
