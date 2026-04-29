import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdir, writeFile, cp } from "node:fs/promises";
import { existsSync } from "node:fs";
import type { BoardIRNode, BoardIRComputed } from "./ir.js";
import type { EmitterContext, ExportArtifact } from "./pipeline.js";

/**
 * Emit a Figma-import JSON payload.
 *
 * Figma's REST API does not support programmatic file/node creation — the
 * only path is a Figma Plugin that runs inside the Figma client. We emit
 * `opendesignr.figma.json` shaped like a lean subset of the Figma plugin
 * node model. A companion plugin (shipped in template/figma-plugin/) reads
 * this file and calls `figma.createFrame()` / `figma.createText()` etc.
 *
 * SVG fallback (`--figma-mode=svg-fallback`) is a future emitter — for now,
 * we warn and still emit the JSON so the user always gets something usable.
 */

interface FigmaColor { r: number; g: number; b: number; a: number }

interface FigmaNode {
  type: "FRAME" | "TEXT" | "RECTANGLE";
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fills: { type: "SOLID"; color: FigmaColor }[];
  cornerRadius?: number;
  strokes?: { type: "SOLID"; color: FigmaColor }[];
  strokeWeight?: number;
  effects?: { type: "DROP_SHADOW"; color: FigmaColor; offset: { x: number; y: number }; radius: number; spread: number }[];
  opacity?: number;
  /** Auto-layout, for FRAME nodes. */
  layoutMode?: "HORIZONTAL" | "VERTICAL" | "NONE";
  primaryAxisAlignItems?: "MIN" | "MAX" | "CENTER" | "SPACE_BETWEEN";
  counterAxisAlignItems?: "MIN" | "MAX" | "CENTER";
  itemSpacing?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  /** TEXT-only. */
  characters?: string;
  fontSize?: number;
  fontWeight?: number;
  fontName?: { family: string; style: string };
  lineHeight?: { unit: "PIXELS" | "PERCENT" | "AUTO"; value?: number };
  letterSpacing?: { unit: "PIXELS" | "PERCENT"; value: number };
  textAlignHorizontal?: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFIED";
  children?: FigmaNode[];
}

interface FigmaPayload {
  version: 1;
  generator: "opendesignr-export";
  board: {
    name: string;
    width: number;
    height: number;
  };
  root: FigmaNode;
  motion?: {
    durationMs: number;
    items: { id: string; type: string; durationMs: number }[];
    note: string;
  };
}

