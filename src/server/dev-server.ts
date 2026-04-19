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
import { postComment } from "../mcp/inbox.js";
import { COMMENT_UI_SCRIPT } from "./comment-ui.js";
import { CHAT_UI_SCRIPT } from "./chat-ui.js";
import { handleChatRequest } from "./chat.js";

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

  var isEmbedded = window.top !== window;
  if (isEmbedded) {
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
      }
    });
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
  app.use("/__boardwright/comment-ui.js", (_req, res) => {
    noCacheJs(res);
    res.end(COMMENT_UI_SCRIPT);
  });
  app.use("/__boardwright/chat-ui.js", (_req, res) => {
    noCacheJs(res);
    res.end(CHAT_UI_SCRIPT);
  });

  // Chat endpoint proxies user messages through @anthropic-ai/claude-agent-sdk,
  // which reuses the Claude Code session (subscription auth). No API key needed.
  app.use("/api/chat", async (req, res) => {
    console.log(`[api/chat] ${req.method} received`);
    try {
      await handleChatRequest(req, res, { cwd });
    } catch (err) {
      console.warn("[api/chat] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });

  app.use("/__boardwright/comment", (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end("Method Not Allowed");
      return;
    }
    let body = "";
    req.on("data", (chunk: Buffer | string) => {
      body += chunk.toString();
      if (body.length > 32_000) {
        res.statusCode = 413;
        res.end("payload too large");
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body) as {
          text?: unknown;
          board?: unknown;
          x?: unknown;
          y?: unknown;
        };
        const text = typeof parsed.text === "string" ? parsed.text.trim() : "";
        if (!text) {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: false, error: "text required" }));
          return;
        }
        const comment = postComment({
          text,
          board: typeof parsed.board === "string" ? parsed.board : undefined,
          x: typeof parsed.x === "number" ? parsed.x : undefined,
          y: typeof parsed.y === "number" ? parsed.y : undefined,
        });
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: true, id: comment.id }));
      } catch {
        res.statusCode = 400;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: false, error: "invalid JSON" }));
      }
    });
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

    // Multi-board overview: /  without ?board=  and there's more than one board.
    if (!boardName && cfg.boards.length > 1) {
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

  app.use(serveStatic(cwd, { index: false, cacheControl: false }));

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
    url: `http://${host}:${port}`,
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
  const boardTag = `<script type="text/babel" data-type="module" data-board="${escapeAttr(
    board.name,
  )}" src="${escapeAttr(board.entry)}"></script>`;
  const meta = `<meta name="boardwright:board" content="${escapeAttr(
    board.name,
  )}" data-width="${board.width}" data-height="${board.height}" />`;
  const reload =
    `<script src="/__boardwright/reload.js"></script>` +
    `<script src="/__boardwright/comment-ui.js"></script>` +
    `<script src="/__boardwright/chat-ui.js"></script>`;
  return template
    .replace("<!--BOARDWRIGHT:BOARD-->", boardTag)
    .replace("<!--BOARDWRIGHT:META-->", meta)
    .replace("<!--BOARDWRIGHT:RELOAD-->", reload);
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function suppressUnused(_req: IncomingMessage): void {}
