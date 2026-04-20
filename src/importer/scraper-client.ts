/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import type { ScrapedNode, ScrapedTree } from "./types.js";

export interface ScrapeClientConfig {
  maxNodes: number;
  baseUrl: string;
}

export async function scrapeInPage(cfg: ScrapeClientConfig): Promise<ScrapedTree> {
  const KEEP_INHERITED = new Set([
    "color", "font-family", "font-size", "font-weight", "font-style",
    "font-variant", "font-variant-caps", "font-variant-ligatures",
    "line-height", "letter-spacing", "word-spacing",
    "text-align", "text-align-last", "text-transform", "text-indent",
    "text-decoration-color", "text-shadow",
    "white-space", "word-break", "overflow-wrap", "word-wrap",
    "direction", "visibility", "cursor",
    "list-style", "list-style-type", "list-style-position", "list-style-image",
    "tab-size", "text-size-adjust", "-webkit-text-size-adjust",
    "-webkit-font-smoothing", "-moz-osx-font-smoothing",
    "-webkit-locale", "-webkit-tap-highlight-color",
    "-webkit-text-fill-color", "-webkit-text-stroke-color", "-webkit-text-stroke-width",
    "caret-color",
    "writing-mode", "orphans", "widows", "hyphens",
    "border-collapse", "border-spacing", "empty-cells", "caption-side",
    "pointer-events",
    "quotes",
  ]);
  const ALWAYS_KEEP = new Set([
    "display", "position", "box-sizing",
  ]);
  const DROP_PROPS = new Set([
    "animation-name", "animation-duration", "animation-timing-function",
    "animation-delay", "animation-iteration-count", "animation-direction",
    "animation-fill-mode", "animation-play-state", "animation",
    "transition", "transition-property", "transition-duration",
    "transition-timing-function", "transition-delay",
    "will-change",
    "perspective-origin", "transform-origin",
    "block-size", "inline-size",
    "overflow-block", "overflow-inline",
    "inset-block-start", "inset-block-end",
    "inset-inline-start", "inset-inline-end",
    "margin-block-start", "margin-block-end",
    "margin-inline-start", "margin-inline-end",
    "padding-block-start", "padding-block-end",
    "padding-inline-start", "padding-inline-end",
  ]);
  const DROP_IF_AUTO = new Set([
    "min-block-size", "min-inline-size",
    "min-height", "min-width",
    "aspect-ratio",
  ]);
  const DROP_IF_NONE = new Set([
    "filter", "backdrop-filter", "transform", "clip-path", "mask-image",
  ]);
  const INTRINSIC_SIZED_TAGS = new Set([
    "img", "svg", "iframe", "video", "canvas", "object", "embed", "picture",
  ]);
  const CURRENTCOLOR_PROPS = new Set([
    "caret-color",
    "border-block-end-color", "border-block-start-color",
    "border-bottom-color", "border-top-color",
    "border-inline-end-color", "border-inline-start-color",
    "border-left-color", "border-right-color",
    "column-rule-color",
    "outline-color",
    "text-decoration-color", "text-emphasis-color",
    "-webkit-text-decorations-in-effect",
    "-webkit-text-fill-color", "-webkit-text-stroke-color",
  ]);
  const LOGICAL_DUPES = new Set([
    "margin-inline-start", "margin-inline-end",
    "margin-block-start", "margin-block-end",
    "padding-inline-start", "padding-inline-end",
    "padding-block-start", "padding-block-end",
    "border-inline-start-width", "border-inline-end-width",
    "border-block-start-width", "border-block-end-width",
    "border-inline-start-style", "border-inline-end-style",
    "border-block-start-style", "border-block-end-style",
  ]);
  const SKIP_TAGS = new Set([
    "SCRIPT", "NOSCRIPT", "LINK", "META", "STYLE", "HEAD", "TITLE",
    "BASE", "TEMPLATE",
  ]);
  const SVG_TAGS = new Set([
    "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
    "text", "tspan", "textPath", "defs", "clipPath", "mask", "pattern",
    "linearGradient", "radialGradient", "stop", "filter",
    "feGaussianBlur", "feOffset", "feFlood", "feComposite", "feMerge", "feMergeNode",
    "feColorMatrix", "feBlend", "feMorphology", "feDropShadow",
    "use", "symbol", "image", "title", "desc", "foreignObject",
  ]);

  const ATTRS_TO_KEEP = new Set([
    "id", "class", "role", "href", "src", "srcset", "sizes", "alt",
    "title", "type", "value", "placeholder", "checked", "selected",
    "disabled", "readonly", "required", "multiple",
    "for", "name", "tabindex", "contenteditable",
    "width", "height",
    "colspan", "rowspan", "scope", "headers",
    "poster", "controls", "autoplay", "loop", "muted",
    "target", "rel", "download",
    "d", "fill", "stroke", "viewBox", "preserveAspectRatio",
    "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "y1", "x2", "y2",
    "points", "transform", "clip-path", "mask", "filter",
    "stroke-width", "stroke-linecap", "stroke-linejoin",
    "stroke-dasharray", "stroke-dashoffset", "stroke-opacity",
    "fill-rule", "fill-opacity",
    "offset", "stop-color", "stop-opacity",
    "xlink:href", "xmlns", "xmlns:xlink",
    "gradientUnits", "gradientTransform", "spreadMethod",
    "patternUnits", "patternContentUnits", "patternTransform",
    "clipPathUnits", "maskUnits", "maskContentUnits",
    "text-anchor", "dominant-baseline",
  ]);

  const baselineCache = new Map<string, Record<string, string>>();
  const warnings: string[] = [];
  const assetUrls: string[] = [];
  const pseudoRules: { selector: string; body: string }[] = [];
  let nodeCount = 0;
  let droppedCount = 0;
  let maxDepth = 0;
  let pseudoIdx = 0;

  let baselineRoot: ShadowRoot | null = null;
  function getBaselineRoot(): ShadowRoot | null {
    if (baselineRoot) return baselineRoot;
    try {
      const host = document.createElement("div");
      host.setAttribute("aria-hidden", "true");
      host.style.cssText =
        "position:absolute;left:-99999px;top:-99999px;width:1px;height:1px;visibility:hidden";
      document.body.appendChild(host);
      baselineRoot = host.attachShadow({ mode: "open" });
    } catch {
      return null;
    }
    return baselineRoot;
  }

  function baselineFor(tag: string): Record<string, string> {
    const cached = baselineCache.get(tag);
    if (cached) return cached;
    const out: Record<string, string> = {};
    const root = getBaselineRoot();
    if (!root) {
      baselineCache.set(tag, out);
      return out;
    }
    let probe: Element;
    if (SVG_TAGS.has(tag)) {
      probe = document.createElementNS("http://www.w3.org/2000/svg", tag);
    } else {
      probe = document.createElement(tag);
      if (tag === "a") probe.setAttribute("href", "#");
    }
    root.appendChild(probe);
    const cs = getComputedStyle(probe);
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i]!;
      out[p] = cs.getPropertyValue(p);
    }
    root.removeChild(probe);
    baselineCache.set(tag, out);
    return out;
  }

  function diffStyle(el: Element, parentResolved: Record<string, string>): {
    style: Record<string, string>;
    resolved: Record<string, string>;
  } {
    const cs = getComputedStyle(el);
    const tagKey = el.tagName.toLowerCase();
    const base = baselineFor(tagKey);
    const out: Record<string, string> = {};
    const resolved: Record<string, string> = {};
    const elColor = cs.getPropertyValue("color");
    const tagLower = el.tagName.toLowerCase();
    const elPosition = cs.getPropertyValue("position");
    const elDisplay = cs.getPropertyValue("display");
    const isIntrinsicSized = INTRINSIC_SIZED_TAGS.has(tagLower);
    const isAbsolute = elPosition === "absolute" || elPosition === "fixed";
    const isFlexOrGrid =
      elDisplay === "flex" || elDisplay === "grid" ||
      elDisplay === "inline-flex" || elDisplay === "inline-grid";
    const keepDimensions = isIntrinsicSized || isAbsolute || isFlexOrGrid;
    const isAnchor = tagLower === "a";

    const getBorderAxisWidth = (prop: string): string | null => {
      if (prop === "border-top-color" || prop === "border-top-style" || prop === "border-block-start-color" || prop === "border-block-start-style") return cs.getPropertyValue("border-top-width");
      if (prop === "border-bottom-color" || prop === "border-bottom-style" || prop === "border-block-end-color" || prop === "border-block-end-style") return cs.getPropertyValue("border-bottom-width");
      if (prop === "border-left-color" || prop === "border-left-style" || prop === "border-inline-start-color" || prop === "border-inline-start-style") return cs.getPropertyValue("border-left-width");
      if (prop === "border-right-color" || prop === "border-right-style" || prop === "border-inline-end-color" || prop === "border-inline-end-style") return cs.getPropertyValue("border-right-width");
      return null;
    };

    for (let i = 0; i < cs.length; i++) {
      const prop = cs[i]!;
      const v = cs.getPropertyValue(prop);
      if (!v) continue;
      resolved[prop] = v;
      if (DROP_PROPS.has(prop)) continue;
      if (LOGICAL_DUPES.has(prop)) continue;
      if (DROP_IF_AUTO.has(prop) && v === "auto") continue;
      if (DROP_IF_NONE.has(prop) && v === "none") continue;
      if (prop === "appearance" && (v === "auto" || v === "button" || v === "textfield")) continue;
      if (prop === "-webkit-appearance" && (v === "auto" || v === "button" || v === "textfield")) continue;
      if (prop === "max-inline-size" || prop === "max-block-size") continue;
      if (!keepDimensions) {
        if (prop === "width" || prop === "height") {
          if (/^\d+(?:\.\d+)?px$/.test(v)) continue;
        }
      }
      if (CURRENTCOLOR_PROPS.has(prop) && v === elColor) continue;
      const borderWidth = getBorderAxisWidth(prop);
      if (borderWidth === "0px") continue;
      if (prop.startsWith("--tw-")) continue;
      if (prop.startsWith("--")) {
        if (parentResolved[prop] !== v) out[prop] = v;
        continue;
      }
      if (ALWAYS_KEEP.has(prop)) {
        out[prop] = v;
        continue;
      }
      if (isAnchor && (prop === "color" || prop.startsWith("text-decoration"))) {
        if (base[prop] !== v) out[prop] = v;
        continue;
      }
      if (KEEP_INHERITED.has(prop)) {
        if (parentResolved[prop] !== v) out[prop] = v;
        continue;
      }
      if (base[prop] !== v) {
        if (parentResolved[prop] === v && base[prop] === undefined) continue;
        out[prop] = v;
      }
    }
    return { style: out, resolved };
  }

  function collectAttrs(el: Element): Record<string, string> {
    const out: Record<string, string> = {};
    const attrs = el.attributes;
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i]!;
      const name = a.name;
      if (/^on/i.test(name)) continue;
      if (!ATTRS_TO_KEEP.has(name) && !name.startsWith("data-") && !name.startsWith("aria-")) {
        continue;
      }
      const value = a.value;
      if (value.length > 8_000) continue;
      if ((name === "src" || name === "href" || name === "poster") && value) {
        try {
          const abs = new URL(value, cfg.baseUrl).toString();
          out[name] = abs;
        } catch {
          out[name] = value;
        }
        continue;
      }
      if (name === "srcset" && value) {
        out[name] = value
          .split(",")
          .map((part) => {
            const trimmed = part.trim();
            const bits = trimmed.split(/\s+/);
            const url = bits[0] ?? "";
            const rest = bits.slice(1).join(" ");
            try {
              const abs = new URL(url, cfg.baseUrl).toString();
              return rest ? `${abs} ${rest}` : abs;
            } catch {
              return trimmed;
            }
          })
          .join(", ");
        continue;
      }
      out[name] = value;
    }
    return out;
  }

  function resolveBgUrls(bgImage: string): string {
    return bgImage.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (_, raw: string) => {
      try {
        const abs = new URL(raw.trim(), cfg.baseUrl).toString();
        assetUrls.push(abs);
        return `url("${abs}")`;
      } catch {
        return `url("${raw}")`;
      }
    });
  }

  function capturePseudo(el: Element): string | undefined {
    let cls: string | undefined;
    for (const pseudo of ["::before", "::after"] as const) {
      const cs = getComputedStyle(el, pseudo);
      const content = cs.content;
      if (!content || content === "none" || content === "normal") continue;
      if (!cls) cls = `bw-i-${(pseudoIdx++).toString(36)}`;
      const body: string[] = [];
      const wanted = [
        "content", "color", "background", "background-color", "background-image",
        "width", "height", "display", "position", "top", "right", "bottom", "left",
        "margin", "padding", "border", "border-radius",
        "font-family", "font-size", "font-weight", "line-height",
        "transform", "opacity", "z-index",
      ];
      for (const p of wanted) {
        const v = cs.getPropertyValue(p);
        if (v) body.push(`${p}: ${v}`);
      }
      pseudoRules.push({
        selector: `.${cls}${pseudo}`,
        body: body.join("; "),
      });
    }
    return cls;
  }

  function isSvgChild(el: Element): boolean {
    let cur: Element | null = el;
    while (cur) {
      if (cur.tagName.toLowerCase() === "svg") return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function textFromChild(ch: ChildNode, preserveWs: boolean): string | null {
    if (ch.nodeType !== 3) return null;
    const v = ch.textContent ?? "";
    if (v.length === 0) return null;
    if (v.trim().length === 0) {
      return preserveWs ? v : " ";
    }
    return v;
  }

  function walk(el: Element, parentResolved: Record<string, string>, depth: number): ScrapedNode | null {
    if (nodeCount >= cfg.maxNodes) {
      droppedCount++;
      return null;
    }
    if (SKIP_TAGS.has(el.tagName)) {
      droppedCount++;
      return null;
    }
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") {
      droppedCount++;
      return null;
    }

    if (el.tagName === "IFRAME") {
      nodeCount++;
      const attrs: Record<string, string> = {};
      const src = el.getAttribute("src");
      if (src) {
        try {
          attrs["data-import-src"] = new URL(src, cfg.baseUrl).toString();
        } catch {
          attrs["data-import-src"] = src;
        }
      }
      return { type: "iframe-placeholder", attrs };
    }

    nodeCount++;
    if (depth > maxDepth) maxDepth = depth;

    const tagLower = el.tagName.toLowerCase();
    const isSvg = isSvgChild(el);
    const nodeType: ScrapedNode["type"] = isSvg ? "svg-element" : "element";

    const attrs = collectAttrs(el);
    const { style, resolved } = diffStyle(el, parentResolved);

    if (style.backgroundImage && style.backgroundImage.includes("url(")) {
      style.backgroundImage = resolveBgUrls(style.backgroundImage);
    }

    const pseudoClass = isSvg ? undefined : capturePseudo(el);

    const children: ScrapedNode[] = [];

    const shadow = (el as Element & { shadowRoot?: ShadowRoot | null }).shadowRoot;
    if (shadow) {
      for (const shadowChild of Array.from(shadow.children)) {
        const k = walk(shadowChild, resolved, depth + 1);
        if (k) children.push(k);
      }
    }

    const whiteSpace = cs.getPropertyValue("white-space");
    const preserveWs =
      whiteSpace === "pre" || whiteSpace === "pre-wrap" || whiteSpace === "break-spaces";

    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) {
        const k = walk(child as Element, resolved, depth + 1);
        if (k) children.push(k);
      } else if (child.nodeType === 3) {
        const t = textFromChild(child, preserveWs);
        if (t !== null) {
          children.push({ type: "text", text: t });
          nodeCount++;
        }
      }
    }

    return {
      type: nodeType,
      tag: tagLower,
      attrs,
      style,
      children,
      pseudoClass,
    };
  }

  const fontFaces: string[] = [];
  const keyframes: string[] = [];
  const blockedStylesheets: string[] = [];

  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null;
    try {
      rules = sheet.cssRules;
    } catch {
      if (sheet.href) blockedStylesheets.push(sheet.href);
      continue;
    }
    if (!rules) continue;
    const walkRules = (ruleList: CSSRuleList) => {
      for (const r of Array.from(ruleList)) {
        const CssFontFace = (window as unknown as { CSSFontFaceRule?: typeof CSSFontFaceRule }).CSSFontFaceRule;
        const CssKeyframes = (window as unknown as { CSSKeyframesRule?: typeof CSSKeyframesRule }).CSSKeyframesRule;
        if (CssFontFace && r instanceof CssFontFace) {
          fontFaces.push(r.cssText);
        } else if (CssKeyframes && r instanceof CssKeyframes) {
          keyframes.push(r.cssText);
        } else {
          const nested = (r as unknown as { cssRules?: CSSRuleList }).cssRules;
          if (nested) walkRules(nested);
        }
      }
    };
    walkRules(rules);
  }

  const rootResolved: Record<string, string> = {};
  const cs = getComputedStyle(document.documentElement);
  for (let i = 0; i < cs.length; i++) {
    const p = cs[i]!;
    rootResolved[p] = cs.getPropertyValue(p);
  }

  const body = document.body;
  const walked = walk(body, rootResolved, 0) ?? {
    type: "element",
    tag: "div",
    attrs: {},
    style: {},
    children: [],
  };

  const scrollHeight = Math.max(
    document.documentElement.scrollHeight,
    document.body.scrollHeight,
  );
  const scrollWidth = Math.max(
    document.documentElement.scrollWidth,
    document.body.scrollWidth,
  );

  return {
    root: walked,
    pseudoRules,
    fontFaces,
    keyframes,
    assetUrls,
    blockedStylesheets,
    warnings,
    stats: {
      nodes: nodeCount,
      dropped: droppedCount,
      depth: maxDepth,
      scrollHeight,
      scrollWidth,
    },
  };
}
