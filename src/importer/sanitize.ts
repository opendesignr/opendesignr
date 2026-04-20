import type { ScrapedNode, ScrapedTree } from "./types.js";

const IMPLICIT_DIV_TAGS = new Set(["body", "html", "head"]);

const HTML_ALLOW_TAGS = new Set([
  "div", "span", "p", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "dl", "dt", "dd",
  "a", "img", "picture", "source",
  "button", "input", "textarea", "select", "option", "label", "form", "fieldset", "legend",
  "section", "article", "header", "footer", "nav", "main", "aside",
  "figure", "figcaption",
  "blockquote", "pre", "code", "kbd", "samp", "var",
  "em", "strong", "b", "i", "u", "s", "sub", "sup", "small", "mark",
  "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup", "col",
  "hr", "br",
  "video", "audio", "track",
  "details", "summary",
  "time", "address", "cite", "q", "abbr",
]);

const SVG_ALLOW_TAGS = new Set([
  "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan", "textPath",
  "defs", "clipPath", "mask", "pattern",
  "linearGradient", "radialGradient", "stop",
  "filter",
  "feGaussianBlur", "feOffset", "feFlood", "feComposite", "feMerge", "feMergeNode",
  "feColorMatrix", "feBlend", "feMorphology", "feDropShadow",
  "use", "symbol", "image",
  "title", "desc",
]);

const SAFE_URL_SCHEME = /^(https?:|\.\.?\/|\/)/i;

function isSafeUrl(v: string): boolean {
  const t = v.trim();
  if (t.length === 0) return false;
  if (/^data:image\//i.test(t) && t.length < 10_000) return true;
  return SAFE_URL_SCHEME.test(t);
}

function isSafeAttrName(name: string): boolean {
  if (/^on/i.test(name)) return false;
  if (/[^a-zA-Z0-9_:-]/.test(name)) return false;
  return true;
}

function sanitizeAttrs(
  tag: string,
  attrs: Record<string, string> | undefined,
  warnings: string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!attrs) return out;
  for (const [k, vRaw] of Object.entries(attrs)) {
    if (!isSafeAttrName(k)) {
      warnings.push(`dropped unsafe attr "${k}" on <${tag}>`);
      continue;
    }
    const v = vRaw ?? "";
    const lower = k.toLowerCase();
    if (lower === "href" || lower === "src" || lower === "xlink:href" || lower === "poster") {
      if (!isSafeUrl(v)) {
        warnings.push(`dropped unsafe url in ${lower} on <${tag}>`);
        continue;
      }
    }
    if (lower === "style") continue;
    out[k] = v;
  }
  return out;
}

export function sanitizeTree(tree: ScrapedTree): void {
  const warnings = tree.warnings;

  const walk = (node: ScrapedNode): ScrapedNode | null => {
    if (node.type === "text" || node.type === "iframe-placeholder" || node.type === "skipped") {
      return node;
    }
    const tag = node.tag ?? "";
    if (node.type === "svg-element") {
      if (!SVG_ALLOW_TAGS.has(tag)) {
        warnings.push(`dropped disallowed SVG tag <${tag}>`);
        return null;
      }
    } else if (node.type === "element") {
      if (IMPLICIT_DIV_TAGS.has(tag)) {
        node = { ...node, tag: "div" };
      } else if (!HTML_ALLOW_TAGS.has(tag)) {
        node = { ...node, tag: "div" };
        warnings.push(`unknown tag <${tag}> → rendered as <div>`);
      }
    }

    node.attrs = sanitizeAttrs(node.tag ?? "", node.attrs, warnings);

    if (node.children && node.children.length > 0) {
      const kept: ScrapedNode[] = [];
      for (const c of node.children) {
        const k = walk(c);
        if (k) kept.push(k);
      }
      node.children = kept;
    }
    return node;
  };

  const root = walk(tree.root);
  if (root) tree.root = root;
}
