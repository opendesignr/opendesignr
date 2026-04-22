import { resolve, relative } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { loadConfig, findBoard, type BoardConfig } from "../config.js";
import { startDevServer } from "../server/dev-server.js";
import { extractIR, type BoardIR } from "./ir.js";
import { emitZip } from "./emit-zip.js";
import { emitAgent } from "./emit-agent.js";
import { emitHtml } from "./emit-html.js";
import { emitReact } from "./emit-react.js";
import { emitFigma } from "./emit-figma.js";
import { emitVite } from "./emit-vite.js";
import { emitNext } from "./emit-next.js";
import { emitRaster } from "./emit-raster.js";
import { emitMotion } from "./emit-motion.js";
import type { ResponsiveMode } from "./responsive.js";
import type { MotionAt } from "../render/motion.js";

export type ExportFormat =
  | "zip"
  | "agent"
  | "html"
  | "react"
  | "figma"
  | "vite"
  | "next"
  | "png"
  | "jpeg"
  | "pdf"
  | "frames"
  | "gif"
  | "mp4";

export interface ExportOptions {
  /** Specific board to export. If omitted and the project has exactly one
   * board, that board is used; otherwise this is a hard error upstream. */
  board?: string;
  /** If true, export every board in config. Mutually exclusive with `board`. */
  allBoards?: boolean;
  formats: ExportFormat[];
  /** Output root (default: ./out/export). */
  out?: string;
  scale: number;
  /** Transient dev-server port; 0 = OS picks. Ignored if `reuseServerUrl`. */
  port: number;
  /** Free-text hint propagated into the agent bundle's EXPORT.md. */
  target?: string;
  /** React emitter style: css-modules (default) | tailwind | styled | inline. */
  reactStyle?: "css-modules" | "tailwind" | "styled" | "inline";
  /** Figma emitter mode: plugin-json (default) | svg-fallback. */
  figmaMode?: "plugin-json" | "svg-fallback";
  /** Responsive wrapper mode (Phase A). "off" (default) preserves the
   * board's fixed pixel size; "scale" wraps output in a .bw-viewport /
   * .bw-stage pair that applies `transform: scale(min(1, vw/boardWidth))`
   * so the whole design shrinks proportionally on narrower viewports. */
  responsive?: ResponsiveMode;
  motionAt?: MotionAt;
  motionDuration?: number;
  motionFps?: number;
  /** Working directory override. Default: process.cwd(). */
  cwd?: string;
  /** If supplied, reuse this dev server URL instead of starting a new one.
   * Used by the MCP tool to share the session-scoped dev server. */
  reuseServerUrl?: string;
  /** Optional progress callback invoked at each stage boundary. Used by the
   * browser SSE endpoint to stream per-emitter progress to the UI. */
  onProgress?: (event: ExportProgressEvent) => void;
}

export type ExportProgressEvent =
  | { kind: "start"; totalBoards: number; formats: ExportFormat[] }
  | { kind: "board:start"; board: string; index: number; total: number }
  | { kind: "ir:done"; board: string }
  | { kind: "emit:start"; board: string; format: ExportFormat }
  | { kind: "emit:done"; board: string; format: ExportFormat; artifacts: ExportArtifact[] }
  | { kind: "board:done"; board: string; outDir: string }
  | { kind: "done"; results: ExportResult[] }
  | { kind: "error"; message: string };

export interface ExportArtifact {
  format: ExportFormat;
  path: string;
  bytes?: number;
  summary?: string;
}

export interface ExportResult {
  board: string;
  outDir: string;
  artifacts: ExportArtifact[];
}

const __dirname = dirname(fileURLToPath(import.meta.url));

function readBoardwrightVersion(): string {
  // After bundling, __dirname resolves to /path/to/boardwright/dist/, so
  // package.json is one level up. During `tsx` / ts-node dev it resolves to
  // src/export/, so package.json is three levels up. Try both.
  for (const rel of ["../package.json", "../../package.json", "../../../package.json"]) {
    try {
      const pkg = JSON.parse(
        readFileSync(resolve(__dirname, rel), "utf-8"),
      ) as { name?: string; version?: string };
      if (pkg.name === "boardwright" && pkg.version) return pkg.version;
    } catch {
      // try next
    }
  }
  return "0.0.0";
}

