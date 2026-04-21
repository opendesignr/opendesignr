import connect from "connect";
import serveStatic from "serve-static";
import chokidar from "chokidar";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, sep as pathSep } from "node:path";
import { loadConfig, findBoard, type BoardwrightConfig } from "../config.js";
import {
  syncTokens,
  hasTokensSource,
  TOKENS_SOURCE_REL,
} from "../tokens/sync.js";
import { renderOverviewHtml } from "./overview.js";
import { CHAT_UI_SCRIPT } from "./chat-ui.js";
import { ASSETS_UI_SCRIPT } from "./assets-ui.js";
import {
  handleChatAbortRequest,
  handleChatAttachRequest,
  handleChatProviderRequest,
  handleChatRequest,
} from "./chat.js";
import { selectProvider, type ProviderId } from "./providers/index.js";
import { ensureAgentsMd } from "./agents-md.js";
import { handleUploadRequest } from "./upload.js";
import {
  handleAssetsDelete,
  handleAssetsList,
  handleAssetsRename,
} from "./assets.js";
import { handleDesignApi } from "./design-api.js";
import { DESIGN_UI_SCRIPT } from "./design-ui.js";
import { UI_TOKENS_CSS, UI_FONT_HEAD } from "./ui-tokens.js";
import { patchInlineStyle, patchInlineStyleForKey } from "./style-patch.js";
import { parseLoc } from "./loc-index.js";

// Given an optional hint with a `loc` stamp, pick the source file the patch
// should land in: if the loc's file is something other than the board entry
// (typically `components/*.jsx` for elements rendered from a component), the
// edit must go to THAT file, not the board's entry. Falls back to the board
// entry whenever the loc is missing, malformed, or escapes the project root.
function resolveLocTarget(
  projectRoot: string,
  boardEntryRel: string,
  hint: { loc?: string } | undefined,
): { abs: string; rel: string } {
  const boardAbs = resolve(projectRoot, boardEntryRel);
  if (hint?.loc) {
    const parsed = parseLoc(hint.loc);
    if (parsed && parsed.file) {
      const candAbs = resolve(projectRoot, parsed.file);
      const rootAbs = resolve(projectRoot);
      // Path-traversal guard: candidate must stay inside the project.
      if (candAbs === rootAbs || candAbs.startsWith(rootAbs + pathSep)) {
        return { abs: candAbs, rel: parsed.file };
      }
    }
  }
  return { abs: boardAbs, rel: boardEntryRel };
}
import {
  duplicateElement,
  insertElement,
  moveElement,
  pasteElement,
  readElement,
  removeElement,
  replaceElementText,
  wrapElement,
} from "./source-ops.js";
import type { MovePosition } from "./source-ops.js";
import { BW_RUNTIME_SCRIPT } from "./bw-runtime.js";

interface SseClient {
  id: number;
  res: ServerResponse;
}

export interface DevServer {
  url: string;
  close: () => Promise<void>;
}

