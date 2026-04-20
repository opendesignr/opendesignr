import type { BoardIRNode, BoardIRComputed } from "./ir.js";

/**
 * Build a "flat" React component from the BoardIR.
 *
 * The inline-mode React emitter preserves the canvas's semantic structure
 * (`<Box>`, `<Text>`, etc.) but keeps inline `style={{…}}` — which users who
 * want Tailwind or CSS modules have to rewrite by hand. This emitter instead
 * walks the rendered DOM tree and emits a flat `<div>` / `<span>` tree
 * styled via the chosen strategy. Structure loss is the tradeoff; users pick
 * whichever matches their downstream codebase.
 */

export interface FlatReactTailwindResult {
  tsx: string;
  tailwindConfig: string;
  postcssConfig: string;
  indexCss: string;
}

export interface FlatReactCssModulesResult {
  tsx: string;
  css: string;
}

export function buildFlatReactTailwind(
  dom: BoardIRNode[],
  componentName: string,
  tokens: unknown,
): FlatReactTailwindResult {
  const body = dom.map((n) => renderNodeTailwind(n, 2)).join("\n");
  const tsx = `export default function ${componentName}() {
  return (
${body || '    <div />'}
  );
}
`;

  const tailwindConfig = buildTailwindConfig(tokens);
  const postcssConfig = `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
`;
  const indexCss = `@tailwind base;
@tailwind components;
@tailwind utilities;
`;
  return { tsx, tailwindConfig, postcssConfig, indexCss };
}

export function buildFlatReactCssModules(
  dom: BoardIRNode[],
  componentName: string,
): FlatReactCssModulesResult {
  const classMap = new Map<string, string>(); // hash → class name
  const cssBlocks = new Map<string, string>(); // hash → block
  let counter = 0;
  const classFor = (c: BoardIRComputed): string => {
    const block = cssFromComputed(c);
    if (!block.trim()) return "";
    const hash = simpleHash(block);
    let cls = classMap.get(hash);
    if (!cls) {
      counter += 1;
      cls = `s${counter}`;
      classMap.set(hash, cls);
      cssBlocks.set(hash, block);
    }
    return cls;
  };

  const body = dom.map((n) => renderNodeCssModules(n, classFor, 2)).join("\n");
  const tsx = `import styles from "./${componentName}.module.css";

export default function ${componentName}() {
  return (
${body || '    <div />'}
  );
}
`;
  const cssParts: string[] = [];
  for (const [hash, cls] of classMap.entries()) {
    cssParts.push(`.${cls} {\n${cssBlocks.get(hash) ?? ""}}`);
  }
  const css = cssParts.join("\n\n") + (cssParts.length ? "\n" : "");
  return { tsx, css };
}

// ---- Tailwind className builder ----

function renderNodeTailwind(node: BoardIRNode, depth: number): string {
  const indent = "  ".repeat(depth);
  const cls = tailwindClassesFor(node.computed);
  const tag = normalizeTag(node.tag);
  const classAttr = cls ? ` className="${cls}"` : "";
  if (node.children.length === 0) {
    const text = node.text ?? "";
    if (!text) return `${indent}<${tag}${classAttr} />`;
    return `${indent}<${tag}${classAttr}>${escapeJsxText(text)}</${tag}>`;
  }
  const childLines = node.children.map((c) => renderNodeTailwind(c, depth + 1)).join("\n");
  return `${indent}<${tag}${classAttr}>\n${childLines}\n${indent}</${tag}>`;
}

function renderNodeCssModules(
  node: BoardIRNode,
  classFor: (c: BoardIRComputed) => string,
  depth: number,
): string {
  const indent = "  ".repeat(depth);
  const cls = classFor(node.computed);
  const tag = normalizeTag(node.tag);
  const classAttr = cls ? ` className={styles.${cls}}` : "";
  if (node.children.length === 0) {
    const text = node.text ?? "";
    if (!text) return `${indent}<${tag}${classAttr} />`;
    return `${indent}<${tag}${classAttr}>${escapeJsxText(text)}</${tag}>`;
  }
  const childLines = node.children.map((c) => renderNodeCssModules(c, classFor, depth + 1)).join("\n");
  return `${indent}<${tag}${classAttr}>\n${childLines}\n${indent}</${tag}>`;
}

