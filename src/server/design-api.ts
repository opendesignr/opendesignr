import type { IncomingMessage, ServerResponse } from "node:http";
import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { DESIGN_CATALOG } from "../commands/design-catalog.js";
import { runDesignAdd, runDesignNew, runDesignRemove } from "../commands/design.js";

const DS_DIR = "design-systems";
const ACTIVE_FILE = ".active";
const NAME_RE = /^[a-z0-9][a-z0-9.\-]*$/;

interface InstalledEntry {
  name: string;
  curated: boolean;
  headline: string;
}

async function readActive(cwd: string): Promise<string | null> {
  const f = resolve(cwd, DS_DIR, ACTIVE_FILE);
  if (!existsSync(f)) return null;
  const raw = (await readFile(f, "utf-8")).trim();
  if (!raw || !NAME_RE.test(raw)) return null;
  // Ignore stale pointer if the DS folder no longer exists.
  if (!existsSync(resolve(cwd, DS_DIR, raw, "DESIGN.md"))) return null;
  return raw;
}

async function writeActive(cwd: string, name: string | null): Promise<void> {
  const dir = resolve(cwd, DS_DIR);
  if (!existsSync(dir)) await mkdir(dir, { recursive: true });
  const f = resolve(dir, ACTIVE_FILE);
  if (name === null) {
    if (existsSync(f)) await writeFile(f, "", "utf-8");
    return;
  }
  await writeFile(f, name + "\n", "utf-8");
}

async function readBody(req: IncomingMessage, limitBytes = 512_000): Promise<string> {
  let body = "";
  for await (const chunk of req) {
    body += typeof chunk === "string" ? chunk : chunk.toString();
    if (body.length > limitBytes) throw new Error("payload too large");
  }
  return body;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function parseQuery(url: string): URLSearchParams {
  const idx = url.indexOf("?");
  return new URLSearchParams(idx === -1 ? "" : url.slice(idx + 1));
}

async function listInstalled(cwd: string): Promise<InstalledEntry[]> {
  const root = resolve(cwd, DS_DIR);
  if (!existsSync(root)) return [];
  const entries = await readdir(root);
  const out: InstalledEntry[] = [];
  for (const name of entries.sort()) {
    const dir = resolve(root, name);
    const s = await stat(dir);
    if (!s.isDirectory()) continue;
    const file = resolve(dir, "DESIGN.md");
    if (!existsSync(file)) continue;
    out.push({
      name,
      curated: DESIGN_CATALOG.some((e) => e.slug === name),
      headline: await firstHeadline(file),
    });
  }
  return out;
}

async function firstHeadline(path: string): Promise<string> {
  const raw = await readFile(path, "utf-8");
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (t.startsWith("#")) return t.replace(/^#+\s*/, "").slice(0, 120);
    if (t.length > 0) return t.slice(0, 120);
  }
  return "(empty)";
}

export async function handleDesignApi(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
  subpath: string,
): Promise<void> {
  try {
    if (subpath === "/index" && req.method === "GET") {
      const installed = await listInstalled(cwd);
      const installedNames = new Set(installed.map((e) => e.name));
      const catalog = DESIGN_CATALOG.map((e) => ({
        slug: e.slug,
        description: e.description,
        installed: installedNames.has(e.slug),
      }));
      const active = await readActive(cwd);
      sendJson(res, 200, { installed, catalog, active });
      return;
    }

    if (subpath === "/active" && req.method === "GET") {
      const active = await readActive(cwd);
      sendJson(res, 200, { ok: true, active });
      return;
    }

    if (subpath === "/active" && req.method === "PUT") {
      const body = await readBody(req);
      const { name } = JSON.parse(body) as { name?: string | null };
      if (name === null || name === "") {
        await writeActive(cwd, null);
        sendJson(res, 200, { ok: true, active: null });
        return;
      }
      if (typeof name !== "string" || !NAME_RE.test(name)) {
        return sendJson(res, 400, { ok: false, reason: "invalid name" });
      }
      if (!existsSync(resolve(cwd, DS_DIR, name, "DESIGN.md"))) {
        return sendJson(res, 404, { ok: false, reason: "design system not installed" });
      }
      await writeActive(cwd, name);
      sendJson(res, 200, { ok: true, active: name });
      return;
    }

    if (subpath === "/file" && req.method === "GET") {
      const name = parseQuery(req.url ?? "").get("name") ?? "";
      if (!NAME_RE.test(name)) return sendJson(res, 400, { ok: false, reason: "bad name" });
      const file = resolve(cwd, DS_DIR, name, "DESIGN.md");
      if (!existsSync(file)) return sendJson(res, 404, { ok: false, reason: "not found" });
      const content = await readFile(file, "utf-8");
      sendJson(res, 200, { ok: true, content });
      return;
    }

    if (subpath === "/file" && req.method === "PUT") {
      const name = parseQuery(req.url ?? "").get("name") ?? "";
      if (!NAME_RE.test(name)) return sendJson(res, 400, { ok: false, reason: "bad name" });
      const body = await readBody(req, 2_000_000);
      const parsed = JSON.parse(body) as { content?: unknown };
      if (typeof parsed.content !== "string") {
        return sendJson(res, 400, { ok: false, reason: "content must be string" });
      }
      const dir = resolve(cwd, DS_DIR, name);
      if (!existsSync(dir)) await mkdir(dir, { recursive: true });
      await writeFile(resolve(dir, "DESIGN.md"), parsed.content, "utf-8");
      sendJson(res, 200, { ok: true });
      return;
    }

    if (subpath === "/new" && req.method === "POST") {
      const body = await readBody(req);
      const { name, force } = JSON.parse(body) as { name?: string; force?: boolean };
      if (!name || !NAME_RE.test(name)) {
        return sendJson(res, 400, { ok: false, reason: "invalid name" });
      }
      await runDesignNew({ name, force: !!force, cwd });
      sendJson(res, 200, { ok: true, name });
      return;
    }

    if (subpath === "/add" && req.method === "POST") {
      const body = await readBody(req);
      const { slug, force } = JSON.parse(body) as { slug?: string; force?: boolean };
      if (!slug || !NAME_RE.test(slug)) {
        return sendJson(res, 400, { ok: false, reason: "invalid slug" });
      }
      await runDesignAdd({ slug, force: !!force, cwd });
      sendJson(res, 200, { ok: true, slug });
      return;
    }

    if (subpath === "/remove" && req.method === "POST") {
      const body = await readBody(req);
      const { name } = JSON.parse(body) as { name?: string };
      if (!name || !NAME_RE.test(name)) {
        return sendJson(res, 400, { ok: false, reason: "invalid name" });
      }
      const activeBefore = await readActive(cwd);
      await runDesignRemove({ name, cwd });
      if (activeBefore === name) await writeActive(cwd, null);
      sendJson(res, 200, { ok: true, name });
      return;
    }

    sendJson(res, 404, { ok: false, reason: "unknown route" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { ok: false, reason: msg });
  }
}
