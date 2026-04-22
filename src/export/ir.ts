import { chromium, type Browser } from "playwright";
import { readFile } from "node:fs/promises";
import { existsSync, readdirSync, statSync } from "node:fs";
import { resolve, relative, join } from "node:path";
import type { BoardConfig } from "../config.js";
import { flattenTokens } from "../tokens/sync.js";
import { prepareRenderedPage } from "../render/motion.js";

export interface BoardIRComputed {
  display: string;
  flexDirection: string;
  flexWrap: string;
  justifyContent: string;
  alignItems: string;
  gap: string;
  padding: string;
  margin: string;
  width: string;
  height: string;
  minWidth: string;
  minHeight: string;
  maxWidth: string;
  maxHeight: string;
  position: string;
  top: string;
  right: string;
  bottom: string;
  left: string;
  color: string;
  background: string;
  backgroundColor: string;
  backgroundImage: string;
  backgroundSize: string;
  backgroundPosition: string;
  backgroundRepeat: string;
  border: string;
  borderRadius: string;
  boxShadow: string;
  opacity: string;
  overflow: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  letterSpacing: string;
  textAlign: string;
  textDecoration: string;
  textTransform: string;
  whiteSpace: string;
  transform: string;
  zIndex: string;
  cursor: string;
  rect: { x: number; y: number; w: number; h: number };
}

export interface BoardIRNode {
  tag: string;
  attrs: Record<string, string>;
  text?: string;
  computed: BoardIRComputed;
  children: BoardIRNode[];
}

export interface BoardIRAsset {
  /** Path relative to cwd (e.g. `boards/assets/hello/logo.png`). */
  path: string;
  /** Original source URL the board referenced (may equal `/${path}` for locals). */
  url: string;
  bytes: number;
  mime?: string;
}

export interface BoardIRComponentInstance {
  /** Component name (e.g. `Box`, `Card`). */
  name: string;
  /** 1-based line where the `<Name` opening tag starts in the board source. */
  line: number;
}

export interface BoardIRBreakpointCapture {
  label: string;
  width: number;
  height: number;
  dom: BoardIRNode[];
}

export interface BoardIRMotionItem {
  id: string;
  type: string;
  durationMs: number;
}

export interface BoardIR {
  meta: {
    name: string;
    width: number;
    height: number;
    scale: number;
    generatedAt: string;
    boardwrightVersion: string;
    sourceEntry: string;
  };
  tokens: {
    flatMap: unknown;
    raw: unknown | null;
  };
  source: {
    jsxRaw: string;
  };
  dom: BoardIRNode[];
  assets: BoardIRAsset[];
  componentInstances: BoardIRComponentInstance[];
  components: Record<string, string>;
  designSystems: { slug: string; mdRaw: string }[];
  motion?: {
    durationMs: number;
    items: BoardIRMotionItem[];
  };
  /** One entry per `board.breakpoints[]` (if any). Missing when the board
   * declares no breakpoints. Order matches config (biggest-first by
   * convention), so callers can treat [0] as the widest override and cascade
   * down. */
  breakpoints?: BoardIRBreakpointCapture[];
}

export interface ExtractIROptions {
  cwd: string;
  serverUrl: string;
  board: BoardConfig;
  scale: number;
  boardwrightVersion: string;
}

/**
 * Capture a board's full intermediate representation (tokens + source +
 * rendered DOM with computed styles + assets + components + design systems).
 *
 * Loads the board at /?board=X&_render=1 just like `capture()`, waits for React
 * to mount, resets the auto-fit transform, then walks the #root subtree via
 * page.evaluate collecting a curated set of computed CSS properties.
 */
