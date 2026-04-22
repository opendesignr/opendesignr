import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadConfig } from "../../config.js";
import { flattenTokens, hasTokensSource, TOKENS_SOURCE_REL } from "../../tokens/sync.js";

export async function toolListBoards(cwd: string): Promise<CallToolResult> {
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

export async function toolListVideos(cwd: string): Promise<CallToolResult> {
  const cfg = await loadConfig(cwd);
  const videos = cfg.videos ?? [];
  const summary = videos.map((v) => ({
    name: v.name,
    width: v.width,
    height: v.height,
    duration: v.duration,
    fps: v.fps ?? 30,
    entry: v.entry,
    scenes: (v.scenes ?? []).map((s) => ({
      name: s.name,
      entry: s.entry,
      start: s.start,
      end: s.end,
    })),
  }));
  return {
    content: [
      {
        type: "text",
        text:
          summary.length === 0
            ? "No videos configured. Create one with `boardwright video add <name>`."
            : JSON.stringify(summary, null, 2),
      },
    ],
  };
}

export async function toolGetTokens(cwd: string): Promise<CallToolResult> {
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
