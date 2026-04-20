import connect from "connect";
import serveStatic from "serve-static";
import chokidar from "chokidar";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig, findBoard, type BoardwrightConfig } from "../config.js";
import {
  syncTokens,
  hasTokensSource,
  TOKENS_SOURCE_REL,
} from "../tokens/sync.js";
import { renderOverviewHtml } from "./overview.js";
import { CHAT_UI_SCRIPT } from "./chat-ui.js";
import { handleChatAttachRequest, handleChatRequest } from "./chat.js";
import { handleDesignApi } from "./design-api.js";
import { DESIGN_UI_SCRIPT } from "./design-ui.js";
import { UI_TOKENS_CSS, UI_FONT_HEAD } from "./ui-tokens.js";
import { patchInlineStyle } from "./style-patch.js";
import {
  duplicateElement,
  pasteElement,
  readElement,
  removeElement,
  wrapElement,
} from "./source-ops.js";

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
        var isBabel = s.type === 'text/babel';
        var resp = await fetch(src2 + '?t=' + Date.now(), { cache: 'no-store' });
        if (!resp.ok) throw new Error('fetch ' + src2 + ' → ' + resp.status);
        var code = await resp.text();
        if (isBabel && window.Babel) {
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
}): Promise<DevServer> {
  const { cwd, port, host } = options;
  // Note: cfg is re-loaded per-request (not cached) so edits to
  // boardwright.config.js are picked up live. Touch once here to validate
  // the config exists before we start listening.
  await loadConfig(cwd);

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

  // Chat endpoint proxies user messages through @anthropic-ai/claude-agent-sdk,
  // which reuses the Claude Code session (subscription auth). No API key needed.
  //
  // /api/chat/attach is registered BEFORE /api/chat because connect mounts by
  // prefix: a request to /api/chat/attach would otherwise match /api/chat's
  // handler first. Registering the longer prefix first makes routing exact.
  app.use("/api/chat/attach", async (req, res) => {
    console.log(`[api/chat/attach] ${req.method} received`);
    try {
      await handleChatAttachRequest(req, res);
    } catch (err) {
      console.warn("[api/chat/attach] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/api/chat", async (req, res) => {
    console.log(`[api/chat] ${req.method} received`);
    try {
      await handleChatRequest(req, res, { cwd });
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
      const payload = JSON.parse(body) as {
        board?: string;
        hint?: { text?: string };
        styles?: Record<string, string>;
      };
      if (!payload.board || !payload.styles) {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: "missing board or styles" }));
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
      const entryAbs = resolve(cwd, board.entry);
      const src = await readFile(entryAbs, "utf-8");
      const result = patchInlineStyle(src, payload.hint ?? {}, payload.styles);
      if (!result.changed) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, reason: result.reason ?? "no change" }));
        return;
      }
      const { writeFile } = await import("node:fs/promises");
      await writeFile(entryAbs, result.patched, "utf-8");
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: true, file: board.entry }));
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
        op?: "remove" | "duplicate" | "read" | "paste" | "wrap";
        hint?: { text?: string };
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
      const entryAbs = resolve(cwd, board.entry);
      const src = await readFile(entryAbs, "utf-8");
      const hint = payload.hint ?? {};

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
      else {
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
      await writeFile(entryAbs, result.patched, "utf-8");
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, file: board.entry }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ ok: false, reason: msg }));
    }
  });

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

  app.use(async (req, res, next) => {
    const url = req.url ?? "/";
    const pathOnly = url.split("?")[0]!;
    if (pathOnly !== "/" && pathOnly !== "/index.html") {
      return next();
    }
    const cfg = await loadConfig(cwd);
    const boardName = parseBoardQuery(url);

    // Overview: /  without ?board= and at least one board exists.
    if (!boardName && cfg.boards.length >= 1) {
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
    const rendered = renderCanvasHtml(raw, cfg, resolved);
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

function renderCanvasHtml(
  template: string,
  cfg: BoardwrightConfig,
  boardName: string,
): string {
  const board = findBoard(cfg, boardName) ?? cfg.boards[0];
  if (!board) {
    return template.replace(
      "<!--BOARDWRIGHT:BOARD-->",
      "<!-- no boards configured -->",
    );
  }
  // Inject BOARD_PARAMS synchronously so the board script can read it on
  // first render. Parent may push new values later via postMessage.
  const paramsBootstrap = `<script>(function(){
    var p = new URLSearchParams(location.search);
    var out = {};
    p.forEach(function (v, k) {
      if (k === 'board' || k === '_embed' || k === '_render') return;
      out[k] = v;
    });
    window.BOARD_PARAMS = out;
  })();</script>`;
  const boardTag = `<script type="text/babel" data-type="module" data-board="${escapeAttr(
    board.name,
  )}" src="${escapeAttr(board.entry)}"></script>`;
  const meta =
    UI_FONT_HEAD +
    `<meta name="boardwright:board" content="${escapeAttr(
      board.name,
    )}" data-width="${board.width}" data-height="${board.height}" />`;
  const reload =
    `<script src="/__boardwright/reload.js"></script>` +
    `<script src="/__boardwright/chat-ui.js"></script>`;
  return template
    .replace("<!--BOARDWRIGHT:BOARD-->", paramsBootstrap + boardTag)
    .replace("<!--BOARDWRIGHT:META-->", meta)
    .replace("<!--BOARDWRIGHT:RELOAD-->", reload);
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function suppressUnused(_req: IncomingMessage): void {}
