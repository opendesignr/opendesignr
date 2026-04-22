import type { ExportFormat } from "./pipeline.js";
import { parseMotionAt, type MotionAt } from "../render/motion.js";
import { isResponsiveMode, type ResponsiveMode } from "./responsive.js";

export const ALL_EXPORT_FORMATS: ExportFormat[] = [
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
  "frames",
  "gif",
  "mp4",
];

const ALL_DEFAULT_EXPORT_FORMATS: ExportFormat[] = [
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

export type ReactExportStyle = "css-modules" | "tailwind" | "styled" | "inline";
export type FigmaExportMode = "plugin-json" | "svg-fallback";

const REACT_STYLES: ReactExportStyle[] = [
  "css-modules",
  "tailwind",
  "styled",
  "inline",
];

const FIGMA_MODES: FigmaExportMode[] = ["plugin-json", "svg-fallback"];

export function parseExportFormats(raw: string[] | undefined): ExportFormat[] {
  if (!raw || raw.length === 0) return ["zip"];
  const flat = raw
    .flatMap((s) => s.split(","))
    .map((s) => s.trim())
    .filter(Boolean);
  if (flat.includes("all")) return [...ALL_DEFAULT_EXPORT_FORMATS];

  const out: ExportFormat[] = [];
  for (const f of flat) {
    if (!ALL_EXPORT_FORMATS.includes(f as ExportFormat)) {
      throw new Error(
        `unknown format "${f}". Valid: ${ALL_EXPORT_FORMATS.join(", ")}, or "all".`,
      );
    }
    if (!out.includes(f as ExportFormat)) out.push(f as ExportFormat);
  }
  return out;
}

export function filterExportFormats(raw: unknown, fallback: ExportFormat[]): ExportFormat[] {
  if (!Array.isArray(raw)) return fallback;
  const out = raw.filter((f): f is ExportFormat =>
    typeof f === "string" && ALL_EXPORT_FORMATS.includes(f as ExportFormat),
  );
  return out.length > 0 ? out : fallback;
}

export function parseReactStyle(value: unknown): ReactExportStyle | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (REACT_STYLES.includes(value as ReactExportStyle)) {
    return value as ReactExportStyle;
  }
  throw new Error(
    `invalid --react-style "${String(value)}". Valid: ${REACT_STYLES.join(", ")}.`,
  );
}

export function parseFigmaMode(value: unknown): FigmaExportMode | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (FIGMA_MODES.includes(value as FigmaExportMode)) {
    return value as FigmaExportMode;
  }
  throw new Error(
    `invalid --figma-mode "${String(value)}". Valid: ${FIGMA_MODES.join(", ")}.`,
  );
}

export function parseResponsiveMode(value: unknown): ResponsiveMode | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (isResponsiveMode(value)) return value;
  throw new Error(
    `invalid --responsive "${String(value)}". Valid: off, scale, breakpoints.`,
  );
}

export function parseExportMotionAt(value: unknown): MotionAt | undefined {
  return parseMotionAt(value);
}

export function parsePositiveIntOption(
  name: string,
  value: unknown,
  opts: { min?: number; max?: number } = {},
): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(value);
  const min = opts.min ?? 1;
  const max = opts.max ?? Number.MAX_SAFE_INTEGER;
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new Error(`invalid --${name} "${String(value)}". Expected an integer from ${min} to ${max}.`);
  }
  return Math.floor(n);
}

export function assertExportFormats(formats: readonly string[]): asserts formats is ExportFormat[] {
  for (const f of formats) {
    if (!ALL_EXPORT_FORMATS.includes(f as ExportFormat)) {
      throw new Error(`unknown format "${f}". Valid: ${ALL_EXPORT_FORMATS.join(", ")}.`);
    }
  }
}
