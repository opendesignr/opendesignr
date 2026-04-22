import type { IncomingMessage, ServerResponse } from "node:http";
import { runImport } from "../../commands/import.js";
import { runExport } from "../../export/pipeline.js";
import {
  filterExportFormats,
  parseExportMotionAt,
  parseFigmaMode,
  parsePositiveIntOption,
  parseReactStyle,
  parseResponsiveMode,
} from "../../export/options.js";
import { methodNotAllowed, readJsonBody, sendJson } from "../http.js";

interface RouteMount {
  use(
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  ): unknown;
}

interface ImportExportRouteOptions {
  cwd: string;
  host: string;
  getBoundPort: () => number;
}

interface ImportPayload {
  url?: string;
  name?: string;
  width?: number;
  height?: number;
  waitSelector?: string;
  waitMs?: number;
  force?: boolean;
  assets?: boolean;
  dismissPopups?: boolean;
}

interface ExportPayload {
  board?: string;
  formats?: string[];
  target?: string;
  scale?: number;
  reactStyle?: string;
  figmaMode?: string;
  responsive?: string;
  motionAt?: string | number;
  motionDuration?: number;
  motionFps?: number;
  out?: string;
  allBoards?: boolean;
  stream?: boolean;
}

export function installImportExportRoutes(
  app: RouteMount,
  opts: ImportExportRouteOptions,
): void {
  app.use("/api/import", (req, res) => handleImport(req, res, opts.cwd));
  app.use("/api/export", (req, res) => handleExport(req, res, opts));
}

async function handleImport(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
): Promise<void> {
  if (req.method !== "POST") {
    methodNotAllowed(res);
    return;
  }
  try {
    const payload = await readJsonBody<ImportPayload>(req);
    if (!payload.url || typeof payload.url !== "string") {
      sendJson(res, 400, { ok: false, error: "missing url" });
      return;
    }
    if (payload.url.length > 2048) {
      sendJson(res, 400, { ok: false, error: "url too long" });
      return;
    }
    const result = await runImport({
      url: payload.url,
      name: payload.name,
      width: payload.width ?? 1440,
      height: payload.height,
      wait: payload.waitSelector,
      waitMs: payload.waitMs ?? 2000,
      force: payload.force ?? false,
      assets: payload.assets !== false,
      dismissPopups: payload.dismissPopups !== false,
      maxNodes: 15000,
      cwd,
    });
    sendJson(res, 200, { ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { ok: false, error: msg });
  }
}

async function handleExport(
  req: IncomingMessage,
  res: ServerResponse,
  opts: ImportExportRouteOptions,
): Promise<void> {
  if (req.method !== "POST") {
    methodNotAllowed(res);
    return;
  }
  try {
    const payload = await readJsonBody<ExportPayload>(req);
    const formats = filterExportFormats(payload.formats, ["zip"]);
    if (formats.length === 0) {
      sendJson(res, 400, { ok: false, error: "no valid formats supplied" });
      return;
    }
    const hostHeader = req.headers.host ?? `${opts.host}:${opts.getBoundPort()}`;
    const commonOpts = {
      cwd: opts.cwd,
      board: payload.board,
      allBoards: payload.allBoards,
      formats,
      out: payload.out,
      scale: payload.scale ?? 1,
      port: 0,
      target: payload.target,
      reactStyle: parseReactStyle(payload.reactStyle),
      figmaMode: parseFigmaMode(payload.figmaMode),
      responsive: parseResponsiveMode(payload.responsive),
      motionAt: parseExportMotionAt(payload.motionAt),
      motionDuration: parsePositiveIntOption("motion-duration", payload.motionDuration, { min: 1, max: 60_000 }),
      motionFps: parsePositiveIntOption("motion-fps", payload.motionFps, { min: 1, max: 60 }),
      reuseServerUrl: `http://${hostHeader}`,
    };

    if (payload.stream) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      const send = (obj: unknown): void => {
        res.write(`data: ${JSON.stringify(obj)}\n\n`);
      };
      try {
        await runExport({
          ...commonOpts,
          onProgress: (event) => send(event),
        });
        res.end();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        send({ kind: "error", message: msg });
        res.end();
      }
      return;
    }

    const results = await runExport(commonOpts);
    sendJson(res, 200, { ok: true, results });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { ok: false, error: msg });
  }
}