export async function runExport(opts: ExportOptions): Promise<ExportResult[]> {
  const cwd = opts.cwd ?? process.cwd();
  const cfg = await loadConfig(cwd);

  const targets = resolveBoards(cfg.boards, opts);
  if (targets.length === 0) {
    throw new Error("no boards to export");
  }

  const outRoot = resolve(cwd, opts.out ?? "./out/export");
  await mkdir(outRoot, { recursive: true });

  const version = readBoardwrightVersion();
  let serverUrl: string;
  let closeServer: (() => Promise<void>) | null = null;
  if (opts.reuseServerUrl) {
    serverUrl = opts.reuseServerUrl;
  } else {
    const server = await startDevServer({ cwd, port: opts.port, host: "localhost" });
    serverUrl = server.url;
    closeServer = () => server.close();
    console.log(`\u001b[36m\u25b6\u001b[0m Transient server: ${server.url}`);
  }

  const emit = opts.onProgress ?? (() => { /* noop */ });
  emit({ kind: "start", totalBoards: targets.length, formats: opts.formats });

  const results: ExportResult[] = [];
  try {
    for (let i = 0; i < targets.length; i++) {
      const board = targets[i];
      emit({ kind: "board:start", board: board.name, index: i, total: targets.length });

      const boardDir = resolve(outRoot, board.name);
      await mkdir(boardDir, { recursive: true });

      console.log(`\u001b[36m\u25b6\u001b[0m Extracting IR for ${board.name}...`);
      const ir = await extractIR({
        cwd,
        serverUrl,
        board,
        scale: opts.scale,
        boardwrightVersion: version,
      });
      emit({ kind: "ir:done", board: board.name });

      const artifacts: ExportArtifact[] = [];
      for (const fmt of opts.formats) {
        emit({ kind: "emit:start", board: board.name, format: fmt });
        console.log(`\u001b[36m\u25b6\u001b[0m Emitting ${fmt} for ${board.name}...`);
        const arts = await runEmitter(fmt, {
          cwd,
          ir,
          board,
          outDir: boardDir,
          serverUrl,
          reactStyle: opts.reactStyle ?? "css-modules",
          figmaMode: opts.figmaMode ?? "plugin-json",
          responsive: opts.responsive ?? "off",
          target: opts.target,
          motionAt: opts.motionAt,
          motionDuration: opts.motionDuration,
          motionFps: opts.motionFps,
        });
        artifacts.push(...arts);
        emit({ kind: "emit:done", board: board.name, format: fmt, artifacts: arts });
      }

      // Always drop the IR alongside in case the user wants to re-emit later
      // without another Playwright roundtrip.
      const irPath = resolve(boardDir, "ir.json");
      await writeFile(irPath, JSON.stringify(ir, null, 2), "utf-8");

      results.push({
        board: board.name,
        outDir: boardDir,
        artifacts,
      });
      emit({ kind: "board:done", board: board.name, outDir: boardDir });
      console.log(
        `\u001b[32m\u2713\u001b[0m ${board.name} -> ${relative(cwd, boardDir)}/`,
      );
    }
  } finally {
    if (closeServer) await closeServer();
  }

  emit({ kind: "done", results });
  return results;
}

function resolveBoards(all: BoardConfig[], opts: ExportOptions): BoardConfig[] {
  if (opts.allBoards) return all;
  if (opts.board) {
    const b = findBoard({ boards: all }, opts.board);
    if (!b) {
      const names = all.map((x) => x.name).join(", ") || "(none)";
      throw new Error(`board "${opts.board}" not found. Available: ${names}`);
    }
    return [b];
  }
  if (all.length === 1) return all;
  const names = all.map((x) => x.name).join(", ");
  throw new Error(
    `multiple boards in this project — pass a board name or --all-boards. Available: ${names}`,
  );
}

export interface EmitterContext {
  cwd: string;
  ir: BoardIR;
  board: BoardConfig;
  outDir: string;
  serverUrl: string;
  reactStyle: "css-modules" | "tailwind" | "styled" | "inline";
  figmaMode: "plugin-json" | "svg-fallback";
  responsive: ResponsiveMode;
  target?: string;
  motionAt?: MotionAt;
  motionDuration?: number;
  motionFps?: number;
}

async function runEmitter(
  fmt: ExportFormat,
  ctx: EmitterContext,
): Promise<ExportArtifact[]> {
  switch (fmt) {
    case "zip":
      return emitZip(ctx);
    case "agent":
      return emitAgent(ctx);
    case "html":
      return emitHtml(ctx);
    case "react":
      return emitReact(ctx);
    case "figma":
      return emitFigma(ctx);
    case "vite":
      return emitVite(ctx);
    case "next":
      return emitNext(ctx);
    case "png":
    case "jpeg":
    case "pdf":
      return emitRaster(ctx, fmt);
    case "frames":
    case "gif":
    case "mp4":
      return emitMotion(ctx, fmt);
    default: {
      const exhaustive: never = fmt;
      throw new Error(`unknown format: ${String(exhaustive)}`);
    }
  }
}
