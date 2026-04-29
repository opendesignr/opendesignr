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
  readElementAttr,
  removeElement,
  replaceElementText,
  setElementAttr,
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

type OpKind =
  | "remove"
  | "duplicate"
  | "read"
  | "paste"
  | "wrap"
  | "move"
  | "replace-text"
  | "insert"
  | "set-attr";

interface SourceOpPayload {
  board?: string;
  op?: OpKind;
  hint?: { text?: string; loc?: string };
  destHint?: { text?: string; loc?: string };
  position?: MovePosition;
  text?: string;
  snippet?: string;
  wrapperName?: string;
  attrName?: string;
  value?: string | boolean | number | null;
}

interface BulkOpPayload extends SourceOpPayload {
  ops?: SourceOpPayload[];
}

interface OpFileGroup {
  abs: string;
  rel: string;
  original: string;
  current: string;
  ops: Array<{ op: SourceOpPayload; index: number }>;
  hintText?: string;
}

interface PerOpResult {
  ok: boolean;
  reason?: string;
  file?: string;
}

export function installSourceMutationRoutes(
  app: RouteMount,
  cwd: string,
  history?: HistoryStore,
): void {
  app.use("/__opendesignr/patch-style", (req, res) =>
    handlePatchStyleRequest(req, res, cwd, history),
  );
  app.use("/__opendesignr/source-op", (req, res) =>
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
      const sorted = [...g.patches].sort(
        (a, b) => locSortValue(b.hint?.loc) - locSortValue(a.hint?.loc),
      );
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
    const payload = await readJsonBody<BulkOpPayload>(req);
    const isBulk = Array.isArray(payload.ops) && payload.ops.length > 0;
    const ops: SourceOpPayload[] = isBulk
      ? payload.ops!.map((o) => ({ ...o, board: o.board ?? payload.board }))
      : [payload as SourceOpPayload];

    if (!isBulk && (!payload.board || !payload.op)) {
      sendJson(res, 400, { ok: false, reason: "missing board or op" });
      return;
    }
    if (isBulk && ops.some((o) => !o.board || !o.op)) {
      sendJson(res, 400, { ok: false, reason: "every op needs board and op" });
      return;
    }

    // Read op shortcuts the bulk pipeline.
    if (!isBulk && payload.op === "read") {
      const cfg = await loadConfig(cwd);
      const board = findBoard(cfg, payload.board!);
      if (!board) {
        sendJson(res, 404, { ok: false, reason: `board "${payload.board}" not found` });
        return;
      }
      const target = resolveLocTarget(cwd, board.entry, payload.hint ?? {});
      const src = await readFile(target.abs, "utf-8");
      const rd = readElement(src, payload.hint ?? {});
      sendJson(res, 200, { ok: !!rd.snippet, snippet: rd.snippet, reason: rd.reason });
      return;
    }

    const cfg = await loadConfig(cwd);
    const fileGroups = new Map<string, OpFileGroup>();
    const indexedResults: PerOpResult[] = ops.map(() => ({ ok: false }));

    for (let i = 0; i < ops.length; i++) {
      const op = ops[i]!;
      const board = findBoard(cfg, op.board!);
      if (!board) {
        indexedResults[i] = { ok: false, reason: `board "${op.board}" not found` };
        continue;
      }
      const hint = op.hint ?? {};
      const srcTarget = resolveLocTarget(cwd, board.entry, hint);

      // Cross-file move/insert is unsupported (mirrors prior behavior).
      if (op.destHint && (op.op === "move" || op.op === "insert")) {
        const destTarget = resolveLocTarget(cwd, board.entry, op.destHint);
        if (destTarget.abs !== srcTarget.abs && op.destHint.loc) {
          indexedResults[i] = {
            ok: false,
            reason: `cross-file ${op.op} not supported (src ${srcTarget.rel} → dest ${destTarget.rel})`,
          };
          continue;
        }
      }

      let g = fileGroups.get(srcTarget.abs);
      if (!g) {
        const original = await readFile(srcTarget.abs, "utf-8");
        g = {
          abs: srcTarget.abs,
          rel: srcTarget.rel,
          original,
          current: original,
          ops: [],
        };
        fileGroups.set(srcTarget.abs, g);
      }
      if (!g.hintText && hint.text) g.hintText = hint.text;
      g.ops.push({ op, index: i });
    }

    // Within a file, apply ops by descending loc so earlier offsets remain
    // valid after later edits. Ops without a loc (text-only hints) sort last.
    for (const g of fileGroups.values()) {
      g.ops.sort((a, b) => locSortValue(b.op.hint?.loc) - locSortValue(a.op.hint?.loc));
      for (const entry of g.ops) {
        const op = entry.op;
        const hint = op.hint ?? {};

        // Lock check: refuse if target carries data-bw-locked, except when
        // the op itself is unlocking that attribute.
        const lockState = readElementAttr(g.current, hint, "data-bw-locked");
        if (lockState.present && !isOpUnlock(op)) {
          indexedResults[entry.index] = { ok: false, reason: "element is locked", file: g.rel };
          continue;
        }

        const result = runSourceOperation(g.current, hint, op);
        if (!result.changed) {
          indexedResults[entry.index] = {
            ok: false,
            reason: result.reason ?? "no change",
            file: g.rel,
          };
          continue;
        }
        g.current = result.patched;
        indexedResults[entry.index] = { ok: true, file: g.rel };
      }
    }

    const toWrite = [...fileGroups.values()].filter((g) => g.current !== g.original);
    for (const g of toWrite) {
      await writeWithHistory(g.abs, g.rel, g.current, history, "source-op", g.hintText);
    }

    if (!isBulk) {
      const r = indexedResults[0]!;
      sendJson(res, 200, r.ok ? { ok: true, file: r.file } : { ok: false, reason: r.reason });
      return;
    }
    sendJson(res, 200, {
      ok: indexedResults.every((r) => r.ok),
      results: indexedResults,
      files: toWrite.map((g) => g.rel),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    sendJson(res, 500, { ok: false, reason: msg });
  }
}

function isOpUnlock(op: SourceOpPayload): boolean {
  return (
    op.op === "set-attr" &&
    op.attrName === "data-bw-locked" &&
    (op.value === false || op.value === null)
  );
}

function locSortValue(loc: string | undefined): number {
  if (!loc) return -1;
  const m = loc.match(/:(\d+):(\d+)$/);
  if (!m) return -1;
  return Number(m[1]) * 10000 + Number(m[2]);
}

function normalizePatches(payload: PatchStylePayload): Patch[] {
  return Array.isArray(payload.patches) && payload.patches.length > 0
    ? payload.patches
    : [{ hint: payload.hint, styles: payload.styles, instanceKey: payload.instanceKey }];
}

function runSourceOperation(
  src: string,
  hint: { text?: string; loc?: string },
  payload: SourceOpPayload,
): OpResult {
  // The single-op endpoint shortcuts read because it returns a snippet
  // alongside ok. In a bulk batch a read would have nowhere to surface its
  // payload, so reject explicitly rather than fall through to "unknown op".
  if (payload.op === "read") return { patched: src, changed: false, reason: "read op not supported in bulk; use the single-op form" };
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
  if (payload.op === "set-attr") {
    if (!payload.attrName || typeof payload.attrName !== "string") {
      return { patched: src, changed: false, reason: "set-attr requires attrName" };
    }
    const v = payload.value === undefined ? null : payload.value;
    return setElementAttr(src, hint, payload.attrName, v);
  }
  return { patched: src, changed: false, reason: `unknown op "${String(payload.op)}"` };
}