export async function extractIR(opts: ExtractIROptions): Promise<BoardIR> {
  const browser: Browser = await chromium.launch();
  try {
    const scale = Math.max(1, Math.floor(opts.scale));
    const context = await browser.newContext({
      viewport: { width: opts.board.width, height: opts.board.height },
      deviceScaleFactor: scale,
    });
    const page = await context.newPage();

    const loadAndWalk = async (
      bpLabel: string | null,
      width: number,
      height: number,
    ): Promise<BoardIRNode[]> => {
      await page.setViewportSize({ width, height });
      const bpPart = bpLabel ? `&bp=${encodeURIComponent(bpLabel)}` : "";
      const url = `${opts.serverUrl}/?board=${encodeURIComponent(opts.board.name)}&_render=1${bpPart}`;
      await page.goto(url, { waitUntil: "load", timeout: 30_000 });
      await prepareRenderedPage(page, { motionAt: "end", background: "" });
      return page.evaluate(() => {
        const KEYS = [
          "display", "flexDirection", "flexWrap", "justifyContent", "alignItems",
          "gap", "padding", "margin", "width", "height",
          "minWidth", "minHeight", "maxWidth", "maxHeight",
          "position", "top", "right", "bottom", "left",
          "color", "background", "backgroundColor", "backgroundImage",
          "backgroundSize", "backgroundPosition", "backgroundRepeat",
          "border", "borderRadius", "boxShadow", "opacity", "overflow",
          "fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing",
          "textAlign", "textDecoration", "textTransform", "whiteSpace",
          "transform", "zIndex", "cursor",
        ] as const;

        const walk = (el: Element): Record<string, unknown> | null => {
          if (el.id === "boardwright-hud") return null;
          const cs = window.getComputedStyle(el);
          const computed: Record<string, string> = {};
          for (const k of KEYS) computed[k] = cs.getPropertyValue(k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())) || cs[k as keyof CSSStyleDeclaration] as string || "";
          const rect = el.getBoundingClientRect();
          (computed as unknown as { rect: unknown }).rect = {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
          };
          const attrs: Record<string, string> = {};
          for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
          const children: unknown[] = [];
          let text: string | undefined;
          if (el.children.length === 0) {
            const t = (el.textContent || "").trim();
            if (t) text = t;
          } else {
            for (const c of Array.from(el.children)) {
              const r = walk(c);
              if (r) children.push(r);
            }
          }
          const node: Record<string, unknown> = {
            tag: el.tagName.toLowerCase(),
            attrs,
            computed,
            children,
          };
          if (text !== undefined) node.text = text;
          return node;
        };

        const root = document.getElementById("root");
        if (!root) return [];
        const out: unknown[] = [];
        for (const c of Array.from(root.children)) {
          const r = walk(c);
          if (r) out.push(r);
        }
        return out;
      }) as unknown as Promise<BoardIRNode[]>;
    };

    // Base capture (no bp, board's authored size).
    const dom = await loadAndWalk(null, opts.board.width, opts.board.height);
    const motion = await page.evaluate(() => {
      const bw = (window as unknown as {
        __bwMotion?: {
          duration?: () => number;
          snapshot?: () => Array<{ id: string; type: string; durationMs: number }>;
        };
      }).__bwMotion;
      if (!bw || typeof bw.duration !== "function") return undefined;
      return {
        durationMs: bw.duration(),
        items: typeof bw.snapshot === "function" ? bw.snapshot() : [],
      };
    });

    // Per-breakpoint captures (if any). Sorted biggest-first so the cascade
    // matches `@media (max-width: X)` expectations.
    const bpCfg = [...(opts.board.breakpoints ?? [])].sort((a, b) => b.width - a.width);
    const breakpoints: BoardIRBreakpointCapture[] = [];
    for (const bp of bpCfg) {
      const h = bp.height ?? opts.board.height;
      const bpDom = await loadAndWalk(bp.label, bp.width, h);
      breakpoints.push({ label: bp.label, width: bp.width, height: h, dom: bpDom });
    }

    await context.close();
    await browser.close();

    // Assemble the rest of the IR from disk (outside Playwright).
    const tokens = await loadTokens(opts.cwd);
    const boardSource = await readFile(resolve(opts.cwd, opts.board.entry), "utf-8");
    const components = await loadComponents(opts.cwd);
    const designSystems = await loadDesignSystems(opts.cwd);
    const assets = await scanAssets(opts.cwd);
    const componentInstances = findComponentInstances(boardSource);

    const ir: BoardIR = {
      meta: {
        name: opts.board.name,
        width: opts.board.width,
        height: opts.board.height,
        scale,
        generatedAt: new Date().toISOString(),
        boardwrightVersion: opts.boardwrightVersion,
        sourceEntry: opts.board.entry,
      },
      tokens,
      source: { jsxRaw: boardSource },
      dom,
      assets,
      componentInstances,
      components,
      designSystems,
    };
    if (motion && (motion.durationMs > 0 || motion.items.length > 0)) ir.motion = motion;
    if (breakpoints.length > 0) ir.breakpoints = breakpoints;
    return ir;
  } catch (err) {
    try { await browser.close(); } catch { /* ignore */ }
    throw err;
  }
}

