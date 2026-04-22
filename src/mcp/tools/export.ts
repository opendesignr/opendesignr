import { resolve, relative } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { DevServer } from "../../server/dev-server.js";
import { runExport, type ExportFormat } from "../../export/pipeline.js";
import { loadConfig, findVideo } from "../../config.js";
import { emitMotionFromSource } from "../../export/emit-motion.js";
import { ensureAnimationsJs } from "../../commands/video-ops.js";
import {
  assertExportFormats,
  parseExportMotionAt,
  parseFigmaMode,
  parsePositiveIntOption,
  parseReactStyle,
  parseResponsiveMode,
} from "../../export/options.js";

export interface ExportArgs {
  board?: string;
  allBoards?: boolean;
  formats?: string[];
  target?: string;
  scale?: number;
  reactStyle?: string;
  figmaMode?: string;
  responsive?: string;
  motionAt?: string | number;
  motionDuration?: number;
  motionFps?: number;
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
    { name: "frames", summary: "PNG frame sequence for the board motion timeline." },
    { name: "gif", summary: "Animated GIF via ffmpeg from captured motion frames." },
    { name: "mp4", summary: "H.264 MP4 via ffmpeg from captured motion frames." },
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
    motionAt: parseExportMotionAt(args.motionAt),
    motionDuration: parsePositiveIntOption("motion-duration", args.motionDuration, { min: 1, max: 60_000 }),
    motionFps: parsePositiveIntOption("motion-fps", args.motionFps, { min: 1, max: 60 }),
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

export interface ExportVideoArgs {
  video?: string;
  format?: "frames" | "gif" | "mp4";
  fps?: number;
  out?: string;
}

export async function toolExportVideo(
  cwd: string,
  args: ExportVideoArgs,
  ensureDevServer: (cwd: string) => Promise<DevServer>,
): Promise<CallToolResult> {
  const videoName = args.video;
  if (!videoName) {
    return {
      content: [{ type: "text", text: "Error: `video` argument is required." }],
      isError: true,
    };
  }
  const cfg = await loadConfig(cwd);
  const video = findVideo(cfg, videoName);
  if (!video) {
    const names = (cfg.videos ?? []).map((v) => v.name).join(", ");
    return {
      content: [
        {
          type: "text",
          text: `Error: video "${videoName}" not found. Available: ${names || "(none)"}`,
        },
      ],
      isError: true,
    };
  }
  const format = args.format ?? "mp4";
  if (format !== "frames" && format !== "gif" && format !== "mp4") {
    return {
      content: [{ type: "text", text: `Error: invalid format "${String(format)}"` }],
      isError: true,
    };
  }
  await ensureAnimationsJs(cwd);
  const server = await ensureDevServer(cwd);
  const outDir = resolve(cwd, args.out ?? "out/export", video.name);
  const fps = args.fps ?? video.fps ?? 30;
  const artifacts = await emitMotionFromSource({
    source: {
      name: video.name,
      width: video.width,
      height: video.height,
      urlPath: `/?video=${encodeURIComponent(video.name)}&_render=1`,
    },
    serverUrl: server.url,
    outDir,
    format,
    fps,
    durationMs: Math.round(video.duration * 1000),
  });
  const lines: string[] = [
    `Exported video "${video.name}" (${format})`,
    `  outDir: ${outDir}`,
  ];
  for (const a of artifacts) {
    const sz = a.bytes ? ` (${a.bytes} bytes)` : "";
    const sum = a.summary ? ` — ${a.summary}` : "";
    lines.push(`  ${a.format}: ${relative(cwd, a.path)}${sz}${sum}`);
  }
  lines.push(`  watch live: ${server.url}/?video=${encodeURIComponent(video.name)}`);
  return { content: [{ type: "text", text: lines.join("\n") }] };
}