function normalizeTag(tag: string): string {
  // Normalize to safe React element names. Lowercase HTML tags pass through.
  if (/^[a-z]/.test(tag)) return tag;
  return "div";
}

function tailwindClassesFor(c: BoardIRComputed): string {
  const parts: string[] = [];

  // Layout
  if (c.display === "flex" || c.display === "inline-flex") {
    parts.push(c.display === "inline-flex" ? "inline-flex" : "flex");
    if (c.flexDirection === "column" || c.flexDirection === "column-reverse") parts.push("flex-col");
    if (c.flexDirection === "row-reverse") parts.push("flex-row-reverse");
    if (c.flexWrap === "wrap") parts.push("flex-wrap");
    const justify = mapJustify(c.justifyContent);
    if (justify) parts.push(justify);
    const align = mapAlign(c.alignItems);
    if (align) parts.push(align);
  } else if (c.display === "grid") {
    parts.push("grid");
  } else if (c.display === "none") {
    parts.push("hidden");
  }
  if (c.gap && c.gap !== "normal") parts.push(`gap-[${cleanPx(c.gap)}]`);

  // Box model
  if (c.position && c.position !== "static") parts.push(c.position);
  if (c.top && c.top !== "auto") parts.push(`top-[${cleanPx(c.top)}]`);
  if (c.left && c.left !== "auto") parts.push(`left-[${cleanPx(c.left)}]`);
  if (c.right && c.right !== "auto") parts.push(`right-[${cleanPx(c.right)}]`);
  if (c.bottom && c.bottom !== "auto") parts.push(`bottom-[${cleanPx(c.bottom)}]`);
  if (c.width && c.width !== "auto") parts.push(`w-[${cleanPx(c.width)}]`);
  if (c.height && c.height !== "auto") parts.push(`h-[${cleanPx(c.height)}]`);

  // Padding / margin (split axes; keep it readable)
  const pad = splitShorthand(c.padding);
  if (pad) {
    if (pad.top === pad.bottom && pad.left === pad.right) {
      if (pad.top === pad.left && pad.top) parts.push(`p-[${cleanPx(pad.top)}]`);
      else {
        if (pad.left) parts.push(`px-[${cleanPx(pad.left)}]`);
        if (pad.top) parts.push(`py-[${cleanPx(pad.top)}]`);
      }
    } else {
      if (pad.top) parts.push(`pt-[${cleanPx(pad.top)}]`);
      if (pad.right) parts.push(`pr-[${cleanPx(pad.right)}]`);
      if (pad.bottom) parts.push(`pb-[${cleanPx(pad.bottom)}]`);
      if (pad.left) parts.push(`pl-[${cleanPx(pad.left)}]`);
    }
  }
  const mar = splitShorthand(c.margin);
  if (mar) {
    if (mar.top === mar.bottom && mar.left === mar.right && mar.top === mar.left) {
      if (mar.top) parts.push(`m-[${cleanPx(mar.top)}]`);
    } else {
      if (mar.top) parts.push(`mt-[${cleanPx(mar.top)}]`);
      if (mar.right) parts.push(`mr-[${cleanPx(mar.right)}]`);
      if (mar.bottom) parts.push(`mb-[${cleanPx(mar.bottom)}]`);
      if (mar.left) parts.push(`ml-[${cleanPx(mar.left)}]`);
    }
  }

  // Backgrounds + borders
  const bg = c.backgroundColor || c.background;
  if (bg && bg !== "rgba(0, 0, 0, 0)") parts.push(`bg-[${compactColor(bg)}]`);
  if (c.borderRadius && c.borderRadius !== "0px") parts.push(`rounded-[${cleanPx(c.borderRadius)}]`);
  if (c.boxShadow && c.boxShadow !== "none") {
    parts.push(`shadow-[${c.boxShadow.replace(/\s+/g, "_").replace(/,/g, ",")}]`);
  }
  if (c.opacity && parseFloat(c.opacity) < 1) {
    parts.push(`opacity-[${c.opacity}]`);
  }
  if (c.overflow && c.overflow !== "visible") parts.push(`overflow-${mapOverflow(c.overflow)}`);

  // Typography
  if (c.fontSize) parts.push(`text-[${cleanPx(c.fontSize)}]`);
  if (c.fontWeight) parts.push(mapFontWeight(c.fontWeight));
  if (c.color) parts.push(`text-[${compactColor(c.color)}]`);
  if (c.lineHeight && c.lineHeight !== "normal") parts.push(`leading-[${cleanLineHeight(c.lineHeight)}]`);
  if (c.letterSpacing && c.letterSpacing !== "normal") parts.push(`tracking-[${cleanPx(c.letterSpacing)}]`);
  if (c.textAlign && c.textAlign !== "start") parts.push(`text-${mapTextAlign(c.textAlign)}`);
  if (c.textTransform && c.textTransform !== "none") parts.push(mapTextTransform(c.textTransform));

  return parts.filter(Boolean).join(" ");
}