async function loadTokens(cwd: string): Promise<BoardIR["tokens"]> {
  const raw = resolve(cwd, "tokens/tokens.json");
  if (!existsSync(raw)) return { flatMap: null, raw: null };
  const content = await readFile(raw, "utf-8");
  let parsed: unknown = null;
  try { parsed = JSON.parse(content); } catch { parsed = null; }
  return {
    flatMap: parsed ? flattenTokens(parsed) : null,
    raw: parsed,
  };
}

async function loadComponents(cwd: string): Promise<Record<string, string>> {
  const dir = resolve(cwd, "components");
  if (!existsSync(dir)) return {};
  const out: Record<string, string> = {};
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith(".jsx")) continue;
    const abs = join(dir, entry);
    if (!statSync(abs).isFile()) continue;
    out[entry] = await readFile(abs, "utf-8");
  }
  return out;
}

async function loadDesignSystems(cwd: string): Promise<BoardIR["designSystems"]> {
  const dir = resolve(cwd, "design-systems");
  if (!existsSync(dir)) return [];
  const out: BoardIR["designSystems"] = [];
  for (const slug of readdirSync(dir)) {
    const md = resolve(dir, slug, "DESIGN.md");
    if (!existsSync(md)) continue;
    out.push({ slug, mdRaw: await readFile(md, "utf-8") });
  }
  return out;
}

async function scanAssets(cwd: string): Promise<BoardIRAsset[]> {
  const root = resolve(cwd, "boards/assets");
  if (!existsSync(root)) return [];
  const out: BoardIRAsset[] = [];
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const abs = join(dir, entry);
      const st = statSync(abs);
      if (st.isDirectory()) { visit(abs); continue; }
      if (!st.isFile()) continue;
      const rel = relative(cwd, abs);
      out.push({
        path: rel.replaceAll("\\", "/"),
        url: "/" + rel.replaceAll("\\", "/"),
        bytes: st.size,
        mime: mimeFromExt(entry),
      });
    }
  };
  visit(root);
  return out;
}

function mimeFromExt(name: string): string | undefined {
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp",
    ".avif": "image/avif", ".ico": "image/x-icon",
    ".json": "application/json", ".lottie": "application/vnd.lottie",
    ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
    ".otf": "font/otf", ".pdf": "application/pdf",
  };
  return map[ext];
}

/**
 * Return a CSS background value suitable for the <body> in an exported
 * HTML/React project, so wider-than-authored viewports don't leave white
 * stripes around the centered board. Prefers backgroundColor; falls back
 * to backgroundImage (gradients, patterns). Returns null when the root is
 * transparent — in that case emitters should leave body bg unset.
 */
export function extractBoardBodyBg(ir: BoardIR): string | null {
  const root = ir.dom[0];
  if (!root) return null;
  const bc = (root.computed.backgroundColor || "").trim();
  if (bc && bc !== "rgba(0, 0, 0, 0)" && bc !== "transparent") return bc;
  const bi = (root.computed.backgroundImage || "").trim();
  if (bi && bi !== "none") return bi;
  return null;
}

/**
 * Scan board source for `<UpperCase` JSX element occurrences (no AST). Each
 * match is a component-instance reference; the result surfaces a component
 * inventory in the export without parsing JSX.
 */
export function findComponentInstances(src: string): BoardIRComponentInstance[] {
  const out: BoardIRComponentInstance[] = [];
  const re = /<([A-Z][A-Za-z0-9]*)[\s/>]/g;
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(lines[i])) !== null) {
      out.push({ name: m[1], line: i + 1 });
    }
    re.lastIndex = 0;
  }
  return out;
}
