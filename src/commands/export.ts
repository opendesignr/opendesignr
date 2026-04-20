import { relative } from "node:path";
import { runExport, type ExportFormat } from "../export/pipeline.js";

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
  open?: boolean;
}

const ALL_FORMATS: ExportFormat[] = [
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

function parseFormats(raw: string[]): ExportFormat[] {
  if (raw.length === 0) return ["zip"];
  const flat = raw.flatMap((s) => s.split(",")).map((s) => s.trim()).filter(Boolean);
  if (flat.includes("all")) return [...ALL_FORMATS];
  const out: ExportFormat[] = [];
  for (const f of flat) {
    if (!ALL_FORMATS.includes(f as ExportFormat)) {
      throw new Error(
        `unknown format "${f}". Valid: ${ALL_FORMATS.join(", ")}, or "all".`,
      );
    }
    if (!out.includes(f as ExportFormat)) out.push(f as ExportFormat);
  }
  return out;
}

export async function runExportCommand(
  opts: ExportCommandOptions,
): Promise<void> {
  const formats = parseFormats(opts.formats);

  const reactStyle = opts.reactStyle as
    | "css-modules"
    | "tailwind"
    | "styled"
    | "inline"
    | undefined;
  if (reactStyle && !["css-modules", "tailwind", "styled", "inline"].includes(reactStyle)) {
    throw new Error(
      `invalid --react-style "${reactStyle}". Valid: css-modules, tailwind, styled, inline.`,
    );
  }
  const figmaMode = opts.figmaMode as "plugin-json" | "svg-fallback" | undefined;
  if (figmaMode && !["plugin-json", "svg-fallback"].includes(figmaMode)) {
    throw new Error(
      `invalid --figma-mode "${figmaMode}". Valid: plugin-json, svg-fallback.`,
    );
  }
  const responsive = opts.responsive as "off" | "scale" | "breakpoints" | undefined;
  if (responsive && !["off", "scale", "breakpoints"].includes(responsive)) {
    throw new Error(
      `invalid --responsive "${responsive}". Valid: off, scale, breakpoints.`,
    );
  }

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
