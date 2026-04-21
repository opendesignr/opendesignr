import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { DevServer } from "../../server/dev-server.js";
import { runExport, type ExportFormat } from "../../export/pipeline.js";
import { assertExportFormats, parseFigmaMode, parseReactStyle, parseResponsiveMode } from "../../export/options.js";

export interface ExportArgs {
  board?: string;
  allBoards?: boolean;
  formats?: string[];
  target?: string;
  scale?: number;
  reactStyle?: string;
  figmaMode?: string;
  responsive?: string;
}

export function toolListExportFormats(): CallToolResult {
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

export async function toolExportBoard(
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
  assertExportFormats(formats);

  const server = await ensureDevServer(cwd);

  const results = await runExport({
    cwd,
    board: args.allBoards ? undefined : args.board,
    allBoards: args.allBoards,
    formats,
    scale: args.scale ?? 1,
    port: 0,
    target: args.target,
    reactStyle: parseReactStyle(args.reactStyle),
    figmaMode: parseFigmaMode(args.figmaMode),
    responsive: parseResponsiveMode(args.responsive),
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
