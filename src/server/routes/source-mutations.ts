import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { findBoard, loadConfig } from "../../config.js";
import { methodNotAllowed, readJsonBody, sendJson } from "../http.js";
import { resolveLocTarget } from "../source-target.js";
import { patchInlineStyle, patchInlineStyleForKey } from "../style-patch.js";
import type { HistoryStore } from "../history/store.js";
import {
  duplicateElement,
  insertElement,
  moveElement,
  pasteElement,
  readElement,
  removeElement,
  replaceElementText,
  wrapElement,
  type MovePosition,
  type OpResult,
} from "../source-ops.js";

interface RouteMount {
  use(
    path: string,
    handler: (req: IncomingMessage, res: ServerResponse) => Promise<void> | void,
  ): unknown;
}

interface PatchStylePayload {
  board?: string;
  hint?: Patch["hint"];
  styles?: Record<string, string>;
  instanceKey?: string | number;
  patches?: Patch[];
}

interface Patch {
  hint?: { text?: string; loc?: string };
  styles?: Record<string, string>;
  instanceKey?: string | number;
}

interface FileGroup {
  abs: string;
  rel: string;
  original: string;
  current: string;
  patches: Patch[];
}

interface SourceOpPayload {
  board?: string;
  op?: "remove" | "duplicate" | "read" | "paste" | "wrap" | "move" | "replace-text" | "insert";
  hint?: { text?: string; loc?: string };
  destHint?: { text?: string; loc?: string };
  position?: MovePosition;
  text?: string;
  snippet?: string;
  wrapperName?: string;
}

export function installSourceMutationRoutes(
  app: RouteMount,
  cwd: string,
  history?: HistoryStore,
): void {
  app.use("/__boardwright/patch-style", (req, res) =>
    handlePatchStyleRequest(req, res, cwd, history),
  );
  app.use("/__boardwright/source-op", (req, res) =>
    handleSourceOpRequest(req, res, cwd, history),
  );
}

async function writeWithHistory(
  abs: string,
  rel: string,
  content: string,
  history: HistoryStore | undefined,
  source: "drag" | "source-op",
  hintText?: string,
): Promise<void> {
  if (history) {
    await history.snapshotBeforeWrite({ abs, source, hintText });
  }
  await writeFile(abs, content, "utf-8");
  if (history) {
    await history.pruneFile(rel);
  }
}