// Soft reload: on a file change, re-render only the #root element (the board)
// by discarding the DOM container and replaying every user script (tokens.js
// + .jsx files, Babel-transpiled on the fly). This keeps the chat drawer and
// comment pins intact — only the canvas itself changes. Falls back to a full
// `location.reload()` if anything goes wrong.
const RELOAD_SCRIPT = `
(function () {
  var debounce = null;
  var busy = false;

  function isUserScript(src) {
    if (!src) return false;
    if (src.indexOf('http://') === 0) return false;
    if (src.indexOf('https://') === 0) return false;
    if (src.indexOf('//') === 0) return false;
    if (src.indexOf('/__boardwright/') === 0) return false;
    return true;  // tokens.js, components/*.jsx, boards/*.jsx
  }

  async function softReload() {
    if (busy) return;
    busy = true;
    try {
      var oldRoot = document.getElementById('root');
      if (!oldRoot) { window.location.reload(); return; }

      // Replace #root with a fresh clone — drops any React fibers the old
      // createRoot() attached to the container. React will GC internally.
      var newRoot = oldRoot.cloneNode(false);
      oldRoot.parentNode.replaceChild(newRoot, oldRoot);

      // Collect scripts in declaration order so we re-run them in the same
      // order the initial page load did.
      var scripts = [];
      var all = document.getElementsByTagName('script');
      for (var i = 0; i < all.length; i++) {
        var src = all[i].getAttribute('src');
        if (isUserScript(src)) scripts.push(all[i]);
      }

      for (var j = 0; j < scripts.length; j++) {
        var s = scripts[j];
        var src2 = s.getAttribute('src');
        var isJsx = s.type === 'text/bw-jsx' || s.type === 'text/babel';
        var resp = await fetch(src2 + '?t=' + Date.now(), { cache: 'no-store' });
        if (!resp.ok) throw new Error('fetch ' + src2 + ' → ' + resp.status);
        var code = await resp.text();
        if (isJsx && window.__bw && window.__bw.transform) {
          try {
            code = window.__bw.transform(code, src2);
          } catch (transformErr) {
            console.warn('[boardwright] bw transform failed for ' + src2, transformErr);
            throw transformErr;
          }
        } else if (isJsx && window.Babel) {
          // Fallback when bw-runtime hasn't loaded (shouldn't happen, but
          // don't crash soft-reload on a race).
          try {
            code = window.Babel.transform(code, { presets: ['react'] }).code;
          } catch (transformErr) {
            console.warn('[boardwright] babel transform failed for ' + src2, transformErr);
            throw transformErr;
          }
        }
        // Execute via a fresh <script> element. Wrap in an IIFE so top-level
        // const/let declarations (e.g. \`const Box = ...\` in primitives.jsx)
        // don't collide with the global-scope ones created on first page load.
        // Window assignments (window.Box = Box) still propagate out — those
        // are how boards consume components across scripts.
        var scriptEl = document.createElement('script');
        scriptEl.textContent = '(function(){\\n' + code + '\\n})();';
        scriptEl.setAttribute('data-bw-src', src2);
        try {
          document.body.appendChild(scriptEl);
        } catch (evalErr) {
          console.warn('[boardwright] eval failed for ' + src2, evalErr);
          throw evalErr;
        } finally {
          if (scriptEl.parentNode) scriptEl.parentNode.removeChild(scriptEl);
        }
      }
      console.log('[boardwright] soft-reload ok (' + scripts.length + ' scripts)');

      // Fire a custom event so other in-page listeners (future extensions)
      // can observe soft reloads without polling.
      window.dispatchEvent(new CustomEvent('boardwright:softreload'));
    } catch (e) {
      console.warn('[boardwright] soft-reload failed, doing full reload:', e);
      window.location.reload();
    } finally {
      busy = false;
    }
  }

  function schedule() {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(softReload, 60);
  }

  function boardName() {
    try {
      var m = document.querySelector('meta[name="boardwright:board"]');
      return m ? m.getAttribute('content') || '' : '';
    } catch (_) { return ''; }
  }

  function postControlsUp() {
    try {
      window.parent.postMessage({
        __bw: 1,
        kind: 'controls',
        board: boardName(),
        declaration: window.BOARD_CONTROLS || null,
        values: window.BOARD_PARAMS || {},
      }, '*');
    } catch (_) {}
  }

  var isEmbedded = window.top !== window;
  if (isEmbedded) {
    // After the board mounts (or remounts), re-announce controls to the parent.
    window.addEventListener('boardwright:softreload', function () {
      setTimeout(postControlsUp, 10);
    });
    // Embedded in the overview — the parent holds the single EventSource
    // and forwards events via postMessage. Avoid opening our own SSE here
    // because HTTP/1.1 caps 6 concurrent connections per origin, and every
    // extra SSE (one per iframe) eats a slot until new requests queue.
    window.addEventListener('message', function (ev) {
      var d = ev && ev.data;
      if (!d || typeof d !== 'object' || d.__bw !== 1) return;
      if (d.kind === 'reload') schedule();
      else if (d.kind === 'full-reload') {
        console.log('[boardwright] full reload (forwarded from parent)');
        window.location.reload();
      } else if (d.kind === 'get-controls') {
        postControlsUp();
      } else if (d.kind === 'set-params') {
        // Merge new values into BOARD_PARAMS, mirror into URL for debugging,
        // then soft-reload so the board re-reads them on next eval.
        var cur = window.BOARD_PARAMS || {};
        var next = Object.assign({}, cur, d.values || {});
        window.BOARD_PARAMS = next;
        try {
          var u = new URL(location.href);
          for (var k in d.values) {
            var v = d.values[k];
            if (v === null || v === undefined || v === '') u.searchParams.delete(k);
            else u.searchParams.set(k, String(v));
          }
          history.replaceState(null, '', u.toString());
        } catch (_) {}
        schedule();
      }
    });
    // Initial announce once DOM + board script have a chance to run.
    setTimeout(postControlsUp, 200);
    return;
  }
  try {
    var es = new EventSource('/__boardwright/events');
    es.addEventListener('reload', schedule);
    es.addEventListener('full-reload', function () {
      console.log('[boardwright] full reload (config / canvas changed)');
      window.location.reload();
    });
    es.onerror = function () { /* auto-reconnect by EventSource */ };
  } catch (e) { console.warn('[boardwright] live-reload unavailable', e); }
})();
`;

