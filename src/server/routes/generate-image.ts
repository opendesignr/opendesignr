import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { findBoard, loadConfig } from "../../config.js";
import { readJsonBody, sendJson } from "../http.js";
import { resolveLocTarget } from "../source-target.js";
import { patchInlineStyle, patchInlineStyleForKey } from "../style-patch.js";
import { replaceElementChildren } from "../source-ops.js";
import { generateImage } from "../image-gen.js";
import { getCurrentSelection } from "./selection-proposals.js";

export type GenerateImageTarget =
  | { kind: "selection" }
  | { kind: "loc"; board: string; loc: string }
  | { kind: "text"; board: string; text: string };

export interface GenerateImagePayload {
  target?: GenerateImageTarget;
  prompt: string;
  placement?: "background" | "content";
  width?: number;
  height?: number;
  seed?: number;
  steps?: 1 | 2 | 3 | 4;
  assetName?: string;
}

function normalizeTarget(raw: unknown): GenerateImageTarget | { error: string } {
  if (raw == null) return { kind: "selection" };
  if (typeof raw !== "object") return { error: "target must be an object" };
  const t = raw as Record<string, unknown>;
  const kind = t.kind;
  if (kind === "selection") return { kind: "selection" };
  if (kind === "loc") {
    if (typeof t.board !== "string" || typeof t.loc !== "string") {
      return { error: "target.loc requires { board, loc }" };
    }
    return { kind: "loc", board: t.board, loc: t.loc };
  }
  if (kind === "text") {
    if (typeof t.board !== "string" || typeof t.text !== "string") {
      return { error: "target.text requires { board, text }" };
    }
    return { kind: "text", board: t.board, text: t.text };
  }
  return { error: `target.kind must be 'selection' | 'loc' | 'text' (got ${JSON.stringify(kind)})` };
}

export async function handleGenerateImageRequest(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
  broadcast: (event: string, data?: string) => void,
): Promise<void> {
  let body: GenerateImagePayload;
  try {
    body = await readJsonBody<GenerateImagePayload>(req);
  } catch (err) {
    sendJson(res, 400, { ok: false, reason: err instanceof Error ? err.message : "invalid body" });
    return;
  }

  if (!body || typeof body !== "object") {
    sendJson(res, 400, { ok: false, reason: "request body must be a JSON object" });
    return;
  }
  if (!body.prompt || typeof body.prompt !== "string") {
    sendJson(res, 400, { ok: false, reason: "prompt is required" });
    return;
  }

  const placement = body.placement ?? "background";
  if (placement !== "background" && placement !== "content") {
    sendJson(res, 400, { ok: false, reason: "placement must be 'background' or 'content'" });
    return;
  }

  const targetResult = normalizeTarget(body.target);
  if ("error" in targetResult) {
    sendJson(res, 400, { ok: false, reason: targetResult.error });
    return;
  }
  const target_ = targetResult;

  let boardName: string;
  let hint: { text?: string; loc?: string } = {};
  let instanceKey: string | number | undefined;

  if (target_.kind === "selection") {
    const sel = getCurrentSelection();
    if (!sel.board || sel.items.length === 0) {
      sendJson(res, 400, { ok: false, reason: "no current selection — select an element on the board first, or pass target:{kind:'loc'|'text',...}" });
      return;
    }
    boardName = sel.board;
    const first = sel.items[0];
    if (first?.saveHint) {
      if (first.saveHint.loc) hint.loc = first.saveHint.loc;
      else if (first.saveHint.text) hint.text = first.saveHint.text;
    } else {
      if (first?.loc) hint.loc = first.loc;
      else if (first?.text) hint.text = first.text;
    }
    if (first?.overrideInstance && first.instanceKey != null) {
      instanceKey = first.instanceKey;
    }
  } else if (target_.kind === "loc") {
    boardName = target_.board;
    hint.loc = target_.loc;
  } else {
    boardName = target_.board;
    hint.text = target_.text;
  }

  const cfg = await loadConfig(cwd);
  const board = findBoard(cfg, boardName);
  if (!board) {
    sendJson(res, 404, { ok: false, reason: `board "${boardName}" not found` });
    return;
  }

  const resolved = resolveLocTarget(cwd, board.entry, hint);
  const src = await readFile(resolved.abs, "utf-8");

  let asset;
  try {
    asset = await generateImage(
      {
        prompt: body.prompt,
        width: body.width,
        height: body.height,
        seed: body.seed,
        steps: body.steps,
        assetName: body.assetName,
      },
      cwd,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[generate-image] generation failed: ${msg}\n`);
    sendJson(res, 502, { ok: false, reason: msg });
    return;
  }

  let patchResult: { patched: string; changed: boolean; reason?: string };
  if (placement === "background") {
    const styles: Record<string, string> = {
      backgroundImage: `url(${asset.url})`,
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundRepeat: "no-repeat",
    };
    if (instanceKey !== undefined && instanceKey !== null && instanceKey !== "") {
      patchResult = patchInlineStyleForKey(src, hint, styles, instanceKey);
    } else {
      patchResult = patchInlineStyle(src, hint, styles);
    }
  } else {
    patchResult = replaceElementChildren(src, hint, asset.url, body.prompt.slice(0, 60));
  }

  if (!patchResult.changed) {
    sendJson(res, 400, {
      ok: false,
      reason: patchResult.reason ?? "patch failed",
      asset: { url: asset.url, path: asset.path, name: asset.name, size: asset.size, mime: asset.mime },
    });
    return;
  }

  await writeFile(resolved.abs, patchResult.patched, "utf-8");

  broadcast("asset-refresh", JSON.stringify({ path: asset.path, url: asset.url }));

  sendJson(res, 200, {
    ok: true,
    asset: {
      url: asset.url,
      path: asset.path,
      name: asset.name,
      size: asset.size,
      mime: asset.mime,
    },
    files: [resolved.rel],
  });
}
