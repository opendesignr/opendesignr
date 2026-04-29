import type { IncomingMessage, ServerResponse } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadConfig } from "../../config.js";
import { runAdd } from "../../commands/add.js";
import { TOKENS_SOURCE_REL } from "../../tokens/sync.js";
import { methodNotAllowed, readJsonBody, sendJson } from "../http.js";

interface RouteMount {
  use(
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  ): unknown;
}

export function installProjectDataRoutes(app: RouteMount, cwd: string): void {
  app.use("/__opendesignr/boards.json", async (_req, res) => {
    const cfg = await loadConfig(cwd);
    res.setHeader("Cache-Control", "no-store");
    // `videos` is additive — older clients that only destructure `boards`
    // still work. New overview uses both to reconcile the canvas in place
    // after a CLI edit (boardwright video add / add-scene / …).
    const videos = (cfg.videos ?? []).map((v) => ({
      name: v.name,
      width: v.width,
      height: v.height,
      duration: v.duration,
      fps: v.fps ?? 30,
      sceneCount: (v.scenes ?? []).length,
    }));
    sendJson(res, 200, { boards: cfg.boards, videos });
  });

  app.use("/__opendesignr/tokens-source.json", (req, res) =>
    handleTokensSource(req, res, cwd),
  );
  app.use("/__opendesignr/guides.json", (req, res) =>
    handleGuides(req, res, cwd),
  );
  app.use("/__opendesignr/components.json", (_req, res) =>
    handleComponents(res, cwd),
  );
  app.use("/api/boards", (req, res) => handleBoards(req, res, cwd));
}

async function handleBoards(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    methodNotAllowed(res, true);
    return;
  }
  try {
    const payload = await readJsonBody<{
      name?: string;
      width?: number;
      height?: number;
      from?: string;
    }>(req);
    if (!payload.name) {
      sendJson(res, 400, { ok: false, reason: "missing name" });
      return;
    }
    await runAdd({
      name: payload.name,
      width: payload.width,
      height: payload.height,
      from: payload.from,
      cwd,
    });
    sendJson(res, 200, { ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 400, { ok: false, reason: msg });
  }
}

async function handleTokensSource(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  const file = resolve(cwd, TOKENS_SOURCE_REL);
  if (req.method === "GET") {
    try {
      if (!existsSync(file)) {
        sendJson(res, 200, { tokens: {}, exists: false });
        return;
      }
      const raw = await readFile(file, "utf-8");
      sendJson(res, 200, { tokens: JSON.parse(raw), exists: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, { ok: false, reason: msg });
    }
    return;
  }
  if (req.method === "POST") {
    try {
      const payload = await readJsonBody<{ tokens?: unknown }>(req);
      if (!payload.tokens || typeof payload.tokens !== "object") {
        sendJson(res, 400, { ok: false, reason: "missing 'tokens' object" });
        return;
      }
      await mkdir(resolve(cwd, "tokens"), { recursive: true });
      await writeFile(file, JSON.stringify(payload.tokens, null, 2) + "\n", "utf-8");
      sendJson(res, 200, { ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendJson(res, 400, { ok: false, reason: msg });
    }
    return;
  }
  sendJson(res, 405, { ok: false, reason: "method not allowed" });
}

async function handleGuides(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  const file = resolve(cwd, ".boardwright/guides.json");
  if (req.method === "GET") {
    try {
      const raw = await readFile(file, "utf-8");
      const parsed = JSON.parse(raw);
      sendJson(res, 200, { guides: Array.isArray(parsed?.guides) ? parsed.guides : [] });
    } catch {
      sendJson(res, 200, { guides: [] });
    }
    return;
  }
  if (req.method === "POST") {
    try {
      const payload = await readJsonBody<{ guides?: unknown }>(req);
      const guides = cleanGuides(payload.guides);
      await mkdir(resolve(cwd, ".boardwright"), { recursive: true });
      await writeFile(file, JSON.stringify({ guides }, null, 2), "utf-8");
      sendJson(res, 200, { ok: true, guides });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendJson(res, 400, { ok: false, reason: msg });
    }
    return;
  }
  sendJson(res, 405, { ok: false, reason: "method not allowed" });
}

async function handleComponents(res: ServerResponse, cwd: string): Promise<void> {
  res.setHeader("Cache-Control", "no-store");
  try {
    const compDir = resolve(cwd, "components");
    let entries: string[] = [];
    try {
      entries = (await readdir(compDir)).filter((n) => n.endsWith(".jsx"));
    } catch {
      sendJson(res, 200, { components: [] });
      return;
    }
    const components: Array<{ name: string; file: string; snippet: string }> = [];
    for (const entry of entries) {
      const src = await readFile(resolve(compDir, entry), "utf-8");
      const name = inferComponentName(src);
      if (!name) continue;
      components.push({
        name,
        file: `components/${entry}`,
        snippet: `<${name} />`,
      });
    }
    sendJson(res, 200, { components });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { components: [], error: msg });
  }
}

function cleanGuides(raw: unknown): Array<{ axis: "x" | "y"; at: number }> {
  if (!Array.isArray(raw)) return [];
  const cleaned: Array<{ axis: "x" | "y"; at: number }> = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const guide = item as { axis?: unknown; at?: unknown };
    const axis = guide.axis === "x" || guide.axis === "y" ? guide.axis : null;
    const at = typeof guide.at === "number" && Number.isFinite(guide.at) ? guide.at : null;
    if (axis && at !== null) cleaned.push({ axis, at: Math.round(at) });
  }
  return cleaned;
}

function inferComponentName(src: string): string | null {
  const exported = src.match(/export\s+(?:default\s+)?function\s+([A-Z][A-Za-z0-9_]*)/);
  const assigned = src.match(/window\.([A-Z][A-Za-z0-9_]*)\s*=/);
  const declared = src.match(/function\s+([A-Z][A-Za-z0-9_]*)\s*\(/);
  return (exported && exported[1]) || (assigned && assigned[1]) || (declared && declared[1]) || null;
}