function mapJustify(v: string): string {
  switch (v) {
    case "flex-start": return "justify-start";
    case "flex-end": return "justify-end";
    case "center": return "justify-center";
    case "space-between": return "justify-between";
    case "space-around": return "justify-around";
    case "space-evenly": return "justify-evenly";
    default: return "";
  }
}
function mapAlign(v: string): string {
  switch (v) {
    case "flex-start": return "items-start";
    case "flex-end": return "items-end";
    case "center": return "items-center";
    case "stretch": return "items-stretch";
    case "baseline": return "items-baseline";
    default: return "";
  }
}
function mapOverflow(v: string): string {
  if (v === "hidden") return "hidden";
  if (v === "scroll") return "scroll";
  if (v === "auto") return "auto";
  return "visible";
}
function mapFontWeight(w: string): string {
  const n = parseInt(w, 10) || 400;
  if (n <= 100) return "font-thin";
  if (n <= 200) return "font-extralight";
  if (n <= 300) return "font-light";
  if (n <= 400) return "font-normal";
  if (n <= 500) return "font-medium";
  if (n <= 600) return "font-semibold";
  if (n <= 700) return "font-bold";
  if (n <= 800) return "font-extrabold";
  return "font-black";
}
function mapTextAlign(v: string): string {
  if (v === "center") return "center";
  if (v === "right" || v === "end") return "right";
  if (v === "justify") return "justify";
  return "left";
}
function mapTextTransform(v: string): string {
  if (v === "uppercase") return "uppercase";
  if (v === "lowercase") return "lowercase";
  if (v === "capitalize") return "capitalize";
  return "";
}

function cleanPx(v: string): string {
  // Collapse "16px 20px" → "16px_20px" isn't valid Tailwind arbitrary value
  // for single-axis utilities; just return the first token.
  const m = /-?\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw)/.exec(v);
  return m ? m[0] : v.replace(/\s+/g, "_");
}
function cleanLineHeight(v: string): string {
  if (/^\d+(\.\d+)?$/.test(v)) return v;
  return cleanPx(v);
}
function compactColor(css: string): string {
  const hex = /^#([0-9a-fA-F]{3,8})$/.exec(css.trim());
  if (hex) return css.trim();
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(
    css.trim(),
  );
  if (!rgb) return css.trim().replace(/\s+/g, "_");
  const r = Math.round(parseFloat(rgb[1]));
  const g = Math.round(parseFloat(rgb[2]));
  const b = Math.round(parseFloat(rgb[3]));
  const a = rgb[4] !== undefined ? parseFloat(rgb[4]) : 1;
  const h = (n: number): string => n.toString(16).padStart(2, "0");
  if (a === 1) return `#${h(r)}${h(g)}${h(b)}`;
  return `rgb(${r}_${g}_${b}/${a})`;
}
function splitShorthand(v: string): { top: string; right: string; bottom: string; left: string } | null {
  if (!v || v === "0px") return null;
  const parts = v.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const [a, b, c, d] = parts;
  if (parts.length === 1) return { top: a, right: a, bottom: a, left: a };
  if (parts.length === 2) return { top: a, right: b, bottom: a, left: b };
  if (parts.length === 3) return { top: a, right: b, bottom: c, left: b };
  return { top: a, right: b, bottom: c, left: d };
}

