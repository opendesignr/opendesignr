import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { APIRequestContext } from "playwright";
import type { ScrapedNode, ScrapedTree } from "./types.js";

export interface AssetRef {
  url: string;
  kind: "image" | "font";
}

export interface DownloadedAsset {
  originalUrl: string;
  relativePath: string;
  bytes: number;
}

const SAFE_SCHEME = /^https?:/i;
const DATA_IMAGE = /^data:image\//i;

const IMAGE_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg", ".bmp", ".ico",
]);
const FONT_EXT = new Set([".woff", ".woff2", ".ttf", ".otf", ".eot"]);

function inferExt(url: string, contentType: string | null): string {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\.([a-zA-Z0-9]{2,5})(?:$)/);
    if (m) {
      const candidate = `.${m[1]!.toLowerCase()}`;
      if (IMAGE_EXT.has(candidate) || FONT_EXT.has(candidate)) return candidate;
    }
  } catch {
    // fall through
  }
  if (contentType) {
    const ct = contentType.toLowerCase();
    if (ct.includes("png")) return ".png";
    if (ct.includes("jpeg") || ct.includes("jpg")) return ".jpg";
    if (ct.includes("webp")) return ".webp";
    if (ct.includes("avif")) return ".avif";
    if (ct.includes("gif")) return ".gif";
    if (ct.includes("svg")) return ".svg";
    if (ct.includes("woff2")) return ".woff2";
    if (ct.includes("woff")) return ".woff";
    if (ct.includes("ttf") || ct.includes("truetype")) return ".ttf";
    if (ct.includes("otf") || ct.includes("opentype")) return ".otf";
  }
  return ".bin";
}

function isSafeUrl(u: string): boolean {
  const t = u.trim();
  if (t.length === 0) return false;
  if (DATA_IMAGE.test(t) && t.length < 10_000) return true;
  return SAFE_SCHEME.test(t);
}

export function collectAssetRefsFromTree(tree: ScrapedTree): AssetRef[] {
  const seen = new Map<string, AssetRef>();

  const addImage = (u: string) => {
    if (!u || !isSafeUrl(u)) return;
    if (!seen.has(u)) seen.set(u, { url: u, kind: "image" });
  };

  const addFontFromCss = (css: string) => {
    const re = /url\(\s*["']?([^"')]+)["']?\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(css)) !== null) {
      const raw = m[1]!.trim();
      if (!isSafeUrl(raw)) continue;
      if (!seen.has(raw)) seen.set(raw, { url: raw, kind: "font" });
    }
  };

  const parseSrcset = (v: string): string[] => {
    return v
      .split(",")
      .map((part) => part.trim().split(/\s+/)[0] ?? "")
      .filter((u) => u.length > 0);
  };

  const walk = (node: ScrapedNode) => {
    if (node.type === "element" || node.type === "svg-element") {
      const tag = node.tag ?? "";
      if (node.attrs) {
        if (tag === "img" || tag === "source" || tag === "image") {
          const src = node.attrs.src;
          if (src) addImage(src);
          const srcset = node.attrs.srcset;
          if (srcset) for (const u of parseSrcset(srcset)) addImage(u);
          const href = node.attrs.href ?? node.attrs["xlink:href"];
          if (href) addImage(href);
        }
        if (tag === "video" || tag === "audio") {
          const src = node.attrs.src;
          if (src) addImage(src);
          const poster = node.attrs.poster;
          if (poster) addImage(poster);
        }
      }
      if (node.style?.backgroundImage) {
        const re = /url\(\s*["']?([^"')]+)["']?\s*\)/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(node.style.backgroundImage)) !== null) {
          addImage(m[1]!.trim());
        }
      }
    }
    if (node.children) for (const c of node.children) walk(c);
  };

  walk(tree.root);
  for (const ff of tree.fontFaces) addFontFromCss(ff);
  for (const explicit of tree.assetUrls) addImage(explicit);

  return [...seen.values()];
}

