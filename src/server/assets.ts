// Assets manager — list / rename / delete files under <cwd>/boards/assets/**.
// Used by the assets-ui drawer. All mutating helpers enforce a path-traversal
// guard: both source and destination must resolve under boards/assets/.

import type { IncomingMessage, ServerResponse } from "node:http";
import { readdir, rename, stat, unlink } from "node:fs/promises";
import { basename, dirname, extname, relative, resolve, sep } from "node:path";

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".lottie": "application/vnd.lottie",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

export interface AssetItem {
  url: string;
  path: string;
  name: string;
  size: number;
  mime: string;
  mtime: number;
}

function assetsRoot(cwd: string): string {
  return resolve(cwd, "boards/assets");
}

function ensureInside(root: string, target: string): void {
  const r = resolve(root);
  const t = resolve(target);
  if (t !== r && !t.startsWith(r + sep)) {
    throw new Error("path escapes boards/assets/");
  }
}

function mimeForFile(filename: string): string {
  return MIME_BY_EXT[extname(filename).toLowerCase()] ?? "application/octet-stream";
}

function toUrl(root: string, abs: string): string {
  const rel = relative(root, abs).split(sep).join("/");
  // Document-relative so the URL resolves against the canvas iframe path.
  // Host-absolute (`/boards/...`) skips the hub proxy at `/_bw/projects/<id>/`
  // and 404s in cloud — same fix as upload.ts and image-gen.ts.
  return `boards/assets/${rel}`;
}

function sanitizeBasename(raw: string): string {
  const base = raw.replace(/\\/g, "/").split("/").pop() ?? "file";
  const ext = extname(base);
  const stem = base.slice(0, base.length - ext.length);
  const cleaned = stem
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return (cleaned || "file") + ext.toLowerCase();
}

export async function listAssets(cwd: string): Promise<AssetItem[]> {
  const root = assetsRoot(cwd);
  const entries: string[] = [];
  try {
    const found = await readdir(root, { recursive: true, withFileTypes: true });
    for (const e of found) {
      if (!e.isFile()) continue;
      if (e.name.startsWith(".")) continue;
      const withParent = e as unknown as { parentPath?: string; path?: string };
      const parent = withParent.parentPath ?? withParent.path ?? root;
      entries.push(resolve(parent, e.name));
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const items: AssetItem[] = [];
  for (const abs of entries) {
    try {
      const s = await stat(abs);
      if (!s.isFile()) continue;
      items.push({
        url: toUrl(root, abs),
        path: abs,
        name: basename(abs),
        size: s.size,
        mime: mimeForFile(abs),
        mtime: s.mtimeMs,
      });
    } catch {
      // file disappeared between walk and stat — ignore.
    }
  }
  items.sort((a, b) => b.mtime - a.mtime);
  return items;
}

export async function deleteAsset(cwd: string, absPath: string): Promise<void> {
  const root = assetsRoot(cwd);
  ensureInside(root, absPath);
  await unlink(absPath);
}

export async function renameAsset(
  cwd: string,
  fromAbs: string,
  toBasename: string,
): Promise<AssetItem> {
  const root = assetsRoot(cwd);
  ensureInside(root, fromAbs);
  const cleanName = sanitizeBasename(toBasename);
  const destAbs = resolve(dirname(fromAbs), cleanName);
  ensureInside(root, destAbs);
  if (destAbs === fromAbs) {
    const s = await stat(fromAbs);
    return {
      url: toUrl(root, fromAbs),
      path: fromAbs,
      name: basename(fromAbs),
      size: s.size,
      mime: mimeForFile(fromAbs),
      mtime: s.mtimeMs,
    };
  }
  await rename(fromAbs, destAbs);
  const s = await stat(destAbs);
  return {
    url: toUrl(root, destAbs),
    path: destAbs,
    name: basename(destAbs),
    size: s.size,
    mime: mimeForFile(destAbs),
    mtime: s.mtimeMs,
  };
}

// ---------------------------------------------------------------------------
// HTTP handlers
// ---------------------------------------------------------------------------

async function readJsonBody(req: IncomingMessage, cap: number): Promise<unknown> {
  let body = "";
  for await (const chunk of req) {
    body += typeof chunk === "string" ? chunk : chunk.toString();
    if (body.length > cap) throw new Error("payload too large");
  }
  return body ? JSON.parse(body) : {};
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

export async function handleAssetsList(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: { cwd: string },
): Promise<void> {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end("method not allowed");
    return;
  }
  try {
    const items = await listAssets(ctx.cwd);
    writeJson(res, 200, { ok: true, items });
  } catch (err) {
    writeJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function handleAssetsDelete(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: { cwd: string },
): Promise<void> {
  if (req.method !== "POST" && req.method !== "DELETE") {
    res.statusCode = 405;
    res.end("method not allowed");
    return;
  }
  let parsed: { path?: string };
  try {
    parsed = (await readJsonBody(req, 8 * 1024)) as { path?: string };
  } catch (err) {
    writeJson(res, 400, {
      ok: false,
      error: err instanceof Error ? err.message : "invalid JSON",
    });
    return;
  }
  const target = typeof parsed.path === "string" ? parsed.path : "";
  if (!target) {
    writeJson(res, 400, { ok: false, error: "`path` required" });
    return;
  }
  try {
    await deleteAsset(ctx.cwd, target);
    writeJson(res, 200, { ok: true });
  } catch (err) {
    writeJson(res, 400, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function handleAssetsRename(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: { cwd: string },
): Promise<void> {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end("method not allowed");
    return;
  }
  let parsed: { from?: string; to?: string };
  try {
    parsed = (await readJsonBody(req, 8 * 1024)) as { from?: string; to?: string };
  } catch (err) {
    writeJson(res, 400, {
      ok: false,
      error: err instanceof Error ? err.message : "invalid JSON",
    });
    return;
  }
  const from = typeof parsed.from === "string" ? parsed.from : "";
  const to = typeof parsed.to === "string" ? parsed.to : "";
  if (!from || !to) {
    writeJson(res, 400, { ok: false, error: "`from` and `to` required" });
    return;
  }
  try {
    const item = await renameAsset(ctx.cwd, from, to);
    writeJson(res, 200, { ok: true, item });
  } catch (err) {
    writeJson(res, 400, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
