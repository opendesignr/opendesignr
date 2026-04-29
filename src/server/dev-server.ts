import connect from "connect";
import serveStatic from "serve-static";
import chokidar from "chokidar";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  loadConfig,
  findBoard,
  findVideo,
  type BoardwrightConfig,
  type VideoConfig,
} from "../config.js";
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
  handleChatAnswerRequest,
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
import { installHistoryRoutes } from "./routes/history.js";
import { createHistoryStore } from "./history/store.js";
import { RELOAD_SCRIPT } from "./reload-script.js";
import { readSettings } from "../settings.js";

interface SseClient {
  id: number;
  res: ServerResponse;
}

export interface DevServer {
  url: string;
  close: () => Promise<void>;
  broadcast: (event: string, data?: string) => void;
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
  providerLockedByCli?: boolean;
  projectName?: string;
  hubUrl?: string;
}): Promise<DevServer> {
  const { cwd, port, host } = options;
  let providerId: ProviderId = options.providerId ?? readSettings().defaultProvider;
  let provider = selectProvider(providerId);
  const providerLockedByCli = !!options.providerLockedByCli;
  // Note: cfg is re-loaded per-request (not cached) so edits to
  // boardwright.config.js are picked up live. Touch once here to validate
  // the config exists before we start listening.
  const startupCfg = await loadConfig(cwd);

  // Output directories the watcher must ignore. Render writes to ./out,
  // export to ./out/export — both inside cwd. Without this, every PNG/frame
  // written during a render or video export fires a chokidar event, which
  // broadcasts an SSE soft-reload to every open browser tab and makes the
  // canvas flicker (elements come and go) for the full duration of the run.
  // For motion exports that's hundreds of frame writes per second.
  const ignoredOutDirs = new Set<string>([
    resolve(cwd, "out"),
    resolve(cwd, startupCfg.render?.out ?? "./out"),
  ]);

  // Codex reads project guidance from AGENTS.md (root). Generate it from
  // MAIN_SYSTEM_APPEND + the canvas's installed SKILL.md files so the same
  // skills surface to both backends.
  async function ensureCodexProjectGuidance(id: ProviderId): Promise<void> {
    if (id !== "codex") return;
    try {
      await ensureAgentsMd(cwd);
    } catch (err) {
      console.warn(
        "[dev-server] AGENTS.md generation failed:",
        err instanceof Error ? err.message : err,
      );
    }
  }
  await ensureCodexProjectGuidance(providerId);
  async function setProviderId(next: ProviderId): Promise<void> {
    if (providerLockedByCli || next === providerId) return;
    await ensureCodexProjectGuidance(next);
    providerId = next;
    provider = selectProvider(providerId);
    console.log(`[dev-server] provider=${provider.displayName} (${provider.id})`);
  }
  const getProvider = () => provider;
  console.log(`[dev-server] provider=${provider.displayName} (${provider.id})`);

  const historyStore = await createHistoryStore(cwd);
  await historyStore.pruneAll();

  const app = connect();
  const clients = new Map<number, SseClient>();
  let nextClientId = 1;
  let boundPort = port;

  app.use("/__opendesignr/events", (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
      // Disable buffering at reverse proxies (Cloudflare, nginx, Fly Proxy)
      // so soft-reload events arrive immediately. Without this, cloud
      // deployments behind a CDN can buffer the stream for seconds.
      "X-Accel-Buffering": "no",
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
  app.use("/__opendesignr/reload.js", (_req, res) => {
    noCacheJs(res);
    res.end(RELOAD_SCRIPT);
  });
  app.use("/__opendesignr/bw-runtime.js", (_req, res) => {
    noCacheJs(res);
    res.end(BW_RUNTIME_SCRIPT);
  });
  app.use("/__opendesignr/design-ui.js", (_req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(DESIGN_UI_SCRIPT);
  });

  app.use("/__opendesignr/ui-tokens.css", (_req, res) => {
    res.setHeader("Content-Type", "text/css; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(UI_TOKENS_CSS);
  });

  app.use("/__opendesignr/ds/", async (req, res) => {
    const url = req.url ?? "/";
    const pathOnly = url.split("?")[0] ?? "/";
    // connect strips the mount prefix, so `pathOnly` here is `/index`, `/file`, etc.
    await handleDesignApi(req, res, cwd, pathOnly);
  });

  app.use("/__opendesignr/chat-ui.js", (_req, res) => {
    noCacheJs(res);
    res.end(CHAT_UI_SCRIPT);
  });

  app.use("/__opendesignr/assets-ui.js", (_req, res) => {
    noCacheJs(res);
    res.end(ASSETS_UI_SCRIPT);
  });

  // connect matches by prefix — register the more specific paths first so the
  // /__opendesignr/assets list/mutation routes don't shadow /assets.json or
  // /assets/rename. Order here is load-bearing.
  app.use("/__opendesignr/assets.json", async (req, res) => {
    try {
      await handleAssetsList(req, res, { cwd });
    } catch (err) {
      console.warn("[assets.json] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/__opendesignr/assets/rename", async (req, res) => {
    try {
      await handleAssetsRename(req, res, { cwd });
    } catch (err) {
      console.warn("[assets/rename] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  app.use("/__opendesignr/assets", async (req, res) => {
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
  app.use("/api/chat/answer", async (req, res) => {
    try {
      await handleChatAnswerRequest(req, res);
    } catch (err) {
      console.warn("[api/chat/answer] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });
  const getServerUrl = (): string => `http://${host}:${boundPort}`;

  app.use("/api/chat/provider", async (req, res) => {
    try {
      await handleChatProviderRequest(req, res, {
        cwd,
        getProvider,
        setProviderId,
        providerLockedByCli,
        getServerUrl,
      });
    } catch (err) {
      console.warn("[api/chat/provider] handler threw:", err);
      try {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: false, reason: err instanceof Error ? err.message : String(err) }));
        } else {
          res.end();
        }
      } catch { /* ignore */ }
    }
  });

  app.use("/api/chat", async (req, res) => {
    console.log(`[api/chat] ${req.method} received`);
    try {
      await handleChatRequest(req, res, { cwd, getProvider, getServerUrl, history: historyStore });
    } catch (err) {
      console.warn("[api/chat] handler threw:", err);
      try { res.end(); } catch { /* ignore */ }
    }
  });

  installSourceMutationRoutes(app, cwd, historyStore);

  installSelectionProposalRoutes(app, cwd);

  installProjectDataRoutes(app, cwd);
  installImportExportRoutes(app, { cwd, host, getBoundPort: () => boundPort });

  // scheduleReload + classifyScope are defined later (they close over watcher
  // state that only exists after server.listen). History routes are registered
  // here — before the static fallback — with thin shims that defer to those
  // references once they're assigned in the watcher setup below.
  let scheduleReloadRef:
    | ((kind: "soft" | "boards" | "full", scope?: string) => void)
    | null = null;
  let classifyScopeRef: ((path: string) => Promise<string | null>) | null = null;
  installHistoryRoutes(app, cwd, {
    store: historyStore,
    scheduleReload: (kind, scope) => {
      if (scheduleReloadRef) scheduleReloadRef(kind, scope);
    },
    classifyScopeForRel: async (rel) =>
      classifyScopeRef ? classifyScopeRef(resolve(cwd, rel)) : null,
  });

  app.use(async (req, res, next) => {
    const url = req.url ?? "/";
    const pathOnly = url.split("?")[0]!;
    if (pathOnly !== "/" && pathOnly !== "/index.html") {
      return next();
    }
    const cfg = await loadConfig(cwd);
    const boardName = parseBoardQuery(url);
    const videoName = parseVideoQuery(url);

    // Overview: /  without ?board= or ?video=. Renders the empty-state HTML
    // when no boards exist, so the bare canvas template (which only shows
    // "loading…") is never served at the root.
    if (!boardName && !videoName) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(
        renderOverviewHtml(cfg, {
          projectName: options.projectName,
          hubUrl: options.hubUrl,
        }),
      );
      return;
    }

    const canvasPath = resolve(cwd, "canvas.html");
    if (!existsSync(canvasPath)) {
      res.statusCode = 404;
      res.end("canvas.html not found. Run `boardwright init` first.");
      return;
    }
    const raw = await readFile(canvasPath, "utf-8");
    const isRender = /[?&]_render=1(&|$)/.test(url);

    if (videoName) {
      const video = findVideo(cfg, videoName);
      if (!video) {
        res.statusCode = 404;
        res.end(`video "${videoName}" not found in boardwright.config.js`);
        return;
      }
      // Legacy projects scaffolded before videos shipped won't have
      // animations.jsx on disk — copy the shipped template in on demand so
      // the Stage runtime resolves. Idempotent + silent.
      try {
        const { ensureAnimationsJs } = await import("../commands/video-ops.js");
        await ensureAnimationsJs(cwd);
      } catch { /* non-fatal — the video will just crash client-side */ }
      const rendered = renderVideoCanvasHtml(raw, video, isRender);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(rendered);
      return;
    }

    const resolved = boardName ?? cfg.boards[0]?.name ?? "hello";
    const bpLabel = parseBreakpointQuery(url);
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
      setHeaders: (res, path) => {
        res.setHeader("Cache-Control", "no-store");
        if (path.endsWith(".lottie")) {
          res.setHeader("Content-Type", "application/vnd.lottie");
        }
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
    ignored: (p) => {
      if (
        p.includes("/node_modules/") ||
        p.includes("/.git/") ||
        p.includes("/dist/") ||
        p.includes("/.boardwright/") ||
        p === resolve(cwd, ".boardwright") ||
        p.endsWith(".DS_Store")
      ) return true;
      for (const dir of ignoredOutDirs) {
        if (p === dir || p.startsWith(dir + "/")) return true;
      }
      return false;
    },
    ignoreInitial: true,
  });

  let reloadTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingSoft = false;
  let pendingBoards = false;
  let pendingFull = false;
  // When a "soft" reload is scheduled with a scope (frame key like
  // "board:foo" / "video:bar"), we collect those keys here and only broadcast
  // a targeted reload. If any soft call has no scope (or explicit "all"), we
  // fall back to an unscoped reload that refreshes every iframe. This keeps
  // edits to one board's .jsx from re-rendering every other board/video on
  // the overview.
  let pendingAllScope = false;
  const pendingScopedKeys = new Set<string>();
  const scheduleReload = (
    kind: "soft" | "boards" | "full",
    scope?: string,
  ) => {
    if (kind === "soft") {
      pendingSoft = true;
      if (scope) pendingScopedKeys.add(scope);
      else pendingAllScope = true;
    } else if (kind === "boards") pendingBoards = true;
    else if (kind === "full") pendingFull = true;
    if (reloadTimer) clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => {
      const events: { name: string; data: string }[] = [];
      if (pendingFull) {
        events.push({ name: "full-reload", data: "{}" });
      } else {
        if (pendingBoards) events.push({ name: "boards-updated", data: "{}" });
        if (pendingSoft) {
          const data =
            !pendingAllScope && pendingScopedKeys.size > 0
              ? JSON.stringify({
                  scope: "keys",
                  keys: Array.from(pendingScopedKeys),
                })
              : JSON.stringify({ scope: "all" });
          events.push({ name: "reload", data });
        }
      }
      pendingSoft = pendingBoards = pendingFull = false;
      pendingAllScope = false;
      pendingScopedKeys.clear();
      for (const ev of events) {
        for (const client of clients.values()) {
          client.res.write(`event: ${ev.name}\n`);
          client.res.write(`data: ${ev.data}\n\n`);
        }
      }
    }, 80);
  };

  // Classify a changed file path into a reload scope. Only board/video entry
  // files (and video scene files) have a narrow scope — edits to shared
  // components, tokens, or anything else could affect any board, so they
  // trigger an unscoped reload (returned as null). Re-reads the config on
  // every call so renamed entries are picked up without a server restart;
  // failures fall back to unscoped.
  const classifyScope = async (path: string): Promise<string | null> => {
    try {
      const cfg = await loadConfig(cwd);
      for (const b of cfg.boards) {
        if (path === resolve(cwd, b.entry)) return `board:${b.name}`;
      }
      for (const v of cfg.videos ?? []) {
        if (path === resolve(cwd, v.entry)) return `video:${v.name}`;
        for (const s of v.scenes ?? []) {
          if (path === resolve(cwd, s.entry)) return `video:${v.name}`;
        }
      }
    } catch {
      // ignore — config may be transiently invalid during edits.
    }
    return null;
  };

  scheduleReloadRef = scheduleReload;
  classifyScopeRef = classifyScope;

  const tokensSourceAbs = resolve(cwd, TOKENS_SOURCE_REL);
  const tokensOutputAbs = resolve(cwd, "tokens.js");
  const configAbsNew = resolve(cwd, "opendesignr.config.js");
  const configAbsLegacy = resolve(cwd, "boardwright.config.js");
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
    if (path === configAbsNew || path === configAbsLegacy) {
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
    // Attempt to narrow the reload to a single board / video so unrelated
    // iframes don't flicker. Falls back to an unscoped reload (null) for
    // shared files like components/*.jsx or tokens.js — we can't tell which
    // boards depend on them without parsing imports.
    const scope = await classifyScope(path);
    scheduleReload("soft", scope ?? undefined);
  };

  watcher.on("add", onFsChange);
  watcher.on("change", onFsChange);
  watcher.on("unlink", onFsChange);

  const broadcast = (event: string, data = "{}") => {
    for (const client of clients.values()) {
      client.res.write(`event: ${event}\n`);
      client.res.write(`data: ${data}\n\n`);
    }
  };

  app.use("/__opendesignr/generate-image", async (req, res) => {
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end("Method Not Allowed");
      return;
    }
    try {
      const { handleGenerateImageRequest } = await import("./routes/generate-image.js");
      await handleGenerateImageRequest(req, res, cwd, broadcast);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("[generate-image] handler threw:", err);
      if (!res.headersSent) {
        try {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ ok: false, reason: msg }));
        } catch { /* ignore */ }
      } else {
        try { res.end(); } catch { /* ignore */ }
      }
    }
  });

  return {
    url: `http://${host}:${boundPort}`,
    close: async () => {
      await watcher.close();
      for (const client of clients.values()) {
        client.res.end();
      }
      await new Promise<void>((res) => server.close(() => res()));
    },
    broadcast,
  };
}

function parseBoardQuery(url: string): string | null {
  const qIdx = url.indexOf("?");
  if (qIdx === -1) return null;
  const qs = url.slice(qIdx + 1);
  const params = new URLSearchParams(qs);
  return params.get("board");
}

function parseVideoQuery(url: string): string | null {
  const qIdx = url.indexOf("?");
  if (qIdx === -1) return null;
  const params = new URLSearchParams(url.slice(qIdx + 1));
  return params.get("video");
}

function parseBreakpointQuery(url: string): string | null {
  const qIdx = url.indexOf("?");
  if (qIdx < 0) return null;
  const params = new URLSearchParams(url.slice(qIdx + 1));
  const v = params.get("bp");
  return v && v.length > 0 ? v : null;
}

// Runtime stylesheet for layer-state attributes. data-bw-hidden hides the
// element in both editor and render mode (the user marked it hidden — exports
// should honor that). data-bw-locked draws an editor-only dashed hint.
function layerStateCss(isRender: boolean): string {
  const hide = "[data-bw-hidden]{display:none!important}";
  const lock = isRender
    ? ""
    : "[data-bw-locked]{outline:1px dashed rgba(255,200,0,0.45);outline-offset:-1px}";
  return `<style>${hide}${lock}</style>`;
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
  if (template.indexOf("/__opendesignr/bw-runtime.js") === -1) {
    template = template.replace(
      /(<script[^>]*@babel\/standalone[^>]*><\/script>)/,
      '$1\n    <script src="/__opendesignr/bw-runtime.js"></script>',
    );
  }
  const board = findBoard(cfg, boardName) ?? cfg.boards[0];
  if (!board) {
    return template.replace(
      "<!--OPENDESIGNR:BOARD-->",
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
    ? `<meta name="opendesignr:breakpoint" content="${escapeAttr(activeLabel)}" />`
    : "";
  const meta =
    UI_FONT_HEAD +
    `<meta name="opendesignr:board" content="${escapeAttr(
      board.name,
    )}" data-width="${effectiveWidth}" data-height="${effectiveHeight}" />` +
    `<meta name="opendesignr:entry" content="${escapeAttr(board.entry)}" />` +
    bpMeta +
    layerStateCss(isRender);
  // Render mode (Playwright screenshots, PDF, IR capture) — skip all
  // Boardwright overlays (chat drawer button, asset uploader, HUD, reload
  // SSE) so they don't bleed into the captured output.
  const reload = isRender
    ? ""
    : `<script src="/__opendesignr/reload.js"></script>` +
      `<script src="/__opendesignr/chat-ui.js"></script>` +
      `<script src="/__opendesignr/assets-ui.js"></script>`;
  return template
    .replace("<!--OPENDESIGNR:BOARD-->", paramsBootstrap + boardTag)
    .replace("<!--OPENDESIGNR:ANIMATIONS-->", "")
    .replace("<!--OPENDESIGNR:META-->", meta)
    .replace("<!--OPENDESIGNR:RELOAD-->", reload);
}

function renderVideoCanvasHtml(
  template: string,
  video: VideoConfig,
  isRender: boolean,
): string {
  // Same legacy-shim as renderCanvasHtml: rewrite text/babel and inject
  // bw-runtime if missing, so videos work in canvases scaffolded before this
  // feature shipped.
  template = template.replace(
    /type=(["'])text\/babel\1/g,
    'type="text/bw-jsx"',
  );
  if (template.indexOf("/__opendesignr/bw-runtime.js") === -1) {
    template = template.replace(
      /(<script[^>]*@babel\/standalone[^>]*><\/script>)/,
      '$1\n    <script src="/__opendesignr/bw-runtime.js"></script>',
    );
  }

  // Canvases scaffolded before videos shipped don't have the ANIMATIONS
  // placeholder; insert one right before the BOARD slot so the rest of the
  // injection works.
  if (template.indexOf("<!--OPENDESIGNR:ANIMATIONS-->") === -1) {
    template = template.replace(
      "<!--OPENDESIGNR:BOARD-->",
      "<!--OPENDESIGNR:ANIMATIONS-->\n\n    <!--OPENDESIGNR:BOARD-->",
    );
  }

  // Pull in <Stage>, <Sprite>, easings — all the framework primitives.
  // Loaded as bw-jsx so the in-browser transpiler picks it up.
  const animationsTag =
    `<script type="text/bw-jsx" src="animations.jsx"></script>`;

  // Each scene becomes a top-level component via window.<SceneName> register
  // (mirrors how boards expose components). Loaded BEFORE the entry so the
  // entry can reference them.
  const sceneTags = (video.scenes ?? [])
    .map((s) => `<script type="text/bw-jsx" data-scene="${escapeAttr(s.name)}" src="${escapeAttr(s.entry)}"></script>`)
    .join("\n    ");

  // The entry mounts <Stage> and the scene composition root into #root.
  const entryTag =
    `<script type="text/bw-jsx" data-video="${escapeAttr(video.name)}" src="${escapeAttr(video.entry)}"></script>`;

  // Inject BW_VIDEO so the entry can read its own metadata at runtime.
  const paramsBootstrap = `<script>(function(){
    window.BW_VIDEO = ${JSON.stringify({
      name: video.name,
      width: video.width,
      height: video.height,
      duration: video.duration,
      fps: video.fps ?? 30,
    })};
  })();</script>`;

  // Render-mode meta — Stage checks for <meta name="opendesignr:render"> and
  // suppresses chrome (autoplay off, no playback bar, no auto-fit) so frame
  // capture is deterministic.
  const renderMeta = isRender
    ? `<meta name="opendesignr:render" content="1" />`
    : "";

  const meta =
    UI_FONT_HEAD +
    `<meta name="opendesignr:video" content="${escapeAttr(video.name)}" data-width="${video.width}" data-height="${video.height}" data-duration="${video.duration}" data-fps="${video.fps ?? 30}" />` +
    `<meta name="opendesignr:entry" content="${escapeAttr(video.entry)}" />` +
    renderMeta +
    layerStateCss(isRender);

  const reload = isRender
    ? ""
    : `<script src="/__opendesignr/reload.js"></script>` +
      `<script src="/__opendesignr/chat-ui.js"></script>` +
      `<script src="/__opendesignr/assets-ui.js"></script>`;

  return template
    .replace("<!--OPENDESIGNR:ANIMATIONS-->", animationsTag)
    .replace("<!--OPENDESIGNR:BOARD-->", paramsBootstrap + sceneTags + "\n    " + entryTag)
    .replace("<!--OPENDESIGNR:META-->", meta)
    .replace("<!--OPENDESIGNR:RELOAD-->", reload);
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

export function suppressUnused(_req: IncomingMessage): void {}