export async function handlePatchStyleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
  history?: HistoryStore,
): Promise<void> {
  if (req.method !== "POST") {
    methodNotAllowed(res);
    return;
  }
  try {
    const payload = await readJsonBody<PatchStylePayload>(req);
    if (!payload.board) {
      sendJson(res, 400, { ok: false, reason: "missing board" });
      return;
    }
    const cfg = await loadConfig(cwd);
    const board = findBoard(cfg, payload.board);
    if (!board) {
      sendJson(res, 404, { ok: false, reason: `board "${payload.board}" not found` });
      return;
    }

    const patches = normalizePatches(payload);
    if (!patches.every((p) => p && p.styles)) {
      sendJson(res, 400, { ok: false, reason: "every patch needs styles" });
      return;
    }
    console.log(
      `[bw] patch-style board=${payload.board} patches=${patches.length}`,
      patches.map((p) => ({
        hint: p.hint,
        instanceKey: p.instanceKey,
        styles: p.styles,
      })),
    );

    const groups = new Map<string, FileGroup>();
    for (const p of patches) {
      const tgt = resolveLocTarget(cwd, board.entry, p.hint);
      let g = groups.get(tgt.abs);
      if (!g) {
        const original = await readFile(tgt.abs, "utf-8");
        g = { abs: tgt.abs, rel: tgt.rel, original, current: original, patches: [] };
        groups.set(tgt.abs, g);
      }
      g.patches.push(p);
    }

    const applied: Array<{
      ok: boolean;
      reason?: string;
      hint: Patch["hint"];
      file: string;
    }> = [];
    for (const g of groups.values()) {
      const sorted = [...g.patches].sort((a, b) => sortKey(b) - sortKey(a));
      for (const p of sorted) {
        const result = p.instanceKey !== undefined && p.instanceKey !== null && p.instanceKey !== ""
          ? patchInlineStyleForKey(g.current, p.hint ?? {}, p.styles ?? {}, p.instanceKey)
          : patchInlineStyle(g.current, p.hint ?? {}, p.styles ?? {});
        applied.push({
          ok: result.changed,
          reason: result.reason,
          hint: p.hint,
          file: g.rel,
        });
        if (!result.changed) {
          console.log(`[bw] patch-style NO-CHANGE ${g.rel}: ${result.reason}`);
          sendJson(res, 200, {
            ok: false,
            reason: result.reason ?? "no change",
            file: g.rel,
            applied,
          });
          return;
        }
        g.current = result.patched;
      }
    }

    const toWrite = [...groups.values()].filter((g) => g.current !== g.original);
    if (toWrite.length === 0) {
      console.log("[bw] patch-style: no effective change");
      sendJson(res, 200, { ok: false, reason: "no effective change" });
      return;
    }
    const firstHintText = patches.find((p) => p.hint?.text)?.hint?.text;
    for (const g of toWrite) {
      await writeWithHistory(g.abs, g.rel, g.current, history, "drag", firstHintText);
      console.log(`[bw] patch-style wrote ${g.rel} (${g.current.length} bytes)`);
    }
    sendJson(res, 200, {
      ok: true,
      files: toWrite.map((g) => g.rel),
      file: toWrite[0].rel,
      count: patches.length,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { ok: false, reason: msg });
  }
}

export async function handleSourceOpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  cwd: string,
  history?: HistoryStore,
): Promise<void> {
  if (req.method !== "POST") {
    methodNotAllowed(res);
    return;
  }
  try {
    const payload = await readJsonBody<SourceOpPayload>(req);
    if (!payload.board || !payload.op) {
      sendJson(res, 400, { ok: false, reason: "missing board or op" });
      return;
    }
    const cfg = await loadConfig(cwd);
    const board = findBoard(cfg, payload.board);
    if (!board) {
      sendJson(res, 404, { ok: false, reason: `board "${payload.board}" not found` });
      return;
    }

    const hint = payload.hint ?? {};
    const srcTarget = resolveLocTarget(cwd, board.entry, hint);
    if (payload.destHint) {
      const destTarget = resolveLocTarget(cwd, board.entry, payload.destHint);
      if (
        (payload.op === "move" || payload.op === "insert") &&
        destTarget.abs !== srcTarget.abs &&
        payload.destHint.loc
      ) {
        sendJson(res, 400, {
          ok: false,
          reason: `cross-file ${payload.op} not supported (src ${srcTarget.rel} → dest ${destTarget.rel})`,
        });
        return;
      }
    }
    const src = await readFile(srcTarget.abs, "utf-8");

    if (payload.op === "read") {
      const rd = readElement(src, hint);
      sendJson(res, 200, { ok: !!rd.snippet, snippet: rd.snippet, reason: rd.reason });
      return;
    }

    const result = runSourceOperation(src, hint, payload);
    if (!result.changed) {
      sendJson(res, 200, { ok: false, reason: result.reason ?? "no change" });
      return;
    }
    await writeWithHistory(
      srcTarget.abs,
      srcTarget.rel,
      result.patched,
      history,
      "source-op",
      hint.text,
    );
    sendJson(res, 200, { ok: true, file: srcTarget.rel });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { ok: false, reason: msg });
  }
}

function normalizePatches(payload: PatchStylePayload): Patch[] {
  return Array.isArray(payload.patches) && payload.patches.length > 0
    ? payload.patches
    : [{ hint: payload.hint, styles: payload.styles, instanceKey: payload.instanceKey }];
}

function sortKey(p: Patch): number {
  const loc = p.hint?.loc;
  if (!loc) return -1;
  const m = loc.match(/:(\d+):(\d+)$/);
  if (!m) return -1;
  return Number(m[1]) * 10000 + Number(m[2]);
}

function runSourceOperation(
  src: string,
  hint: { text?: string; loc?: string },
  payload: SourceOpPayload,
): OpResult {
  if (payload.op === "remove") return removeElement(src, hint);
  if (payload.op === "duplicate") return duplicateElement(src, hint);
  if (payload.op === "paste") return pasteElement(src, hint, payload.snippet ?? "");
  if (payload.op === "wrap") return wrapElement(src, hint, payload.wrapperName ?? "Box");
  if (payload.op === "move") {
    if (!payload.destHint || !payload.position) {
      return { patched: src, changed: false, reason: "move requires destHint and position" };
    }
    return moveElement(src, hint, payload.destHint, payload.position);
  }
  if (payload.op === "replace-text") {
    if (typeof payload.text !== "string") {
      return { patched: src, changed: false, reason: "replace-text requires text" };
    }
    return replaceElementText(src, hint, payload.text);
  }
  if (payload.op === "insert") {
    if (!payload.destHint || !payload.position) {
      return { patched: src, changed: false, reason: "insert requires destHint and position" };
    }
    if (typeof payload.snippet !== "string" || payload.snippet.trim().length === 0) {
      return { patched: src, changed: false, reason: "insert requires snippet" };
    }
    return insertElement(src, payload.destHint, payload.position, payload.snippet);
  }
  return { patched: src, changed: false, reason: `unknown op "${String(payload.op)}"` };
}
