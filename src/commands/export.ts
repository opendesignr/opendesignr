import { relative } from "node:path";
import { runExport } from "../export/pipeline.js";
import {
  parseExportFormats,
  parseExportMotionAt,
  parseFigmaMode,
  parsePositiveIntOption,
  parseReactStyle,
  parseResponsiveMode,
} from "../export/options.js";

export interface ExportCommandOptions {
  board?: string;
  allBoards?: boolean;
  formats: string[];
  out?: string;
  scale: number;
  port: number;
  target?: string;
  reactStyle?: string;
  figmaMode?: string;
  responsive?: string;
  motionAt?: string;
  motionDuration?: string | number;
  motionFps?: string | number;
  open?: boolean;
}

export async function runExportCommand(
  opts: ExportCommandOptions,
): Promise<void> {
  const formats = parseExportFormats(opts.formats);
  const reactStyle = parseReactStyle(opts.reactStyle);
  const figmaMode = parseFigmaMode(opts.figmaMode);
  const responsive = parseResponsiveMode(opts.responsive);
  const motionAt = parseExportMotionAt(opts.motionAt);
  const motionDuration = parsePositiveIntOption("motion-duration", opts.motionDuration, { min: 1, max: 60_000 });
  const motionFps = parsePositiveIntOption("motion-fps", opts.motionFps, { min: 1, max: 60 });

  const results = await runExport({
    board: opts.board,
    allBoards: opts.allBoards,
    formats,
    out: opts.out,
    scale: opts.scale,
    port: opts.port,
    target: opts.target,
    reactStyle,
    figmaMode,
    responsive,
    motionAt,
    motionDuration,
    motionFps,
  });

  const cwd = process.cwd();
  console.log("");
  console.log(`\u001b[32m\u2713\u001b[0m export complete — ${results.length} board(s):`);
  for (const r of results) {
    console.log(`  \u001b[36m${r.board}\u001b[0m -> ${relative(cwd, r.outDir)}/`);
    for (const a of r.artifacts) {
      const summary = a.summary ? ` — ${a.summary}` : "";
      console.log(`    \u2022 ${a.format}: ${relative(cwd, a.path)}${summary}`);
    }
  }

  if (opts.open && process.platform === "darwin" && results.length > 0) {
    const { spawn } = await import("node:child_process");
    spawn("open", [results[0].outDir], { stdio: "ignore", detached: true }).unref();
  }
}
