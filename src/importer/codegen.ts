import type { ScrapedNode, ScrapedTree, PseudoRule } from "./types.js";
import { toPascalCase } from "../commands/board-ops.js";

const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
  "meta", "param", "source", "track", "wbr",
]);

const ATTR_RENAMES: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  tabindex: "tabIndex",
  readonly: "readOnly",
  maxlength: "maxLength",
  minlength: "minLength",
  colspan: "colSpan",
  rowspan: "rowSpan",
  contenteditable: "contentEditable",
  autocomplete: "autoComplete",
  autofocus: "autoFocus",
  spellcheck: "spellCheck",
  crossorigin: "crossOrigin",
  srcset: "srcSet",
  "xlink:href": "xlinkHref",
  "xmlns:xlink": "xmlnsXlink",
  viewbox: "viewBox",
  preserveaspectratio: "preserveAspectRatio",
  clippath: "clipPath",
  "clip-path": "clipPath",
  "stroke-width": "strokeWidth",
  "stroke-linecap": "strokeLinecap",
  "stroke-linejoin": "strokeLinejoin",
  "stroke-dasharray": "strokeDasharray",
  "stroke-dashoffset": "strokeDashoffset",
  "stroke-opacity": "strokeOpacity",
  "stroke-miterlimit": "strokeMiterlimit",
  "fill-rule": "fillRule",
  "fill-opacity": "fillOpacity",
  "font-family": "fontFamily",
  "font-size": "fontSize",
  "font-weight": "fontWeight",
  "text-anchor": "textAnchor",
  "dominant-baseline": "dominantBaseline",
  "stop-color": "stopColor",
  "stop-opacity": "stopOpacity",
  "flood-color": "floodColor",
  "flood-opacity": "floodOpacity",
  "gradient-units": "gradientUnits",
  "gradient-transform": "gradientTransform",
  "spread-method": "spreadMethod",
};

function attrName(k: string): string {
  if (k.startsWith("data-") || k.startsWith("aria-")) return k;
  const lower = k.toLowerCase();
  if (/^on/.test(lower)) {
    throw new Error(`event handler attr "${k}" leaked past sanitize`);
  }
  return ATTR_RENAMES[lower] ?? lower;
}

function renderAttr(k: string, v: string): string {
  return `${attrName(k)}={${JSON.stringify(v)}}`;
}

function cssPropToCamel(p: string): string {
  if (p.startsWith("--")) return p;
  if (p.startsWith("-")) {
    const core = p.slice(1).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    return core.charAt(0).toUpperCase() + core.slice(1);
  }
  return p.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

function renderStyle(style: Record<string, string>): string {
  const entries = Object.entries(style)
    .filter(([, v]) => v !== "" && v !== undefined && v !== null)
    .map(([k, v]) => {
      const key = cssPropToCamel(k);
      const keyOut = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
      return `${keyOut}: ${JSON.stringify(v)}`;
    });
  if (entries.length === 0) return "{{}}";
  return `{{${entries.join(", ")}}}`;
}

function renderText(s: string): string {
  return `{${JSON.stringify(s)}}`;
}

function renderNode(node: ScrapedNode, depth: number): string | null {
  const pad = "  ".repeat(depth);

  if (node.type === "text") {
    return `${pad}${renderText(node.text ?? "")}`;
  }
  if (node.type === "iframe-placeholder") {
    const src = node.attrs?.["data-import-src"] ?? "";
    const safeAttr = `data-import-src=${JSON.stringify(src)}`;
    return `${pad}<div ${safeAttr} style={{width: "100%", height: 200, background: "#f0f0f0", display: "flex", alignItems: "center", justifyContent: "center", color: "#999", fontFamily: "monospace", fontSize: 12}}>{"iframe skipped (cross-origin)"}</div>`;
  }
  if (node.type === "skipped") return null;

  const tag = node.tag ?? "div";
  const attrParts: string[] = [];

  let classMerged = false;
  if (node.attrs) {
    for (const [k, v] of Object.entries(node.attrs)) {
      if (k === "style") continue;
      if (k === "class" || k === "className") {
        const merged = node.pseudoClass ? `${v} ${node.pseudoClass}` : v;
        attrParts.push(`className=${JSON.stringify(merged)}`);
        classMerged = true;
        continue;
      }
      try {
        attrParts.push(renderAttr(k, v));
      } catch {
        continue;
      }
    }
  }
  if (node.pseudoClass && !classMerged) {
    attrParts.push(`className=${JSON.stringify(node.pseudoClass)}`);
  }
  if (node.style && Object.keys(node.style).length > 0) {
    attrParts.push(`style=${renderStyle(node.style)}`);
  }

  const openAttr = attrParts.length > 0 ? ` ${attrParts.join(" ")}` : "";

  if (VOID_TAGS.has(tag)) {
    return `${pad}<${tag}${openAttr} />`;
  }

  const children = node.children ?? [];
  if (children.length === 0) {
    return `${pad}<${tag}${openAttr}></${tag}>`;
  }
  const body: string[] = [];
  for (const c of children) {
    const rendered = renderNode(c, depth + 1);
    if (rendered !== null) body.push(rendered);
  }
  if (body.length === 0) {
    return `${pad}<${tag}${openAttr}></${tag}>`;
  }
  return `${pad}<${tag}${openAttr}>\n${body.join("\n")}\n${pad}</${tag}>`;
}

export interface CodegenInput {
  slug: string;
  sourceUrl: string;
  generatedAt: string;
  viewport: { width: number; height: number };
  tree: ScrapedTree;
}

function buildCssBlock(
  fontFaces: string[],
  keyframes: string[],
  pseudoRules: PseudoRule[],
): string {
  const parts: string[] = [];
  for (const f of fontFaces) parts.push(f.trim());
  for (const k of keyframes) parts.push(k.trim());
  for (const p of pseudoRules) parts.push(`${p.selector} { ${p.body} }`);
  return parts.join("\n");
}

export function generateBoardJsx(input: CodegenInput): string {
  const { slug, sourceUrl, generatedAt, viewport, tree } = input;
  const fn = toPascalCase(slug);
  const css = buildCssBlock(tree.fontFaces, tree.keyframes, tree.pseudoRules);
  const body = renderNode(tree.root, 3) ?? "      <div />";

  const rootStyle = renderStyle({
    width: `${viewport.width}px`,
    height: `${viewport.height}px`,
    position: "relative",
    overflow: "hidden",
    margin: "0",
    padding: "0",
  });

  const header = [
    `// AUTO-GENERATED by \`boardwright import\` on ${generatedAt}`,
    `// Source: ${sourceUrl}`,
    `// Regenerate: boardwright import ${JSON.stringify(sourceUrl)} --name ${slug} --force`,
    `// Pixel-perfect flat capture at viewport ${viewport.width}x${viewport.height}.`,
    `// Uses raw HTML tags (React native); does NOT use window.Box/TOKENS.`,
    `// Known loss: :hover/:focus, JS animations, media queries.`,
  ].join("\n");

  const hasCss = css.trim().length > 0;
  const cssLine = hasCss
    ? `      <style>{${JSON.stringify(css)}}</style>\n`
    : "";

  return (
    header +
    "\n\n" +
    `function ${fn}() {\n` +
    `  return (\n` +
    `    <div style=${rootStyle}>\n` +
    cssLine +
    `${body}\n` +
    `    </div>\n` +
    `  );\n` +
    `}\n\n` +
    `ReactDOM.createRoot(document.getElementById("root")).render(<${fn} />);\n`
  );
}