export async function downloadAssets(
  request: APIRequestContext,
  refs: AssetRef[],
  boardAssetDir: string,
  slug: string,
  warnings: string[],
): Promise<{ urlMap: Map<string, string>; totalBytes: number; assets: DownloadedAsset[] }> {
  const urlMap = new Map<string, string>();
  const assets: DownloadedAsset[] = [];
  let totalBytes = 0;

  const imagesDir = resolve(boardAssetDir, "images");
  const fontsDir = resolve(boardAssetDir, "fonts");
  const urlRoot = `/boards/assets/${slug}`;

  const ensured = { images: false, fonts: false };
  const ensure = async (kind: "image" | "font") => {
    if (kind === "image" && !ensured.images) {
      await mkdir(imagesDir, { recursive: true });
      ensured.images = true;
    } else if (kind === "font" && !ensured.fonts) {
      await mkdir(fontsDir, { recursive: true });
      ensured.fonts = true;
    }
  };

  for (const ref of refs) {
    if (DATA_IMAGE.test(ref.url)) urlMap.set(ref.url, ref.url);
  }
  const fetchable = refs.filter((r) => SAFE_SCHEME.test(r.url));

  const LIMIT = 8;
  for (let i = 0; i < fetchable.length; i += LIMIT) {
    const batch = fetchable.slice(i, i + LIMIT);
    await Promise.all(
      batch.map(async (ref) => {
        try {
          const res = await request.fetch(ref.url, { timeout: 20_000 });
          if (!res.ok()) {
            warnings.push(`asset ${res.status()} ${ref.url}`);
            return;
          }
          const buf = await res.body();
          if (buf.length === 0) {
            warnings.push(`empty asset ${ref.url}`);
            return;
          }
          const hash = createHash("sha256").update(buf).digest("hex").slice(0, 10);
          const contentType = res.headers()["content-type"] ?? null;
          const ext = inferExt(ref.url, contentType);
          const dir = ref.kind === "font" ? fontsDir : imagesDir;
          const subdirKind = ref.kind === "font" ? "fonts" : "images";
          const filename = `${hash}${ext}`;
          const abs = resolve(dir, filename);
          await ensure(ref.kind);
          await writeFile(abs, buf);
          totalBytes += buf.length;
          const rel = `${urlRoot}/${subdirKind}/${filename}`;
          urlMap.set(ref.url, rel);
          assets.push({ originalUrl: ref.url, relativePath: rel, bytes: buf.length });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          warnings.push(`failed asset ${ref.url}: ${msg}`);
        }
      }),
    );
  }

  return { urlMap, totalBytes, assets };
}

function rewriteCssUrls(css: string, urlMap: Map<string, string>): string {
  return css.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (whole, raw: string) => {
    const mapped = urlMap.get(raw.trim());
    return mapped ? `url("${mapped}")` : whole;
  });
}

function rewriteSrcset(v: string, urlMap: Map<string, string>): string {
  return v
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      const bits = trimmed.split(/\s+/);
      const url = bits[0] ?? "";
      const rest = bits.slice(1).join(" ");
      const mapped = urlMap.get(url) ?? url;
      return rest ? `${mapped} ${rest}` : mapped;
    })
    .join(", ");
}

export function applyUrlMap(tree: ScrapedTree, urlMap: Map<string, string>): void {
  const walk = (node: ScrapedNode) => {
    if (node.attrs) {
      for (const k of Object.keys(node.attrs)) {
        const v = node.attrs[k]!;
        const lower = k.toLowerCase();
        if (lower === "src" || lower === "href" || lower === "xlink:href" || lower === "poster") {
          const mapped = urlMap.get(v);
          if (mapped) node.attrs[k] = mapped;
        } else if (lower === "srcset") {
          node.attrs[k] = rewriteSrcset(v, urlMap);
        }
      }
    }
    if (node.style) {
      for (const k of Object.keys(node.style)) {
        const v = node.style[k]!;
        if (v.includes("url(")) {
          node.style[k] = rewriteCssUrls(v, urlMap);
        }
      }
    }
    if (node.children) for (const c of node.children) walk(c);
  };
  walk(tree.root);
  tree.fontFaces = tree.fontFaces.map((f) => rewriteCssUrls(f, urlMap));
  tree.keyframes = tree.keyframes.map((f) => rewriteCssUrls(f, urlMap));
}
