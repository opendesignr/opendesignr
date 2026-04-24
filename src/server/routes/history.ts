import type { IncomingMessage, ServerResponse } from "node:http";
import { methodNotAllowed, readJsonBody, sendJson } from "../http.js";
import type { HistoryStore } from "../history/store.js";

interface RouteMount {
  use(
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  ): unknown;
}

export interface HistoryRoutesDeps {
  store: HistoryStore;
  scheduleReload: (kind: "soft" | "boards" | "full", scope?: string) => void;
  classifyScopeForRel: (rel: string) => Promise<string | null>;
}

interface RevertPayload {
  rel?: string;
  ts?: number;
  seq?: number;
}

export function installHistoryRoutes(
  app: RouteMount,
  _cwd: string,
  deps: HistoryRoutesDeps,
): void {
  app.use("/__boardwright/history/list", async (req, res) => {
    if (req.method !== "GET") { methodNotAllowed(res, true); return; }
    try {
      const groups = await deps.store.listAll();
      sendJson(res, 200, { ok: true, groups });
    } catch (err) {
      sendJson(res, 500, { ok: false, reason: err instanceof Error ? err.message : String(err) });
    }
  });

  app.use("/__boardwright/history/file", async (req, res) => {
    if (req.method !== "GET") { methodNotAllowed(res, true); return; }
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const rel = url.searchParams.get("rel") ?? "";
      if (!rel) { sendJson(res, 400, { ok: false, reason: "missing rel" }); return; }
      const entries = await deps.store.listFile(rel);
      sendJson(res, 200, { ok: true, rel, entries });
    } catch (err) {
      sendJson(res, 500, { ok: false, reason: err instanceof Error ? err.message : String(err) });
    }
  });

  app.use("/__boardwright/history/snapshot", async (req, res) => {
    if (req.method !== "GET") { methodNotAllowed(res, true); return; }
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const rel = url.searchParams.get("rel") ?? "";
      const ts = Number(url.searchParams.get("ts"));
      const seq = Number(url.searchParams.get("seq"));
      if (!rel || !Number.isFinite(ts) || !Number.isFinite(seq)) {
        sendJson(res, 400, { ok: false, reason: "missing rel/ts/seq" });
        return;
      }
      const body = await deps.store.readSnapshot(rel, ts, seq);
      if (body === null) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("snapshot not found");
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(body);
    } catch (err) {
      sendJson(res, 500, { ok: false, reason: err instanceof Error ? err.message : String(err) });
    }
  });

  app.use("/__boardwright/history/revert", async (req, res) => {
    if (req.method !== "POST") { methodNotAllowed(res, true); return; }
    try {
      const payload = await readJsonBody<RevertPayload>(req);
      const rel = typeof payload.rel === "string" ? payload.rel : "";
      if (!rel) { sendJson(res, 400, { ok: false, reason: "missing rel" }); return; }
      const ts = typeof payload.ts === "number" ? payload.ts : undefined;
      const seq = typeof payload.seq === "number" ? payload.seq : undefined;
      const result = await deps.store.revert(rel, ts, seq);
      if (!result.ok) { sendJson(res, 200, result); return; }
      const scope = await deps.classifyScopeForRel(rel);
      deps.scheduleReload("soft", scope ?? undefined);
      console.log(
        `[bw] history revert rel=${rel} ts=${ts ?? "latest"} deleted=${result.deleted ?? false}`,
      );
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, { ok: false, reason: err instanceof Error ? err.message : String(err) });
    }
  });
}