export async function startDevServer(options: {
  cwd: string;
  port: number;
  host: string;
  providerId?: ProviderId;
}): Promise<DevServer> {
  const { cwd, port, host } = options;
  const providerId: ProviderId = options.providerId ?? "claude";
  const provider = selectProvider(providerId);
  // Note: cfg is re-loaded per-request (not cached) so edits to
  // boardwright.config.js are picked up live. Touch once here to validate
  // the config exists before we start listening.
  await loadConfig(cwd);

  // Codex reads project guidance from AGENTS.md (root). Generate it from
  // MAIN_SYSTEM_APPEND + the canvas's installed SKILL.md files so the same
  // skills surface to both backends.
  if (providerId === "codex") {
    try {
      await ensureAgentsMd(cwd);
    } catch (err) {
      console.warn(
        "[dev-server] AGENTS.md generation failed:",
        err instanceof Error ? err.message : err,
      );
    }
  }
  console.log(`[dev-server] provider=${provider.displayName} (${provider.id})`);

  const app = connect();
  const clients = new Map<number, SseClient>();
  let nextClientId = 1;

  app.use("/__boardwright/events", (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    res.write(": connected\n\n");
    const id = nextClientId++;
    clients.set(id, { id, res });
    req.on("close", () => {
      clients.delete(id);
    });
  });

  const noCacheJs = (res: ServerResponse) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, max-age=0",
    );
    res.setHeader("Pragma", "no-cache");
  };
  app.use("/__boardwright/reload.js", (_req, res) => {
    noCacheJs(res);
    res.end(RELOAD_SCRIPT);
  });
  app.use("/__boardwright/bw-runtime.js", (_req, res) => {
    noCacheJs(res);
    res.end(BW_RUNTIME_SCRIPT);
  });
  app.use("/__boardwright/design-ui.js", (_req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(DESIGN_UI_SCRIPT);
  });

  app.use("/__boardwright/ui-tokens.css", (_req, res) => {
    res.setHeader("Content-Type", "text/css; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(UI_TOKENS_CSS);
  });

  app.use("/__boardwright/ds/", async (req, res) => {
    const url = req.url ?? "/";
    const pathOnly = url.split("?")[0] ?? "/";
    // connect strips the mount prefix, so `pathOnly` here is `/index`, `/file`, etc.
    await handleDesignApi(req, res, cwd, pathOnly);
  });

  app.use("/__boardwright/chat-ui.js", (_req, res) => {
    noCacheJs(res);
    res.end(CHAT_UI_SCRIPT);
  });

  app.use("/__boardwright/assets-ui.js", (_req, res) => {
    noCacheJs(res);
    res.end(ASSETS_UI_SCRIPT);
  });

  // connect matches by prefix — register the more specific paths first so the
  // /__boardwright/assets list/mutation routes don't shadow /assets.json or
  // /assets/rename. Order here is load-bearing.
  app.use("/__boardwright/assets.json", async (req, res) => {
    try {
      await handleAssetsList(req, res, { cwd });
    } catch (err) {
      console.warn("[assets.json] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/__boardwright/assets/rename", async (req, res) => {
    try {
      await handleAssetsRename(req, res, { cwd });
    } catch (err) {
      console.warn("[assets/rename] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/__boardwright/assets", async (req, res) => {
    try {
      await handleAssetsDelete(req, res, { cwd });
    } catch (err) {
      console.warn("[assets] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });

  app.use("/api/upload", async (req, res) => {
    console.log(`[api/upload] ${req.method} received`);
    try {
      await handleUploadRequest(req, res, { cwd });
    } catch (err) {
      console.warn("[api/upload] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });

  // Chat endpoint proxies user messages through @anthropic-ai/claude-agent-sdk,
  // which reuses the Claude Code session (subscription auth). No API key needed.
  //
  // /api/chat/attach is registered BEFORE /api/chat because connect mounts by
  // prefix: a request to /api/chat/attach would otherwise match /api/chat's
  // handler first. Registering the longer prefix first makes routing exact.
  app.use("/api/chat/abort", async (req, res) => {
    console.log(`[api/chat/abort] ${req.method} received`);
    try {
      await handleChatAbortRequest(req, res);
    } catch (err) {
      console.warn("[api/chat/abort] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/api/chat/attach", async (req, res) => {
    console.log(`[api/chat/attach] ${req.method} received`);
    try {
      await handleChatAttachRequest(req, res);
    } catch (err) {
      console.warn("[api/chat/attach] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/api/chat/provider", (req, res) => {
    try {
      handleChatProviderRequest(req, res, { cwd, provider });
    } catch (err) {
      console.warn("[api/chat/provider] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/api/chat", async (req, res) => {
    console.log(`[api/chat] ${req.method} received`);
    try {
      await handleChatRequest(req, res, { cwd, provider });
    } catch (err) {
      console.warn("[api/chat] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });

  app.use("/__boardwright/patch-style", async (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end("method not allowed");
      return;
    }
    try {
      const body = await new Promise<string>((resolve, reject) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => resolve(s));
        req.on("error", reject);
      });
      // Accept either legacy single-element shape or a batch of patches.
      // Batch is used for multi-select edits so the whole selection is
      // committed atomically (or rejected atomically) — one undo covers
      // the whole thing, and the filesystem never holds a partial state.
      interface Patch {
        hint?: { text?: string; loc?: string };
        styles?: Record<string, string>;
        // When present, the server writes a per-key conditional spread into
        // the style object so only the rendered copy matching this key is
        // affected. Used for .map / iteration cases where a single JSX is
        // rendered multiple times.
        instanceKey?: string | number;
      }
      const payload = JSON.parse(body) as {
        board?: string;
        hint?: { text?: string; loc?: string };
        styles?: Record<string, string>;
        instanceKey?: string | number;
        patches?: Patch[];
      };
      if (!payload.board) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: "missing board" }));
        return;
      }
      const cfg = await loadConfig(cwd);
      const board = findBoard(cfg, payload.board);
      if (!board) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: `board "${payload.board}" not found` }));
        return;
      }

      const patches: Patch[] = Array.isArray(payload.patches) && payload.patches.length > 0
        ? payload.patches
        : [{ hint: payload.hint, styles: payload.styles, instanceKey: payload.instanceKey }];
      if (!patches.every((p) => p && p.styles)) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: "every patch needs styles" }));
        return;
      }

      // Each patch's loc may point at a different source file (e.g. the
      // element rendered by a `<Button>` component lives in components/
      // button.jsx, not boards/<name>.jsx). Group by target file first, read
      // each file once, then apply that file's patches in reverse loc order
      // so earlier offsets stay valid. The whole batch is atomic across files
      // — one failure in any file aborts the write of all files.
      function sortKey(p: Patch): number {
        const loc = p.hint?.loc;
        if (!loc) return -1;
        const m = loc.match(/:(\d+):(\d+)$/);
        if (!m) return -1;
        return Number(m[1]) * 10000 + Number(m[2]);
      }

      interface FileGroup {
        abs: string;
        rel: string;
        original: string;
        current: string;
        patches: Patch[];
      }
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
            // Atomic: any failure aborts the whole cross-file batch.
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({
              ok: false,
              reason: result.reason ?? "no change",
              file: g.rel,
              applied,
            }));
            return;
          }
          g.current = result.patched;
        }
      }

      // Gather groups that actually changed.
      const toWrite = [...groups.values()].filter((g) => g.current !== g.original);
      if (toWrite.length === 0) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: "no effective change" }));
        return;
      }
      const { writeFile } = await import("node:fs/promises");
      for (const g of toWrite) {
        await writeFile(g.abs, g.current, "utf-8");
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({
        ok: true,
        files: toWrite.map((g) => g.rel),
        file: toWrite[0].rel,
        count: patches.length,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, reason: msg }));
    }
  });

  app.use("/__boardwright/source-op", async (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end("method not allowed");
      return;
    }
    try {
      const body = await new Promise<string>((resolve, reject) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => resolve(s));
        req.on("error", reject);
      });
      const payload = JSON.parse(body) as {
        board?: string;
        op?: "remove" | "duplicate" | "read" | "paste" | "wrap" | "move" | "replace-text" | "insert";
        hint?: { text?: string; loc?: string };
        destHint?: { text?: string; loc?: string };
        position?: MovePosition;
        text?: string;
        snippet?: string;
        wrapperName?: string;
      };
      if (!payload.board || !payload.op) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: "missing board or op" }));
        return;
      }
      const cfg = await loadConfig(cwd);
      const board = findBoard(cfg, payload.board);
      if (!board) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: `board "${payload.board}" not found` }));
        return;
      }
      // For element-identified ops, route to the file the loc points at —
      // an element rendered by a component lives in components/*.jsx, not
      // the board entry. `move`/`insert` target a destination element; when
      // source and destination are in different files the op can't work,
      // so we require them in the same file and refuse otherwise.
      const hint = payload.hint ?? {};
      const srcTarget = resolveLocTarget(cwd, board.entry, hint);
      let destTarget: { abs: string; rel: string } | null = null;
      if (payload.destHint) {
        destTarget = resolveLocTarget(cwd, board.entry, payload.destHint);
        if (
          (payload.op === "move" || payload.op === "insert") &&
          destTarget.abs !== srcTarget.abs &&
          payload.destHint.loc
        ) {
          res.setHeader("Content-Type", "application/json");
          res.statusCode = 400;
          res.end(
            JSON.stringify({
              ok: false,
              reason: `cross-file ${payload.op} not supported (src ${srcTarget.rel} → dest ${destTarget.rel})`,
            }),
          );
          return;
        }
      }
      const src = await readFile(srcTarget.abs, "utf-8");

      res.setHeader("Content-Type", "application/json");
      if (payload.op === "read") {
        const rd = readElement(src, hint);
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: !!rd.snippet, snippet: rd.snippet, reason: rd.reason }));
        return;
      }

      let result;
      if (payload.op === "remove") result = removeElement(src, hint);
      else if (payload.op === "duplicate") result = duplicateElement(src, hint);
      else if (payload.op === "paste") result = pasteElement(src, hint, payload.snippet ?? "");
      else if (payload.op === "wrap") result = wrapElement(src, hint, payload.wrapperName ?? "Box");
      else if (payload.op === "move") {
        if (!payload.destHint || !payload.position) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, reason: "move requires destHint and position" }));
          return;
        }
        result = moveElement(src, hint, payload.destHint, payload.position);
      } else if (payload.op === "replace-text") {
        if (typeof payload.text !== "string") {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, reason: "replace-text requires text" }));
          return;
        }
        result = replaceElementText(src, hint, payload.text);
      } else if (payload.op === "insert") {
        if (!payload.destHint || !payload.position) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, reason: "insert requires destHint and position" }));
          return;
        }
        if (typeof payload.snippet !== "string" || payload.snippet.trim().length === 0) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, reason: "insert requires snippet" }));
          return;
        }
        result = insertElement(src, payload.destHint, payload.position, payload.snippet);
      } else {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, reason: `unknown op "${payload.op}"` }));
        return;
      }

      if (!result.changed) {
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: false, reason: result.reason ?? "no change" }));
        return;
      }
      const { writeFile } = await import("node:fs/promises");
      await writeFile(srcTarget.abs, result.patched, "utf-8");
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, file: srcTarget.rel }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, reason: msg }));
    }
  });

  // --- Selection cache ------------------------------------------------
  // The overview POSTs its current selection here whenever the user picks
  // a different element; the MCP "get_current_selection" tool GETs it so
  // the AI can act on the same thing the user is looking at without any
  // explicit "which element" back-and-forth.
  //
  // No WebSocket: a single-writer / many-reader cache is enough for
  // phase A. Last-write-wins; `ts` lets the reader judge staleness.
  interface CurrentSelection {
    ts: number;
    board: string | null;
    items: Array<{
      loc?: string | null;
      text?: string | null;
      tag?: string | null;
      rect?: { x: number; y: number; w: number; h: number } | null;
      styles?: Record<string, string> | null;
    }>;
    // Kept in case we later want to tag shared-context messages with a
    // stable ID (e.g. AI proposal overlay referring to a prior selection).
    pickId?: string;
  }
  let currentSelection: CurrentSelection = {
    ts: 0,
    board: null,
    items: [],
  };

  // AI proposal queue. Populated by the MCP `propose_change` tool; consumed
  // by the overview's polling endpoint, which shows an Apply/Discard overlay
  // to the user. Proposals carry the same payload shape as a direct source
  // mutation so Apply can route through the normal patch/source-op paths.
  interface Proposal {
    id: string;
    createdAt: number;
    resolvedAt?: number;
    status: "pending" | "applied" | "discarded";
    rationale?: string;
    target:
      | { kind: "selection" }
      | { kind: "loc"; board: string; loc: string }
      | { kind: "text"; board: string; text: string };
    change:
      | { kind: "patch-style"; styles: Record<string, string> }
      | { kind: "replace-text"; newText: string }
      | {
          kind: "insert";
          position: "before" | "after" | "child-start" | "child-end";
          snippet: string;
        }
      | { kind: "remove" };
    applyError?: string;
  }
  const proposals: Proposal[] = [];
  let proposalSeq = 0;
  function mkProposalId(): string {
    proposalSeq += 1;
    return `p${Date.now().toString(36)}${proposalSeq}`;
  }

  app.use("/__boardwright/selection", async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    if (req.method === "GET") {
      res.statusCode = 200;
      res.end(JSON.stringify(currentSelection));
      return;
    }
    if (req.method === "POST") {
      try {
        const body = await new Promise<string>((resolveP, reject) => {
          let s = "";
          req.on("data", (c) => (s += c));
          req.on("end", () => resolveP(s));
          req.on("error", reject);
        });
        const payload = JSON.parse(body || "{}") as Partial<CurrentSelection>;
        currentSelection = {
          ts: Date.now(),
          board: typeof payload.board === "string" ? payload.board : null,
          items: Array.isArray(payload.items) ? payload.items : [],
          pickId: typeof payload.pickId === "string" ? payload.pickId : undefined,
        };
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, reason: msg }));
      }
      return;
    }
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, reason: "method not allowed" }));
  });

  // AI proposals — read, create, apply, discard.
  // GET  /__boardwright/proposals         → list pending proposals
  // POST /__boardwright/proposals         → create (used by MCP propose_change)
  // POST /__boardwright/proposals/:id/apply   → apply and mark resolved
  // POST /__boardwright/proposals/:id/discard → drop without applying
  async function handleProposals(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    // connect strips the mount prefix ("/__boardwright/proposals") from
    // req.url, so what remains is "" | "/" | "/:id" | "/:id/:action".
    const urlPath = (req.url || "").split("?")[0];
    const parts = urlPath.split("/").filter(Boolean);
    const maybeId = parts[0];
    const maybeAction = parts[1];

    if (!maybeId) {
      if (req.method === "GET") {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            proposals: proposals.filter((p) => p.status === "pending"),
          }),
        );
        return;
      }
      if (req.method === "POST") {
        try {
          const body = await new Promise<string>((resolveP, reject) => {
            let s = "";
            req.on("data", (c) => (s += c));
            req.on("end", () => resolveP(s));
            req.on("error", reject);
          });
          const payload = JSON.parse(body || "{}") as Partial<Proposal>;
          if (!payload.target || typeof payload.target !== "object") {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, reason: "missing target" }));
            return;
          }
          if (!payload.change || typeof payload.change !== "object") {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, reason: "missing change" }));
            return;
          }
          const p: Proposal = {
            id: mkProposalId(),
            createdAt: Date.now(),
            status: "pending",
            rationale: typeof payload.rationale === "string" ? payload.rationale : undefined,
            target: payload.target as Proposal["target"],
            change: payload.change as Proposal["change"],
          };
          proposals.push(p);
          // Prune resolved ones older than 10 minutes to keep the array small.
          const cutoff = Date.now() - 10 * 60_000;
          for (let i = proposals.length - 1; i >= 0; i--) {
            const q = proposals[i];
            if (q.status !== "pending" && (q.resolvedAt ?? 0) < cutoff) {
              proposals.splice(i, 1);
            }
          }
          res.statusCode = 200;
          res.end(JSON.stringify({ ok: true, proposal: p }));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, reason: msg }));
        }
        return;
      }
      res.statusCode = 405;
      res.end(JSON.stringify({ ok: false, reason: "method not allowed" }));
      return;
    }

    // With an id.
    const p = proposals.find((x) => x.id === maybeId);
    if (!p) {
      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false, reason: "proposal not found" }));
      return;
    }
    if (!maybeAction) {
      if (req.method === "GET") {
        res.statusCode = 200;
        res.end(JSON.stringify({ proposal: p }));
        return;
      }
    }
    if (req.method === "POST" && (maybeAction === "apply" || maybeAction === "discard")) {
      if (p.status !== "pending") {
        res.statusCode = 409;
        res.end(
          JSON.stringify({
            ok: false,
            reason: `already ${p.status}`,
            proposal: p,
          }),
        );
        return;
      }
      if (maybeAction === "discard") {
        p.status = "discarded";
        p.resolvedAt = Date.now();
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, proposal: p }));
        return;
      }
      // apply — resolve target → board entry → run the same source mutation
      // primitives the /__boardwright/source-op + /__boardwright/patch-style
      // endpoints already use, so Apply rides the exact same code path as
      // the user-driven equivalent.
      try {
        let effectiveBoard: string | null = null;
        const effectiveHint: { loc?: string; text?: string } = {};
        if (p.target.kind === "selection") {
          if (!currentSelection.board || currentSelection.items.length === 0) {
            throw new Error(
              "selection target has no live selection in the overview",
            );
          }
          effectiveBoard = currentSelection.board;
          const first = currentSelection.items[0];
          if (first.loc) effectiveHint.loc = first.loc;
          else if (first.text) effectiveHint.text = first.text;
        } else if (p.target.kind === "loc") {
          effectiveBoard = p.target.board;
          effectiveHint.loc = p.target.loc;
        } else if (p.target.kind === "text") {
          effectiveBoard = p.target.board;
          effectiveHint.text = p.target.text;
        }
        if (!effectiveBoard) throw new Error("could not resolve board from target");

        const cfg2 = await loadConfig(cwd);
        const board2 = findBoard(cfg2, effectiveBoard);
        if (!board2) throw new Error(`board "${effectiveBoard}" not found`);
        const target2 = resolveLocTarget(cwd, board2.entry, effectiveHint);
        const entryAbs2 = target2.abs;
        const src = await readFile(entryAbs2, "utf-8");

        let nextSrc = src;
        let changed = false;
        let reason: string | undefined;
        if (p.change.kind === "patch-style") {
          const pr = patchInlineStyle(src, effectiveHint, p.change.styles);
          nextSrc = pr.patched;
          changed = pr.changed;
          reason = pr.reason;
        } else if (p.change.kind === "replace-text") {
          const pr = replaceElementText(src, effectiveHint, p.change.newText);
          nextSrc = pr.patched;
          changed = pr.changed;
          reason = pr.reason;
        } else if (p.change.kind === "insert") {
          const pr = insertElement(src, effectiveHint, p.change.position, p.change.snippet);
          nextSrc = pr.patched;
          changed = pr.changed;
          reason = pr.reason;
        } else if (p.change.kind === "remove") {
          const pr = removeElement(src, effectiveHint);
          nextSrc = pr.patched;
          changed = pr.changed;
          reason = pr.reason;
        }
        if (changed) {
          const { writeFile } = await import("node:fs/promises");
          await writeFile(entryAbs2, nextSrc, "utf-8");
        }
        if (!changed && reason) throw new Error(reason);
        p.status = "applied";
        p.resolvedAt = Date.now();
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, proposal: p, changed }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        p.applyError = msg;
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, reason: msg, proposal: p }));
      }
      return;
    }
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, reason: "method not allowed" }));
  }
  app.use("/__boardwright/proposals", handleProposals);

  app.use("/api/import", async (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end("method not allowed");
      return;
    }
    try {
      const body = await new Promise<string>((resolve, reject) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => resolve(s));
        req.on("error", reject);
      });
      const payload = JSON.parse(body) as {
        url?: string;
        name?: string;
        width?: number;
        height?: number;
        waitSelector?: string;
        waitMs?: number;
        force?: boolean;
        assets?: boolean;
        dismissPopups?: boolean;
      };
      if (!payload.url || typeof payload.url !== "string") {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, error: "missing url" }));
        return;
      }
      if (payload.url.length > 2048) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, error: "url too long" }));
        return;
      }
      const { runImport } = await import("../commands/import.js");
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
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, error: msg }));
    }
  });

  app.use("/__boardwright/boards.json", async (_req, res) => {
    const cfg = await loadConfig(cwd);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ boards: cfg.boards }));
  });

  // Live tokens editor backend. GET returns the raw tokens.json shape; POST
  // validates + writes it back. The chokidar watcher already picks up the
  // file change and calls syncTokens() → tokens.js → soft reload, so the
  // canvas refreshes automatically. No explicit reload needed here.
  app.use("/__boardwright/tokens-source.json", async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const { mkdir, writeFile } = await import("node:fs/promises");
    const file = resolve(cwd, TOKENS_SOURCE_REL);
    if (req.method === "GET") {
      try {
        if (!existsSync(file)) {
          res.end(JSON.stringify({ tokens: {}, exists: false }));
          return;
        }
        const raw = await readFile(file, "utf-8");
        const parsed = JSON.parse(raw);
        res.end(JSON.stringify({ tokens: parsed, exists: true }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.statusCode = 500;
        res.end(JSON.stringify({ ok: false, reason: msg }));
      }
      return;
    }
    if (req.method === "POST") {
      try {
        const body = await new Promise<string>((resolveP, reject) => {
          let s = "";
          req.on("data", (c) => (s += c));
          req.on("end", () => resolveP(s));
          req.on("error", reject);
        });
        const payload = JSON.parse(body || "{}") as { tokens?: unknown };
        if (!payload.tokens || typeof payload.tokens !== "object") {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, reason: "missing 'tokens' object" }));
          return;
        }
        const serialized = JSON.stringify(payload.tokens, null, 2);
        await mkdir(resolve(cwd, "tokens"), { recursive: true });
        await writeFile(file, serialized + "\n", "utf-8");
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, reason: msg }));
      }
      return;
    }
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, reason: "method not allowed" }));
  });

  // Persistent canvas guides. Stored at .boardwright/guides.json in the user's
  // project. GET returns the array, POST replaces it. Guides live in overview
  // world-coords (canvas space across all boards) — one global set, not per
  // board, matching Figma's "canvas guide" semantic.
  app.use("/__boardwright/guides.json", async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    const { mkdir, writeFile } = await import("node:fs/promises");
    const file = resolve(cwd, ".boardwright/guides.json");
    if (req.method === "GET") {
      try {
        const raw = await readFile(file, "utf-8");
        const parsed = JSON.parse(raw);
        const guides = Array.isArray(parsed?.guides) ? parsed.guides : [];
        res.end(JSON.stringify({ guides }));
      } catch {
        res.end(JSON.stringify({ guides: [] }));
      }
      return;
    }
    if (req.method === "POST") {
      try {
        const body = await new Promise<string>((resolveP, reject) => {
          let s = "";
          req.on("data", (c) => (s += c));
          req.on("end", () => resolveP(s));
          req.on("error", reject);
        });
        const payload = JSON.parse(body || "{}") as { guides?: unknown };
        const raw = Array.isArray(payload.guides) ? payload.guides : [];
        const cleaned: Array<{ axis: "x" | "y"; at: number }> = [];
        for (const g of raw) {
          if (!g || typeof g !== "object") continue;
          const gg = g as { axis?: unknown; at?: unknown };
          const axis = gg.axis === "x" || gg.axis === "y" ? gg.axis : null;
          const at = typeof gg.at === "number" && Number.isFinite(gg.at) ? gg.at : null;
          if (axis && at !== null) cleaned.push({ axis, at: Math.round(at) });
        }
        await mkdir(resolve(cwd, ".boardwright"), { recursive: true });
        await writeFile(file, JSON.stringify({ guides: cleaned }, null, 2), "utf-8");
        res.statusCode = 200;
        res.end(JSON.stringify({ ok: true, guides: cleaned }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, reason: msg }));
      }
      return;
    }
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, reason: "method not allowed" }));
  });

  // Lightweight component catalog for the overview's Components panel. Scans
  // `components/*.jsx`, pulls the first exported component name, and hands
  // back an insert-ready `<Name />` snippet. The Components panel drops this
  // into the current selection via /__boardwright/source-op op:"insert".
  // Zero AST parsing — regex on the text is enough for the convention these
  // files follow (one default export or `export function ComponentName`).
  app.use("/__boardwright/components.json", async (_req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    try {
      const { readdir } = await import("node:fs/promises");
      const compDir = resolve(cwd, "components");
      let entries: string[] = [];
      try {
        entries = (await readdir(compDir)).filter((n) => n.endsWith(".jsx"));
      } catch (_) {
        res.end(JSON.stringify({ components: [] }));
        return;
      }
      const out: Array<{ name: string; file: string; snippet: string }> = [];
      for (const entry of entries) {
        const abs = resolve(compDir, entry);
        const src = await readFile(abs, "utf-8");
        let name: string | null = null;
        const m1 = src.match(/export\s+(?:default\s+)?function\s+([A-Z][A-Za-z0-9_]*)/);
        const m2 = src.match(/function\s+([A-Z][A-Za-z0-9_]*)\s*\(/);
        const m3 = src.match(/window\.([A-Z][A-Za-z0-9_]*)\s*=/);
        name = (m1 && m1[1]) || (m3 && m3[1]) || (m2 && m2[1]) || null;
        if (!name) continue;
        out.push({
          name,
          file: `components/${entry}`,
          snippet: `<${name} />`,
        });
      }
      res.end(JSON.stringify({ components: out }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.statusCode = 500;
      res.end(JSON.stringify({ components: [], error: msg }));
    }
  });

  app.use("/api/export", async (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end("method not allowed");
      return;
    }
    try {
      const body = await new Promise<string>((resolveP, reject) => {
        let s = "";
        req.on("data", (c) => (s += c));
        req.on("end", () => resolveP(s));
        req.on("error", reject);
      });
      const payload = JSON.parse(body || "{}") as {
        board?: string;
        formats?: string[];
        target?: string;
        scale?: number;
        reactStyle?: string;
        figmaMode?: string;
        responsive?: string;
        out?: string;
        allBoards?: boolean;
        stream?: boolean;
      };
      const { runExport } = await import("../export/pipeline.js");
      const validFormats = [
        "zip",
        "agent",
        "html",
        "react",
        "figma",
        "vite",
        "next",
        "png",
        "jpeg",
        "pdf",
      ] as const;
      const formats = (payload.formats ?? ["zip"]).filter((f): f is typeof validFormats[number] =>
        (validFormats as readonly string[]).includes(f),
      );
      if (formats.length === 0) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, error: "no valid formats supplied" }));
        return;
      }
      const hostHeader = req.headers.host ?? `${host}:${boundPort}`;
      const serverUrl = `http://${hostHeader}`;

      const commonOpts = {
        cwd,
        board: payload.board,
        allBoards: payload.allBoards,
        formats,
        out: payload.out,
        scale: payload.scale ?? 1,
        port: 0,
        target: payload.target,
        reactStyle: payload.reactStyle as
          | "css-modules"
          | "tailwind"
          | "styled"
          | "inline"
          | undefined,
        figmaMode: payload.figmaMode as "plugin-json" | "svg-fallback" | undefined,
        responsive: payload.responsive as "off" | "scale" | "breakpoints" | undefined,
        reuseServerUrl: serverUrl,
      };

      if (payload.stream) {
        // SSE mode: one event per pipeline milestone so the UI can render
        // progress incrementally. Final `done` or `error` closes the stream.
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
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: true, results }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, error: msg }));
    }
  });

  app.use(async (req, res, next) => {
    const url = req.url ?? "/";
    const pathOnly = url.split("?")[0]!;
    if (pathOnly !== "/" && pathOnly !== "/index.html") {
      return next();
    }
    const cfg = await loadConfig(cwd);
    const boardName = parseBoardQuery(url);

    // Overview: /  without ?board=. Renders the empty-state HTML when no
    // boards exist, so the bare canvas template (which only shows "loading…")
    // is never served at the root.
    if (!boardName) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(renderOverviewHtml(cfg));
      return;
    }

    const canvasPath = resolve(cwd, "canvas.html");
    if (!existsSync(canvasPath)) {
      res.statusCode = 404;
      res.end("canvas.html not found. Run `boardwright init` first.");
      return;
    }
    const raw = await readFile(canvasPath, "utf-8");
    const resolved = boardName ?? cfg.boards[0]?.name ?? "hello";
    const bpLabel = parseBreakpointQuery(url);
    const isRender = /[?&]_render=1(&|$)/.test(url);
    const rendered = renderCanvasHtml(raw, cfg, resolved, bpLabel, isRender);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(rendered);
  });

  app.use(
    serveStatic(cwd, {
      index: false,
      cacheControl: false,
      // Prevent Chrome from serving stale JSX/JS/JSON after we patch files on
      // disk (e.g. the "Save" button in the Controls panel writes to boards/
      // then fires a reload; without this, F5 could return a cached response).
      setHeaders: (res) => {
        res.setHeader("Cache-Control", "no-store");
      },
    }),
  );

  const server = createServer(app);

  // Initial token sync so first page load is always fresh.
  if (await hasTokensSource(cwd)) {
    try {
      const r = await syncTokens(cwd);
      if (r.changed) {
        console.log(
          `\u001b[90m\u2713\u001b[0m tokens synced: ${TOKENS_SOURCE_REL} \u2192 tokens.js`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`\u001b[33m!\u001b[0m token sync failed: ${msg}`);
    }
  }

  await new Promise<void>((res, rej) => {
    server.once("error", rej);
    server.listen(port, host, () => res());
  });

  // Resolve the actual bound port. When port === 0, the OS picks a free one;
  // read it back via server.address() so the returned URL matches reality.
  const addr = server.address();
  const boundPort =
    typeof addr === "object" && addr ? addr.port : port;

  const watcher = chokidar.watch(cwd, {
    ignored: (p) =>
      p.includes("/node_modules/") ||
      p.includes("/.git/") ||
      p.includes("/dist/") ||
      p.endsWith(".DS_Store"),
    ignoreInitial: true,
  });

  let reloadTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingSoft = false;
  let pendingBoards = false;
  let pendingFull = false;
  const scheduleReload = (kind: "soft" | "boards" | "full") => {
    if (kind === "soft") pendingSoft = true;
    else if (kind === "boards") pendingBoards = true;
    else if (kind === "full") pendingFull = true;
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      const events: string[] = [];
      if (pendingFull) {
        events.push("full-reload");
      } else {
        if (pendingBoards) events.push("boards-updated");
        if (pendingSoft) events.push("reload");
      }
      pendingSoft = pendingBoards = pendingFull = false;
      for (const ev of events) {
        for (const client of clients.values()) {
          client.res.write(`event: ${ev}\n`);
          client.res.write("data: {}\n\n");
        }
      }
    }, 80);
  };

  const tokensSourceAbs = resolve(cwd, TOKENS_SOURCE_REL);
  const tokensOutputAbs = resolve(cwd, "tokens.js");
  const configAbs = resolve(cwd, "boardwright.config.js");
  const canvasAbs = resolve(cwd, "canvas.html");

  const onFsChange = async (path: string) => {
    // tokens.json changed → regenerate tokens.js (which is itself watched
    // and will also trigger a reload; suppress duplicate by short debounce).
    if (path === tokensSourceAbs) {
      try {
        const r = await syncTokens(cwd);
        if (r.changed) {
          console.log(
            `\u001b[90m\u2713\u001b[0m tokens resynced \u2192 tokens.js`,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`\u001b[33m!\u001b[0m token sync failed: ${msg}`);
      }
    }
    // The auto-generated tokens.js change will itself re-trigger this handler;
    // skip the extra reload since the write already scheduled one.
    if (path === tokensOutputAbs) {
      scheduleReload("soft");
      return;
    }
    // Config changes (new/removed boards, renamed entries): emit a
    // 'boards-updated' event so the overview reconciles its iframes in place
    // — chat drawer and comment pins stay alive. Also emit soft reload for
    // any board that was previously mounted, so iframes already showing a
    // renamed/edited board refresh their content.
    if (path === configAbs) {
      scheduleReload("boards");
      scheduleReload("soft");
      return;
    }
    // canvas.html is the structural template — if it changes, everyone
    // actually needs to reload.
    if (path === canvasAbs) {
      scheduleReload("full");
      return;
    }
    scheduleReload("soft");
  };

  watcher.on("add", onFsChange);
  watcher.on("change", onFsChange);
  watcher.on("unlink", onFsChange);

  return {
    url: `http://${host}:${boundPort}`,
    close: async () => {
      await watcher.close();
      for (const client of clients.values()) {
        client.res.end();
      }
      await new Promise<void>((res) => server.close(() => res()));
    },
  };
}

