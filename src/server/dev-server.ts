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
import { BW_RUNTIME_SCRIPT } from "./bw-runtime.js";
import { installSourceMutationRoutes } from "./routes/source-mutations.js";
import { installSelectionProposalRoutes } from "./routes/selection-proposals.js";
import { installProjectDataRoutes } from "./routes/project-data.js";
import { installImportExportRoutes } from "./routes/import-export.js";
import { RELOAD_SCRIPT } from "./reload-script.js";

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
  let boundPort = port;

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

  installSourceMutationRoutes(app, cwd);

  installSelectionProposalRoutes(app, cwd);

  installProjectDataRoutes(app, cwd);
  installImportExportRoutes(app, { cwd, host, getBoundPort: () => boundPort });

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
  boundPort = typeof addr === "object" && addr ? addr.port : port;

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