// ---- Tailwind config generator ----

function buildTailwindConfig(tokens: unknown): string {
  const t = tokens as Record<string, unknown> | null;
  const theme = t && typeof t === "object" ? buildThemeExtend(t) : "{}";
  return `/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}"],
  theme: {
    extend: ${theme},
  },
  plugins: [],
};
`;
}

function buildThemeExtend(tokens: Record<string, unknown>): string {
  const obj: Record<string, unknown> = {};
  const color = tokens["color"];
  if (isObj(color)) obj.colors = flattenLeaves(color);
  const space = tokens["space"];
  if (isObj(space) || Array.isArray(space)) obj.spacing = flattenLeaves(space as Record<string, unknown>);
  const radius = tokens["radius"];
  if (isObj(radius)) obj.borderRadius = flattenLeaves(radius);
  const shadow = tokens["shadow"];
  if (isObj(shadow)) obj.boxShadow = flattenLeaves(shadow);
  const font = tokens["font"];
  if (isObj(font)) {
    const family = font["family"];
    if (typeof family === "string") {
      obj.fontFamily = { sans: family.split(",").map((s: string) => s.trim()) };
    }
  }
  return JSON.stringify(obj, null, 2).split("\n").map((l, i) => (i === 0 ? l : "    " + l)).join("\n");
}
function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
function flattenLeaves(obj: Record<string, unknown> | unknown[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      const v = obj[i];
      if (typeof v === "string" || typeof v === "number") out[String(i)] = v;
    }
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string" || typeof v === "number") out[k] = v;
    else if (isObj(v)) {
      const sub = flattenLeaves(v);
      for (const [k2, v2] of Object.entries(sub)) out[`${k}-${k2}`] = v2;
    }
  }
  return out;
}

// ---- CSS (for css-modules mode) ----

function cssFromComputed(c: BoardIRComputed): string {
  const out: string[] = [];
  const push = (prop: string, val: string): void => {
    if (!val) return;
    if (SKIP_DEFAULTS[prop] === val) return;
    out.push(`  ${prop}: ${val};`);
  };
  push("display", c.display);
  push("flex-direction", c.flexDirection);
  push("justify-content", c.justifyContent);
  push("align-items", c.alignItems);
  push("gap", c.gap);
  push("padding", c.padding);
  push("margin", c.margin);
  push("width", c.width);
  push("height", c.height);
  push("position", c.position);
  push("top", c.top);
  push("left", c.left);
  push("color", c.color);
  push("background-color", c.backgroundColor);
  push("border-radius", c.borderRadius);
  push("box-shadow", c.boxShadow);
  push("font-family", c.fontFamily);
  push("font-size", c.fontSize);
  push("font-weight", c.fontWeight);
  push("line-height", c.lineHeight);
  push("letter-spacing", c.letterSpacing);
  push("text-align", c.textAlign);
  push("opacity", c.opacity);
  push("overflow", c.overflow);
  return out.join("\n") + (out.length ? "\n" : "");
}

const SKIP_DEFAULTS: Record<string, string> = {
  "display": "block",
  "flex-direction": "row",
  "justify-content": "normal",
  "align-items": "normal",
  "gap": "normal",
  "margin": "0px",
  "padding": "0px",
  "position": "static",
  "top": "auto",
  "left": "auto",
  "background-color": "rgba(0, 0, 0, 0)",
  "border-radius": "0px",
  "box-shadow": "none",
  "opacity": "1",
  "overflow": "visible",
};

function simpleHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(16);
}

function escapeJsxText(s: string): string {
  return s.replace(/\{/g, "&#123;").replace(/\}/g, "&#125;");
}