function parseBoardQuery(url: string): string | null {
  const qIdx = url.indexOf("?");
  if (qIdx === -1) return null;
  const qs = url.slice(qIdx + 1);
  const params = new URLSearchParams(qs);
  return params.get("board");
}

function parseBreakpointQuery(url: string): string | null {
  const qIdx = url.indexOf("?");
  if (qIdx < 0) return null;
  const params = new URLSearchParams(url.slice(qIdx + 1));
  const v = params.get("bp");
  return v && v.length > 0 ? v : null;
}

function renderCanvasHtml(
  template: string,
  cfg: BoardwrightConfig,
  boardName: string,
  bpLabel: string | null,
  isRender: boolean = false,
): string {
  // Backward-compat for canvases scaffolded before bw-runtime existed:
  // rewrite legacy `type="text/babel"` script tags to `type="text/bw-jsx"`
  // and ensure the runtime script is loaded. Fresh templates already have
  // these; this keeps pre-existing user canvases working without a re-init.
  template = template.replace(
    /type=(["'])text\/babel\1/g,
    'type="text/bw-jsx"',
  );
  if (template.indexOf("/__boardwright/bw-runtime.js") === -1) {
    template = template.replace(
      /(<script[^>]*@babel\/standalone[^>]*><\/script>)/,
      '$1\n    <script src="/__boardwright/bw-runtime.js"></script>',
    );
  }
  const board = findBoard(cfg, boardName) ?? cfg.boards[0];
  if (!board) {
    return template.replace(
      "<!--BOARDWRIGHT:BOARD-->",
      "<!-- no boards configured -->",
    );
  }
  // Resolve active breakpoint. "base" and unknown labels fall through to the
  // board's authored size so the canvas never breaks on a stale URL.
  let activeLabel = "base";
  let effectiveWidth = board.width;
  let effectiveHeight = board.height;
  if (bpLabel && bpLabel !== "base") {
    const match = (board.breakpoints ?? []).find((b) => b.label === bpLabel);
    if (match) {
      activeLabel = match.label;
      effectiveWidth = match.width;
      effectiveHeight = match.height ?? board.height;
    }
  }
  // Inject BOARD_PARAMS + useBreakpoint synchronously so the board script
  // can read them on first render. Parent may push new BOARD_PARAMS later
  // via postMessage; breakpoint changes require a full reload (URL change).
  const paramsBootstrap = `<script>(function(){
    var p = new URLSearchParams(location.search);
    var out = {};
    p.forEach(function (v, k) {
      if (k === 'board' || k === '_embed' || k === '_render' || k === 'bp') return;
      out[k] = v;
    });
    window.BOARD_PARAMS = out;
    window.BW_BREAKPOINT = ${JSON.stringify(activeLabel)};
    window.useBreakpoint = function(){ return window.BW_BREAKPOINT; };
  })();</script>`;
  const boardTag = `<script type="text/bw-jsx" data-board="${escapeAttr(
    board.name,
  )}" src="${escapeAttr(board.entry)}"></script>`;
  const bpMeta = activeLabel !== "base"
    ? `<meta name="boardwright:breakpoint" content="${escapeAttr(activeLabel)}" />`
    : "";
  const meta =
    UI_FONT_HEAD +
    `<meta name="boardwright:board" content="${escapeAttr(
      board.name,
    )}" data-width="${effectiveWidth}" data-height="${effectiveHeight}" />` +
    `<meta name="boardwright:entry" content="${escapeAttr(board.entry)}" />` +
    bpMeta;
  // Render mode (Playwright screenshots, PDF, IR capture) — skip all
  // Boardwright overlays (chat drawer button, asset uploader, HUD, reload
  // SSE) so they don't bleed into the captured output.
  const reload = isRender
    ? ""
    : `<script src="/__boardwright/reload.js"></script>` +
      `<script src="/__boardwright/chat-ui.js"></script>` +
      `<script src="/__boardwright/assets-ui.js"></script>`;
  return template
    .replace("<!--BOARDWRIGHT:BOARD-->", paramsBootstrap + boardTag)
    .replace("<!--BOARDWRIGHT:META-->", meta)
    .replace("<!--BOARDWRIGHT:RELOAD-->", reload);
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function suppressUnused(_req: IncomingMessage): void {}