export async function emitFigma(ctx: EmitterContext): Promise<ExportArtifact[]> {
  const { outDir, board, ir, figmaMode, responsive } = ctx;
  const figmaDir = resolve(outDir, "figma");
  await mkdir(figmaDir, { recursive: true });

  if (responsive === "scale") {
    // Figma's node model has no concept of viewport-relative transform; the
    // imported frames always live at their pixel coordinates. Warn but don't
    // fail — users routinely export every format at once.
    process.stderr.write(
      `\u001b[33m!\u001b[0m --responsive=scale is ignored by the figma emitter (figma uses absolute pixel frames).\n`,
    );
  }

  if (figmaMode === "svg-fallback") {
    const svg = buildSvg(ir.dom, board.width, board.height, board.name);
    const svgPath = resolve(figmaDir, `${board.name}.svg`);
    await writeFile(svgPath, svg, "utf-8");
    const readmeSvg = `# Figma SVG fallback for ${board.name}

Drag \`${board.name}.svg\` into a Figma canvas (Files → Import, or simple
drag-drop onto the window). Figma parses SVG into editable vector layers.

### Fidelity

- Rectangles with fills, corner radius, opacity.
- Text nodes with font-size, font-weight, color.
- No auto-layout, no flexbox — Figma receives flat positioning.
- Gradients and complex box-shadows may collapse to solid fills.

For higher fidelity (auto-layout, editable frames), re-export with
\`--figma-mode=plugin-json\` and use the companion Figma plugin.
`;
    await writeFile(resolve(figmaDir, "README.md"), readmeSvg, "utf-8");
    return [
      {
        format: "figma",
        path: figmaDir,
        summary: `Figma SVG (${ir.dom.length} root node(s)) — drag-drop into Figma`,
      },
    ];
  }

  const root: FigmaNode = {
    type: "FRAME",
    name: board.name,
    x: 0,
    y: 0,
    width: board.width,
    height: board.height,
    fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }],
    layoutMode: "NONE",
    children: ir.dom.map((n) => toFigmaNode(n, { name: "root" })),
  };

  const payload: FigmaPayload = {
    version: 1,
    generator: "opendesignr-export",
    board: { name: board.name, width: board.width, height: board.height },
    root,
    ...(ir.motion
      ? {
          motion: {
            ...ir.motion,
            note: "Motion metadata is preserved for reference; the companion plugin imports a static editable frame.",
          },
        }
      : {}),
  };

  const jsonPath = resolve(figmaDir, "opendesignr.figma.json");
  await writeFile(jsonPath, JSON.stringify(payload, null, 2), "utf-8");

  // Ship the companion plugin alongside the JSON so users have everything in
  // one place. The plugin source lives in template/figma-plugin/ and is
  // copied in verbatim (user installs via "Import from manifest" in Figma).
  const pluginSrc = locatePluginTemplate();
  const pluginDst = resolve(figmaDir, "plugin");
  if (pluginSrc && existsSync(pluginSrc)) {
    await cp(pluginSrc, pluginDst, { recursive: true });
  }

  const readme = `# Figma import bundle for ${board.name}

1. Open Figma (desktop app — plugin dev install only works there).
2. Menu → Plugins → Development → **Import plugin from manifest…** and
   pick \`plugin/manifest.json\` from this folder.
3. Run **Plugins → Development → OpenDesignr Import**.
4. When prompted, paste the contents of \`opendesignr.figma.json\` or select
   the file. The plugin walks the JSON and creates editable frames/text.

## Fidelity caveats

OpenDesignr uses absolute positioning by default; Figma auto-layout is
strictly row/column. Frames are created with fixed positions (layoutMode:
NONE); if your design uses flex semantics, convert the top-level containers
to auto-layout manually after import.

Gradients, complex shadows, and background-image stacks degrade to solid
fills when not representable in Figma's plugin node model.

Motion metadata is included when the board uses \`Motion\` or \`Lottie\`,
but this MVP imports a static final-state frame. To recreate Figma-style
motion, duplicate the imported frame into start/end states and use Prototype
Smart Animate between matching layer names.
`;
  await writeFile(resolve(figmaDir, "README.md"), readme, "utf-8");

  return [
    {
      format: "figma",
      path: figmaDir,
      summary: `Figma JSON payload + companion plugin template`,
    },
  ];
}

function toFigmaNode(
  node: BoardIRNode,
  opts: { name: string },
): FigmaNode {
  const c = node.computed;
  const rect = c.rect;
  const isText = node.text !== undefined && node.children.length === 0;

  if (isText) {
    return {
      type: "TEXT",
      name: truncate(node.text ?? opts.name, 48),
      x: rect.x,
      y: rect.y,
      width: Math.max(1, rect.w),
      height: Math.max(1, rect.h),
      fills: [{ type: "SOLID", color: cssToFigmaColor(c.color) }],
      characters: node.text ?? "",
      fontSize: parsePx(c.fontSize) ?? 16,
      fontWeight: parseInt(c.fontWeight, 10) || 400,
      fontName: {
        family: firstFontFamily(c.fontFamily),
        style: fontStyleFor(c.fontWeight),
      },
      lineHeight: parseLineHeight(c.lineHeight, parsePx(c.fontSize) ?? 16),
      letterSpacing: parseLetterSpacing(c.letterSpacing),
      textAlignHorizontal: alignFor(c.textAlign),
    };
  }

  // FRAME
  const layoutMode = layoutModeFor(c);
  const fills = fillsFor(c);
  const effects = shadowsFor(c);
  const corner = parsePx(c.borderRadius) ?? undefined;
  const padding = parsePadding(c.padding);

  const frame: FigmaNode = {
    type: "FRAME",
    name: node.attrs["data-name"] || opts.name,
    x: rect.x,
    y: rect.y,
    width: Math.max(1, rect.w),
    height: Math.max(1, rect.h),
    fills,
    cornerRadius: corner,
    effects,
    opacity: parseFloat(c.opacity) < 1 ? parseFloat(c.opacity) : undefined,
    layoutMode,
    itemSpacing: layoutMode !== "NONE" ? parsePx(c.gap) ?? 0 : undefined,
    paddingTop: padding.top,
    paddingRight: padding.right,
    paddingBottom: padding.bottom,
    paddingLeft: padding.left,
    children: node.children.map((child, i) =>
      toFigmaNode(child, { name: `${opts.name}-${i}` }),
    ),
  };

  return frame;
}

// ---- CSS → Figma helpers ----

function cssToFigmaColor(css: string): FigmaColor {
  if (!css) return { r: 0, g: 0, b: 0, a: 1 };
  const hex = /^#([0-9a-fA-F]{3,8})$/.exec(css.trim());
  if (hex) {
    const v = hex[1];
    const expand = v.length === 3
      ? v.split("").map((c) => c + c).join("")
      : v;
    const r = parseInt(expand.slice(0, 2), 16) / 255;
    const g = parseInt(expand.slice(2, 4), 16) / 255;
    const b = parseInt(expand.slice(4, 6), 16) / 255;
    const a = expand.length === 8 ? parseInt(expand.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(
    css.trim(),
  );
  if (rgb) {
    return {
      r: parseFloat(rgb[1]) / 255,
      g: parseFloat(rgb[2]) / 255,
      b: parseFloat(rgb[3]) / 255,
      a: rgb[4] !== undefined ? parseFloat(rgb[4]) : 1,
    };
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}

function fillsFor(c: BoardIRComputed): FigmaNode["fills"] {
  const bg = c.backgroundColor || c.background;
  const col = cssToFigmaColor(bg);
  if (col.a === 0) return [];
  return [{ type: "SOLID", color: col }];
}

function shadowsFor(c: BoardIRComputed): FigmaNode["effects"] {
  if (!c.boxShadow || c.boxShadow === "none") return undefined;
  // Parse the simplest case: "rgba(...) Xpx Ypx Bpx [Spx]" or "Xpx Ypx Bpx rgba(...)"
  const shadow = c.boxShadow.trim();
  const colorMatch = /rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/.exec(shadow);
  const rest = colorMatch ? shadow.replace(colorMatch[0], "").trim() : shadow;
  const nums = rest.match(/-?\d+(?:\.\d+)?(?:px)?/g) ?? [];
  const [dx = "0", dy = "0", blur = "0", spread = "0"] = nums;
  return [
    {
      type: "DROP_SHADOW",
      color: colorMatch ? cssToFigmaColor(colorMatch[0]) : { r: 0, g: 0, b: 0, a: 0.25 },
      offset: { x: parsePx(dx) ?? 0, y: parsePx(dy) ?? 0 },
      radius: parsePx(blur) ?? 0,
      spread: parsePx(spread) ?? 0,
    },
  ];
}

function layoutModeFor(c: BoardIRComputed): FigmaNode["layoutMode"] {
  if (c.display === "flex" || c.display === "inline-flex") {
    if (c.flexDirection === "column" || c.flexDirection === "column-reverse") {
      return "VERTICAL";
    }
    return "HORIZONTAL";
  }
  return "NONE";
}

function parsePx(val: string | undefined): number | undefined {
  if (!val) return undefined;
  const m = /(-?\d+(?:\.\d+)?)/.exec(val);
  return m ? parseFloat(m[1]) : undefined;
}

function parsePadding(val: string): {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
} {
  if (!val) return {};
  const parts = val.split(/\s+/).map((p) => parsePx(p) ?? 0);
  if (parts.length === 1) {
    const [a] = parts;
    return { top: a, right: a, bottom: a, left: a };
  }
  if (parts.length === 2) {
    const [v, h] = parts;
    return { top: v, right: h, bottom: v, left: h };
  }
  if (parts.length === 3) {
    const [t, h, b] = parts;
    return { top: t, right: h, bottom: b, left: h };
  }
  const [t, r, b, l] = parts;
  return { top: t, right: r, bottom: b, left: l };
}

function firstFontFamily(css: string): string {
  if (!css) return "Inter";
  const first = css.split(",")[0].trim().replace(/^["']|["']$/g, "");
  return first || "Inter";
}

function fontStyleFor(weight: string): string {
  const n = parseInt(weight, 10) || 400;
  if (n <= 300) return "Light";
  if (n <= 400) return "Regular";
  if (n <= 500) return "Medium";
  if (n <= 600) return "SemiBold";
  if (n <= 700) return "Bold";
  if (n <= 800) return "ExtraBold";
  return "Black";
}

function parseLineHeight(
  css: string,
  fontSizePx: number,
): FigmaNode["lineHeight"] {
  if (!css || css === "normal") return { unit: "AUTO" };
  const n = parsePx(css);
  if (n === undefined) return { unit: "AUTO" };
  // If the value is small (e.g. 1.5), treat as ratio → convert to pixels.
  if (n > 0 && n < 3) {
    return { unit: "PIXELS", value: n * fontSizePx };
  }
  return { unit: "PIXELS", value: n };
}

function parseLetterSpacing(css: string): FigmaNode["letterSpacing"] {
  if (!css || css === "normal") return { unit: "PIXELS", value: 0 };
  return { unit: "PIXELS", value: parsePx(css) ?? 0 };
}

function alignFor(css: string): FigmaNode["textAlignHorizontal"] {
  if (css === "center") return "CENTER";
  if (css === "right" || css === "end") return "RIGHT";
  if (css === "justify") return "JUSTIFIED";
  return "LEFT";
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}

/**
 * Build a flat SVG from BoardIR.dom — a pragmatic fallback for when the user
 * doesn't want to install the companion plugin. Walks the tree, emitting a
 * `<rect>` for each box-shaped node and a `<text>` for each leaf-text node.
 * Positions come from `rect`, fills/borders from computed styles.
 */
function buildSvg(
  roots: BoardIRNode[],
  width: number,
  height: number,
  name: string,
): string {
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-label="${escapeXml(name)}">`,
  );
  const walk = (n: BoardIRNode): void => {
    emitSvgNode(n, parts);
    for (const c of n.children) walk(c);
  };
  for (const r of roots) walk(r);
  parts.push(`</svg>\n`);
  return parts.join("\n");
}

function emitSvgNode(node: BoardIRNode, out: string[]): void {
  const c = node.computed;
  const r = c.rect;
  const isText = node.text !== undefined && node.children.length === 0;

  if (isText) {
    const fillCss = c.color || "#000";
    const fill = rgbCssToHex(fillCss);
    const fontSize = parsePx(c.fontSize) ?? 16;
    const fontWeight = parseInt(c.fontWeight, 10) || 400;
    const fontFamily = firstFontFamily(c.fontFamily);
    // Baseline: approx 0.8 * fontSize below top.
    const baselineY = r.y + fontSize * 0.85;
    out.push(
      `<text x="${r.x}" y="${baselineY.toFixed(2)}" ` +
        `font-family="${escapeXml(fontFamily)}" ` +
        `font-size="${fontSize}" font-weight="${fontWeight}" ` +
        `fill="${fill}">${escapeXml(node.text ?? "")}</text>`,
    );
    return;
  }

  const fillCss = c.backgroundColor || c.background;
  const fill = fillCss && fillCss !== "rgba(0, 0, 0, 0)" ? rgbCssToHex(fillCss) : "none";
  const radius = parsePx(c.borderRadius) ?? 0;
  const opacity = parseFloat(c.opacity);
  const opacityAttr = !Number.isNaN(opacity) && opacity < 1 ? ` opacity="${opacity}"` : "";

  // Skip completely invisible, zero-area rects.
  if (fill === "none" && radius === 0 && r.w * r.h === 0) return;

  out.push(
    `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" ` +
      `rx="${radius}" ry="${radius}" fill="${fill}"${opacityAttr} />`,
  );
}

function rgbCssToHex(css: string): string {
  const hex = /^#([0-9a-fA-F]{3,8})$/.exec(css.trim());
  if (hex) return css.trim();
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(
    css.trim(),
  );
  if (!rgb) return "#000";
  const r = Math.round(parseFloat(rgb[1]));
  const g = Math.round(parseFloat(rgb[2]));
  const b = Math.round(parseFloat(rgb[3]));
  const h = (n: number): string => n.toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function locatePluginTemplate(): string | null {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  // After bundling, __dirname is /path/to/boardwright/dist/. During source
  // development it's /path/to/boardwright/src/export/. Try both.
  const candidates = [
    resolve(__dirname, "../template/figma-plugin"),
    resolve(__dirname, "../../template/figma-plugin"),
    resolve(__dirname, "../../../template/figma-plugin"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}
