import connect from "connect";
import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, resolve } from "node:path";
import {
  clearAnthropicKey,
  clearNvidiaKey,
  clearOpenaiKey,
  clearOpencodeKey,
  CREDENTIALS_FILE,
  maskApiKey,
  readCredentials,
  writeCredentials,
} from "../auth/credentials.js";
import { CODEX_AUTH_PATH, readCodexAuth, spawnCodexLogin, spawnCodexLogout } from "../auth/codex-auth.js";
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { loadConfig } from "../config.js";
import { startDevServer, type DevServer } from "./dev-server.js";
import { methodNotAllowed, readJsonBody, sendJson } from "./http.js";
import {
  readSettings,
  SETTINGS_FILE,
  updateSettings,
  type SettingsPatch,
} from "../settings.js";
import {
  isBoardwrightProject,
  linkWorkspaceProject,
  readWorkspaceRegistry,
  WORKSPACE_REGISTRY,
  MANAGED_PROJECTS_ROOT,
  resolveWorkspaceProject,
  unlinkWorkspaceProject,
  updateWorkspaceProject,
  type WorkspaceProject,
} from "../workspace.js";
import { createManagedProject } from "../commands/projects.js";
import { resolveProviderId, selectProvider, type ProviderId } from "./providers/index.js";
import { readEnv, readEnvFlag } from "../env-alias.js";

export interface HubServer {
  url: string;
  close: () => Promise<void>;
}

export async function startHubServer(options: {
  port: number;
  host: string;
  provider?: string;
}): Promise<HubServer> {
  let providerId = resolveProviderId(options.provider);
  const providerLockedByCli = !!options.provider;
  const app = connect();
  const childServers = new Map<string, DevServer>();
  let boundPort = options.port;
  const hubUrl = () => `http://${options.host}:${boundPort}`;
  const getProviderId = () => providerId;
  const setProviderId = async (next: ProviderId) => {
    if (providerLockedByCli || next === providerId) return;
    providerId = next;
    for (const child of childServers.values()) {
      await child.close();
    }
    childServers.clear();
  };

  app.use("/api/projects", async (req, res) => {
    try {
      setCorsHeaders(res);
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
      await handleProjectsApi(req, res, {
        getProviderId,
        providerLockedByCli,
        hubUrl,
        childServers,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, { ok: false, reason: msg });
    }
  });

  app.use("/api/settings", async (req, res) => {
    try {
      setCorsHeaders(res);
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
      await handleSettingsApi(req, res, {
        getProviderId,
        setProviderId,
        providerLockedByCli,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, { ok: false, reason: msg });
    }
  });

  app.use("/_bw/projects", async (req, res) => {
    try {
      await handleProjectProxy(req, res, {
        getProviderId,
        providerLockedByCli,
        hubUrl,
        childServers,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, reason: msg });
      } else {
        try { res.end(); } catch { /* ignore */ }
      }
    }
  });

  app.use((req, res, next) => {
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    if (path !== "/" && path !== "/index.html") return next();
    const cloud = readEnvFlag("OPENDESIGNR_CLOUD", "BOARDWRIGHT_CLOUD");
    const userIdHeader = req.headers["x-opendesignr-user-id"] ?? req.headers["x-boardwright-user-id"];
    const userId = typeof userIdHeader === "string" ? userIdHeader : undefined;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(renderHubHtml({ cloud, userId }));
  });

  const server = createServer(app);
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(options.port, options.host, resolveListen);
  });
  const addr = server.address();
  boundPort = typeof addr === "object" && addr ? addr.port : options.port;

  return {
    url: hubUrl(),
    close: async () => {
      for (const child of childServers.values()) {
        await child.close();
      }
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    },
  };
}

async function handleProjectProxy(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: {
    getProviderId: () => ProviderId;
    providerLockedByCli: boolean;
    hubUrl: () => string;
    childServers: Map<string, DevServer>;
  },
): Promise<void> {
  const rawUrl = req.url ?? "/";
  const [rawPath, rawQuery = ""] = rawUrl.split("?");
  const parts = (rawPath ?? "/").split("/").filter(Boolean);
  const id = parts.shift();
  if (!id) {
    sendJson(res, 404, { ok: false, reason: "missing project id" });
    return;
  }
  const project = await resolveWorkspaceProject(decodeURIComponent(id));
  const child = await ensureProjectServer(project, ctx);
  const prefix = `/_bw/projects/${encodeURIComponent(project.id)}`;
  const restPath = "/" + parts.map(encodeURIComponentPathSegment).join("/");
  const targetPath = restPath === "/" ? "/" : restPath;
  await proxyToProjectServer(req, res, {
    targetUrl: child.url,
    targetPath: targetPath + (rawQuery ? `?${rawQuery}` : ""),
    prefix,
    workspaceEmbedded: new URLSearchParams(rawQuery).get("__workspace") === "1",
  });
}

function encodeURIComponentPathSegment(segment: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(segment));
  } catch {
    return encodeURIComponent(segment);
  }
}

async function proxyToProjectServer(
  req: IncomingMessage,
  res: ServerResponse,
  opts: {
    targetUrl: string;
    targetPath: string;
    prefix: string;
    workspaceEmbedded: boolean;
  },
): Promise<void> {
  const target = new URL(opts.targetPath, opts.targetUrl);
  await new Promise<void>((resolveProxy, rejectProxy) => {
    const upstream = httpRequest(
      target,
      {
        method: req.method,
        headers: {
          ...req.headers,
          host: target.host,
        },
      },
      (upstreamRes) => {
        const statusCode = upstreamRes.statusCode ?? 502;
        const headers = { ...upstreamRes.headers };
        const contentType = String(headers["content-type"] ?? "");
        const rewrite =
          contentType.includes("text/html") ||
          contentType.includes("javascript") ||
          contentType.includes("text/css");
        const isEventStream = contentType.includes("text/event-stream");

        if (!rewrite || isEventStream) {
          res.writeHead(statusCode, headers);
          upstreamRes.pipe(res);
          upstreamRes.on("end", resolveProxy);
          upstreamRes.on("error", rejectProxy);
          return;
        }

        const chunks: Buffer[] = [];
        upstreamRes.on("data", (chunk) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        upstreamRes.on("end", () => {
          delete headers["content-length"];
          delete headers["content-encoding"];
          const raw = Buffer.concat(chunks).toString("utf-8");
          const body = rewriteProjectResponse(raw, opts.prefix, opts.workspaceEmbedded);
          res.writeHead(statusCode, headers);
          res.end(body);
          resolveProxy();
        });
        upstreamRes.on("error", rejectProxy);
      },
    );
    upstream.on("error", rejectProxy);
    req.pipe(upstream);
  });
}

function rewriteProjectResponse(
  input: string,
  prefix: string,
  workspaceEmbedded: boolean,
): string {
  let out = input
    .replace(/(["'`])\/__boardwright\//g, `$1${prefix}/__opendesignr/`)
    .replace(/(["'`])\/api\/boards/g, `$1${prefix}/api/boards`)
    .replace(/(["'`])\/api\/chat/g, `$1${prefix}/api/chat`)
    .replace(/(["'`])\/api\/import/g, `$1${prefix}/api/import`)
    .replace(/(["'`])\/api\/export/g, `$1${prefix}/api/export`)
    .replace(/(["'`])\/api\/upload/g, `$1${prefix}/api/upload`)
    .replace(/(["'`])\/\?/g, `$1${prefix}/?`)
    // canvas.html ships bare relative script srcs (tokens.js, components/*,
    // boards/*) that resolve against the iframe document URL. Reverse
    // proxies (Next.js + Clerk) sometimes canonicalize the iframe URL by
    // dropping the trailing slash before "?", which re-bases relative paths
    // to /_bw/projects/tokens.js (no UUID) and breaks the in-browser Babel
    // pipeline. Rewrite these specific srcs to absolute project-prefixed
    // paths so resolution no longer depends on the iframe URL shape.
    .replace(/(\bsrc=)(["'])tokens\.js\2/g, `$1$2${prefix}/tokens.js$2`)
    .replace(/(\bsrc=)(["'])components\//g, `$1$2${prefix}/components/`)
    .replace(/(\bsrc=)(["'])boards\//g, `$1$2${prefix}/boards/`)
    .replace(/window\.location\.href = '\/'/g, `window.location.href = '${prefix}/'`)
    .replace(/window\.location\.href = "\/"/g, `window.location.href = "${prefix}/"`)
    .replace(/location\.href = '\/'/g, `location.href = '${prefix}/'`)
    .replace(/location\.href = "\/"/g, `location.href = "${prefix}/"`);
  if (workspaceEmbedded) {
    out = out.replace(
      '<body class="bw-root">',
      '<body class="bw-root bw-workspace-embedded">',
    );
  }
  return out;
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

async function handleProjectsApi(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: {
    getProviderId: () => ProviderId;
    providerLockedByCli: boolean;
    hubUrl: () => string;
    childServers: Map<string, DevServer>;
  },
): Promise<void> {
  const path = (req.url ?? "/").split("?")[0] ?? "/";
  if (req.method === "GET" && (path === "/" || path === "")) {
    const registry = await readWorkspaceRegistry();
    const projects = await Promise.all(registry.projects.map(projectForApi));
    const cloud = readEnvFlag("OPENDESIGNR_CLOUD", "BOARDWRIGHT_CLOUD")
      ? { used: await countCloudProjects(), limit: CLOUD_PROJECT_LIMIT }
      : undefined;
    sendJson(res, 200, { ok: true, projects, ...(cloud ? { cloud } : {}) });
    return;
  }

  if (req.method === "GET" && path === "/browse") {
    const url = new URL(req.url ?? "/browse", "http://localhost");
    const dir = url.searchParams.get("path") || homedir();
    const result = await browseDirectories(dir);
    sendJson(res, 200, { ok: true, ...result });
    return;
  }

  if (req.method === "POST" && path === "/create") {
    const payload = await readJsonBody<{ name?: string; skipSkills?: boolean }>(req);
    if (!payload.name) {
      sendJson(res, 400, { ok: false, reason: "missing name" });
      return;
    }
    if (await cloudProjectLimitReached()) {
      sendJson(res, 402, { ok: false, reason: `Project limit reached (${CLOUD_PROJECT_LIMIT}/${CLOUD_PROJECT_LIMIT}). Free a slot before creating another.` });
      return;
    }
    const skipSkills =
      typeof payload.skipSkills === "boolean"
        ? payload.skipSkills
        : readSettings().home.skipSkillsByDefault;
    const project = await createManagedProject(payload.name, skipSkills);
    sendJson(res, 200, { ok: true, project: await projectForApi(project) });
    return;
  }

  if (req.method === "POST" && path === "/link") {
    const payload = await readJsonBody<{ path?: string }>(req);
    if (!payload.path) {
      sendJson(res, 400, { ok: false, reason: "missing path" });
      return;
    }
    if (await cloudProjectLimitReached()) {
      sendJson(res, 402, { ok: false, reason: `Project limit reached (${CLOUD_PROJECT_LIMIT}/${CLOUD_PROJECT_LIMIT}). Free a slot before linking another.` });
      return;
    }
    const project = await linkWorkspaceProject(payload.path);
    sendJson(res, 200, { ok: true, project: await projectForApi(project) });
    return;
  }

  if (req.method === "POST" && path === "/open") {
    const payload = await readJsonBody<{ id?: string }>(req);
    if (!payload.id) {
      sendJson(res, 400, { ok: false, reason: "missing id" });
      return;
    }
    const project = await resolveWorkspaceProject(payload.id);
    const child = await ensureProjectServer(project, ctx);
    await updateWorkspaceProject(project.id, {
      lastOpenedAt: new Date().toISOString(),
      archived: false,
    });
    sendJson(res, 200, {
      ok: true,
      url: child.url,
      embedUrl: `${child.url}/?__hub=1`,
      workspaceUrl: `/_bw/projects/${encodeURIComponent(project.id)}/?__workspace=1`,
    });
    return;
  }

  if (req.method === "POST" && path === "/preview") {
    const payload = await readJsonBody<{ id?: string }>(req);
    if (!payload.id) {
      sendJson(res, 400, { ok: false, reason: "missing id" });
      return;
    }
    const project = await resolveWorkspaceProject(payload.id);
    await ensureProjectServer(project, ctx);
    const cfg = await loadConfig(project.path);
    const first = cfg.boards[0];
    // Always go through the hub's same-origin /_bw/projects/<id>/... proxy.
    // The child server binds to 127.0.0.1 inside its (potentially
    // containerised) host and is unreachable from the user's browser when
    // boardwright runs behind a reverse proxy (cloud). Same-origin URLs work
    // in both local and cloud setups.
    const prefix = `/_bw/projects/${encodeURIComponent(project.id)}`;
    const url = first
      ? `${prefix}/?board=${encodeURIComponent(first.name)}`
      : `${prefix}/`;
    sendJson(res, 200, { ok: true, url, board: first?.name ?? null });
    return;
  }

  if (req.method === "PATCH" && path === "/update") {
    const payload = await readJsonBody<{ id?: string; name?: string; archived?: boolean }>(req);
    if (!payload.id) {
      sendJson(res, 400, { ok: false, reason: "missing id" });
      return;
    }
    const project = await updateWorkspaceProject(payload.id, {
      name: payload.name,
      archived: payload.archived,
    });
    sendJson(res, 200, { ok: true, project: await projectForApi(project) });
    return;
  }

  if (req.method === "POST" && path === "/unlink") {
    const payload = await readJsonBody<{ id?: string }>(req);
    if (!payload.id) {
      sendJson(res, 400, { ok: false, reason: "missing id" });
      return;
    }
    const child = ctx.childServers.get(payload.id);
    if (child) {
      await child.close();
      ctx.childServers.delete(payload.id);
    }
    await unlinkWorkspaceProject(payload.id);
    sendJson(res, 200, { ok: true });
    return;
  }

  methodNotAllowed(res, true);
}

async function handleSettingsApi(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: {
    getProviderId: () => ProviderId;
    setProviderId: (id: ProviderId) => Promise<void>;
    providerLockedByCli: boolean;
  },
): Promise<void> {
  const path = (req.url ?? "/").split("?")[0] ?? "/";
  if (req.method === "GET" && (path === "/" || path === "")) {
    sendJson(res, 200, {
      ok: true,
      settings: readSettings(),
      auth: authSnapshot(),
      paths: {
        settings: SETTINGS_FILE,
        credentials: CREDENTIALS_FILE,
        workspace: WORKSPACE_REGISTRY,
      },
      runtime: {
        activeProvider: ctx.getProviderId(),
        providerLockedByCli: ctx.providerLockedByCli,
      },
      env: envSnapshot(),
    });
    return;
  }

  if (req.method === "PATCH" && (path === "/" || path === "")) {
    const payload = await readJsonBody<SettingsPatch>(req);
    if (payload.defaultProvider !== undefined && !isProviderId(payload.defaultProvider)) {
      sendJson(res, 400, { ok: false, reason: "invalid defaultProvider" });
      return;
    }
    const settings = updateSettings(payload);
    await ctx.setProviderId(settings.defaultProvider);
    sendJson(res, 200, {
      ok: true,
      settings,
      runtime: {
        activeProvider: ctx.getProviderId(),
        providerLockedByCli: ctx.providerLockedByCli,
      },
    });
    return;
  }

  if (req.method === "POST" && path === "/auth/key") {
    const payload = await readJsonBody<{ provider?: string; key?: string }>(req);
    if (!payload.provider || !payload.key) {
      sendJson(res, 400, { ok: false, reason: "provider and key required" });
      return;
    }
    const provider = payload.provider;
    const key = payload.key.trim();
    if (!key) {
      sendJson(res, 400, { ok: false, reason: "key required" });
      return;
    }
    if (provider === "claude") {
      if (!key.startsWith("sk-ant-")) {
        sendJson(res, 400, { ok: false, reason: "Anthropic key must start with sk-ant-" });
        return;
      }
      writeCredentials({ anthropic_api_key: key });
      // resolveApiKey() reads env first, then file. If the env was set at
      // boot (cloud tenants do this from KMS-decrypted creds), it would
      // shadow the new file key. Mirror into the live env so subsequent
      // agent-SDK spawns inherit it.
      // sk-ant-oat01-* are Claude.ai subscription OAuth tokens (set via
      // `claude setup-token`), not API keys. The SDK rejects them as
      // ANTHROPIC_API_KEY but accepts them as CLAUDE_CODE_OAUTH_TOKEN —
      // pick the right env var by prefix and clear the other so they
      // don't fight.
      if (key.startsWith("sk-ant-oat")) {
        process.env.CLAUDE_CODE_OAUTH_TOKEN = key;
        delete process.env.ANTHROPIC_API_KEY;
      } else {
        process.env.ANTHROPIC_API_KEY = key;
        delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
      }
    } else if (provider === "nvidia") {
      if (!key.startsWith("nvapi-")) {
        sendJson(res, 400, { ok: false, reason: "NVIDIA key must start with nvapi-" });
        return;
      }
      writeCredentials({ nvidia_api_key: key });
      process.env.NVIDIA_API_KEY = key;
    } else if (provider === "opencode") {
      writeCredentials({ opencode_api_key: key });
      process.env.OPENDESIGNR_OPENCODE_API_KEY = key;
      process.env.BOARDWRIGHT_OPENCODE_API_KEY = key;
    } else if (provider === "codex") {
      writeCredentials({ openai_api_key: key });
      updateSettings({ providers: { codex: { useApiKey: true } } });
      process.env.OPENAI_API_KEY = key;
    } else if (provider === "codex_auth") {
      // ChatGPT subscription auth bundle (~/.codex/auth.json). The OSS
      // codex provider hardcodes homedir()/.codex/auth.json — we write
      // there directly. In cloud the marketing route also POSTs a copy
      // to control-plane for durability across container restarts.
      let parsed: unknown;
      try {
        parsed = JSON.parse(key);
      } catch {
        sendJson(res, 400, { ok: false, reason: "auth.json must be valid JSON" });
        return;
      }
      const tokens = (parsed as { tokens?: { refresh_token?: string } }).tokens;
      if (!tokens || typeof tokens.refresh_token !== "string" || !tokens.refresh_token) {
        sendJson(res, 400, {
          ok: false,
          reason: "auth.json must contain tokens.refresh_token (ChatGPT subscription bundle)",
        });
        return;
      }
      try {
        mkdirSync(dirname(CODEX_AUTH_PATH), { recursive: true, mode: 0o700 });
        const tmp = `${CODEX_AUTH_PATH}.tmp`;
        writeFileSync(tmp, key, { mode: 0o600 });
        renameSync(tmp, CODEX_AUTH_PATH);
      } catch (err) {
        sendJson(res, 500, { ok: false, reason: `failed to write auth.json: ${(err as Error).message}` });
        return;
      }
      // With subscription auth in place, force off api-key mode so the
      // SDK uses the OAuth bundle instead of any stray OPENAI_API_KEY.
      updateSettings({ providers: { codex: { useApiKey: false } } });
    } else {
      sendJson(res, 400, { ok: false, reason: "invalid provider" });
      return;
    }
    sendJson(res, 200, { ok: true, auth: authSnapshot(), settings: readSettings() });
    return;
  }

  if (req.method === "DELETE" && path === "/auth/key") {
    const payload = await readJsonBody<{ provider?: string }>(req);
    if (payload.provider === "claude") {
      clearAnthropicKey();
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
    } else if (payload.provider === "nvidia") {
      clearNvidiaKey();
      delete process.env.NVIDIA_API_KEY;
      delete process.env.NVIDIA_NIM_API_KEY;
    } else if (payload.provider === "opencode") {
      clearOpencodeKey();
      delete process.env.OPENDESIGNR_OPENCODE_API_KEY;
      delete process.env.BOARDWRIGHT_OPENCODE_API_KEY;
    } else if (payload.provider === "codex") {
      clearOpenaiKey();
      updateSettings({ providers: { codex: { useApiKey: false } } });
      delete process.env.OPENAI_API_KEY;
    } else if (payload.provider === "codex_auth") {
      try { unlinkSync(CODEX_AUTH_PATH); } catch { /* already gone */ }
    } else {
      sendJson(res, 400, { ok: false, reason: "invalid provider" });
      return;
    }
    sendJson(res, 200, { ok: true, auth: authSnapshot(), settings: readSettings() });
    return;
  }

  if (req.method === "POST" && path === "/auth/codex-login") {
    const code = await spawnCodexLogin();
    sendJson(res, code === 0 ? 200 : 500, {
      ok: code === 0,
      auth: authSnapshot(),
      reason: code === 0 ? undefined : `codex login exited with code ${code}`,
    });
    return;
  }

  if (req.method === "POST" && path === "/auth/codex-logout") {
    clearOpenaiKey();
    updateSettings({ providers: { codex: { useApiKey: false } } });
    const code = await spawnCodexLogout();
    sendJson(res, code === 0 ? 200 : 500, {
      ok: code === 0,
      auth: authSnapshot(),
      settings: readSettings(),
      reason: code === 0 ? undefined : `codex logout exited with code ${code}`,
    });
    return;
  }

  if (req.method === "POST" && path === "/provider-check") {
    const payload = await readJsonBody<{ provider?: string }>(req);
    const providerId = isProviderId(payload.provider) ? payload.provider : ctx.getProviderId();
    const provider = selectProvider(providerId);
    const preflight = await provider.preflight();
    sendJson(res, 200, { ok: true, provider: providerId, preflight });
    return;
  }

  methodNotAllowed(res, true);
}

function authSnapshot(): Record<string, unknown> {
  const creds = readCredentials();
  const codex = readCodexAuth();
  return {
    claude: authEntry({
      stored: creds.anthropic_api_key,
      env: process.env.ANTHROPIC_API_KEY,
      envName: "ANTHROPIC_API_KEY",
    }),
    nvidia: authEntry({
      stored: creds.nvidia_api_key,
      env: process.env.NVIDIA_API_KEY ?? process.env.NVIDIA_NIM_API_KEY,
      envName: process.env.NVIDIA_API_KEY ? "NVIDIA_API_KEY" : process.env.NVIDIA_NIM_API_KEY ? "NVIDIA_NIM_API_KEY" : undefined,
    }),
    opencode: (() => {
      const envKey = readEnv("OPENDESIGNR_OPENCODE_API_KEY", "BOARDWRIGHT_OPENCODE_API_KEY");
      const envName = process.env.OPENDESIGNR_OPENCODE_API_KEY
        ? "OPENDESIGNR_OPENCODE_API_KEY"
        : process.env.BOARDWRIGHT_OPENCODE_API_KEY
          ? "BOARDWRIGHT_OPENCODE_API_KEY"
          : undefined;
      return authEntry({
        stored: creds.opencode_api_key,
        env: envKey,
        envName,
      });
    })(),
    codex: {
      apiKey: authEntry({
        stored: creds.openai_api_key,
        env: process.env.OPENAI_API_KEY,
        envName: "OPENAI_API_KEY",
      }),
      oauth: codex,
    },
  };
}

function authEntry(input: {
  stored?: string;
  env?: string;
  envName?: string;
}): {
  configured: boolean;
  source: "env" | "stored" | "none";
  masked: string | null;
  envName?: string;
} {
  const source = input.env ? "env" : input.stored ? "stored" : "none";
  const raw = input.env ?? input.stored ?? "";
  return {
    configured: source !== "none",
    source,
    masked: raw ? maskApiKey(raw) : null,
    ...(source === "env" && input.envName ? { envName: input.envName } : {}),
  };
}

function envSnapshot(): Record<string, boolean> {
  const has = (newKey: string, oldKey: string): boolean =>
    !!process.env[newKey] || !!process.env[oldKey];
  return {
    ANTHROPIC_API_KEY: !!process.env.ANTHROPIC_API_KEY,
    OPENDESIGNR_CLAUDE_MODEL: has("OPENDESIGNR_CLAUDE_MODEL", "BOARDWRIGHT_CLAUDE_MODEL"),
    OPENAI_API_KEY: !!process.env.OPENAI_API_KEY,
    OPENDESIGNR_CODEX_USE_API_KEY: has("OPENDESIGNR_CODEX_USE_API_KEY", "BOARDWRIGHT_CODEX_USE_API_KEY"),
    OPENDESIGNR_CODEX_MODEL: has("OPENDESIGNR_CODEX_MODEL", "BOARDWRIGHT_CODEX_MODEL"),
    NVIDIA_API_KEY: !!process.env.NVIDIA_API_KEY,
    NVIDIA_NIM_API_KEY: !!process.env.NVIDIA_NIM_API_KEY,
    OPENDESIGNR_NVIDIA_MODEL: has("OPENDESIGNR_NVIDIA_MODEL", "BOARDWRIGHT_NVIDIA_MODEL"),
    OPENDESIGNR_NVIDIA_BASE_URL: has("OPENDESIGNR_NVIDIA_BASE_URL", "BOARDWRIGHT_NVIDIA_BASE_URL"),
    OPENDESIGNR_OPENCODE_API_KEY: has("OPENDESIGNR_OPENCODE_API_KEY", "BOARDWRIGHT_OPENCODE_API_KEY"),
    OPENDESIGNR_OPENCODE_MODEL: has("OPENDESIGNR_OPENCODE_MODEL", "BOARDWRIGHT_OPENCODE_MODEL"),
    OPENDESIGNR_OPENCODE_BASE_URL: has("OPENDESIGNR_OPENCODE_BASE_URL", "BOARDWRIGHT_OPENCODE_BASE_URL"),
  };
}

function isProviderId(value: unknown): value is ProviderId {
  return value === "claude" || value === "codex" || value === "nvidia" || value === "opencode";
}

async function browseDirectories(inputPath: string): Promise<{
  path: string;
  parent: string | null;
  isProject: boolean;
  entries: Array<{ name: string; path: string; isProject: boolean }>;
}> {
  const abs = resolvePathForBrowse(inputPath);
  const info = await stat(abs);
  if (!info.isDirectory()) throw new Error(`${abs} is not a directory`);
  const entries = await readdir(abs, { withFileTypes: true });
  const visibleDirs = entries.filter(
    (entry) => entry.isDirectory() && !entry.name.startsWith("."),
  );
  const [dirsFlags, rootIsProject] = await Promise.all([
    Promise.all(
      visibleDirs.map((entry) => isBoardwrightProject(resolve(abs, entry.name))),
    ),
    isBoardwrightProject(abs),
  ]);
  const dirs = visibleDirs
    .map((entry, i) => ({
      name: entry.name,
      path: resolve(abs, entry.name),
      isProject: dirsFlags[i] ?? false,
    }))
    .sort((a, b) => Number(b.isProject) - Number(a.isProject) || a.name.localeCompare(b.name));
  return {
    path: abs,
    parent: dirname(abs) === abs ? null : dirname(abs),
    isProject: rootIsProject,
    entries: dirs,
  };
}

function resolvePathForBrowse(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (!trimmed || trimmed === "~") return homedir();
  if (trimmed.startsWith("~/")) return resolve(homedir(), trimmed.slice(2));
  return isAbsolute(trimmed) ? resolve(trimmed) : resolve(homedir(), trimmed);
}

async function ensureProjectServer(
  project: WorkspaceProject,
  ctx: {
    getProviderId: () => ProviderId;
    providerLockedByCli: boolean;
    hubUrl: () => string;
    childServers: Map<string, DevServer>;
  },
): Promise<DevServer> {
  const existing = ctx.childServers.get(project.id);
  if (existing) return existing;
  const server = await startDevServer({
    cwd: project.path,
    port: 0,
    // 127.0.0.1, not "localhost". Node resolves "localhost" to ::1 first on
    // dual-stack hosts, and minimal Linux containers (e.g. our Playwright
    // base) commonly fail listen on ::1 with EADDRINUSE. Pinning IPv4
    // matches what hub binds on its own listener and is loopback-only either way.
    host: "127.0.0.1",
    providerId: ctx.getProviderId(),
    providerLockedByCli: ctx.providerLockedByCli,
    projectName: project.name,
    hubUrl: ctx.hubUrl(),
  });
  ctx.childServers.set(project.id, server);
  return server;
}

async function projectForApi(
  project: WorkspaceProject,
): Promise<WorkspaceProject & { exists: boolean }> {
  return { ...project, exists: await isBoardwrightProject(project.path) };
}

// Cloud-mode project cap. The cloud control-plane sets this per-tenant based
// on the user's plan (Free=3, Pro=effectively unlimited). Local users never
// see this — `cloudProjectLimitReached` returns early when OPENDESIGNR_CLOUD!=1.
const CLOUD_PROJECT_LIMIT = (() => {
  const raw = Number(readEnv("OPENDESIGNR_CLOUD_PROJECT_LIMIT", "BOARDWRIGHT_CLOUD_PROJECT_LIMIT"));
  return Number.isFinite(raw) && raw > 0 ? raw : 3;
})();

async function countCloudProjects(): Promise<number> {
  try {
    const entries = await readdir(MANAGED_PROJECTS_ROOT, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory() && !e.name.startsWith(".")).length;
  } catch {
    return 0;
  }
}

async function cloudProjectLimitReached(): Promise<boolean> {
  if (!readEnvFlag("OPENDESIGNR_CLOUD", "BOARDWRIGHT_CLOUD")) return false;
  return (await countCloudProjects()) >= CLOUD_PROJECT_LIMIT;
}

function renderHubHtml(ctx?: { cloud: boolean; userId?: string }): string {
  const cloud = !!ctx?.cloud;
  const userId = (ctx?.userId ?? "").replace(/[^a-zA-Z0-9_-]/g, "");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Boardwright Home</title>
    <style>
      :root {
        color-scheme: light;
        --bg: #f6f1e7;
        --ink: #11100d;
        --muted: rgba(17,16,13,0.58);
        --line: rgba(17,16,13,0.12);
        --panel: rgba(255,253,247,0.82);
        --blue: #0038d8;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background:
          radial-gradient(circle at 20% 12%, rgba(0,56,216,0.16), transparent 28%),
          linear-gradient(135deg, #fbf7ed, var(--bg) 54%, #ece1cf);
        color: var(--ink);
        font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      body.workspace-open {
        overflow: hidden;
        background: #ece8df;
      }
      body.workspace-open main { display: none; }
      main { width: min(1180px, calc(100vw - 48px)); margin: 0 auto; padding: 42px 0 60px; }
      header { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin-bottom: 30px; }
      h1 { margin: 0; font-size: clamp(38px, 7vw, 84px); letter-spacing: -0.07em; line-height: 0.9; }
      .eyebrow { font-size: 12px; text-transform: uppercase; letter-spacing: 0.18em; color: var(--blue); font-weight: 750; margin-bottom: 14px; }
      .sub { margin: 14px 0 0; max-width: 620px; color: var(--muted); font-size: 16px; line-height: 1.55; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: flex-end; }
      button, input, select {
        border: 1px solid var(--line);
        border-radius: 14px;
        background: rgba(255,255,255,0.72);
        color: var(--ink);
        padding: 11px 14px;
        font: inherit;
      }
      button { cursor: pointer; font-weight: 720; }
      button.primary { background: var(--blue); color: white; border-color: var(--blue); }
      button.ghost { background: rgba(255,255,255,0.42); }
      button:disabled, input:disabled {
        cursor: not-allowed;
        opacity: 0.62;
      }
      button[aria-busy="true"] {
        position: relative;
        color: rgba(255,255,255,0.78);
      }
      button[aria-busy="true"]::before {
        content: "";
        width: 13px;
        height: 13px;
        border: 2px solid rgba(255,255,255,0.42);
        border-top-color: #fff;
        border-radius: 999px;
        display: inline-block;
        vertical-align: -2px;
        margin-right: 8px;
        animation: spin 0.72s linear infinite;
      }
      @keyframes spin { to { transform: rotate(360deg); } }
      .toolbar {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto auto;
        gap: 10px;
        margin-bottom: 18px;
      }
      #search { width: 100%; }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
      .card {
        min-height: 310px;
        padding: 12px;
        border: 1px solid var(--line);
        border-radius: 24px;
        background: var(--panel);
        box-shadow: 0 18px 60px rgba(55,43,24,0.11);
        backdrop-filter: blur(18px);
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .thumb {
        height: 138px;
        border: 1px solid var(--line);
        border-radius: 18px;
        overflow: hidden;
        background:
          linear-gradient(135deg, rgba(0,56,216,0.12), rgba(255,255,255,0.66)),
          radial-gradient(circle at 70% 30%, rgba(17,16,13,0.12), transparent 36%);
        position: relative;
        margin-bottom: 14px;
      }
      .thumb iframe {
        width: 300%;
        height: 300%;
        border: 0;
        transform: scale(0.333);
        transform-origin: 0 0;
        pointer-events: none;
        background: white;
      }
      .thumb span {
        position: absolute;
        left: 12px;
        bottom: 10px;
        font-size: 11px;
        color: var(--muted);
      }
      .card h2 { margin: 0; font-size: 23px; letter-spacing: -0.04em; }
      .path { color: var(--muted); font-size: 12px; line-height: 1.45; overflow-wrap: anywhere; margin-top: 9px; }
      .meta { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
      .pill { border: 1px solid var(--line); border-radius: 999px; padding: 5px 8px; font-size: 11px; color: var(--muted); background: rgba(255,255,255,0.5); }
      .card-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 20px; }
      .card-actions button { min-width: 0; padding: 9px 10px; border-radius: 12px; font-size: 13px; }
      .missing { opacity: 0.58; }
      .empty { border: 1px dashed var(--line); border-radius: 24px; padding: 34px; color: var(--muted); text-align: center; }
      dialog { border: 0; border-radius: 24px; padding: 0; width: min(560px, calc(100vw - 40px)); background: #fffaf0; color: var(--ink); box-shadow: 0 24px 100px rgba(0,0,0,0.22); }
      dialog::backdrop { background: rgba(14,13,18,0.28); backdrop-filter: blur(5px); }
      .modal { padding: 22px; }
      .modal h3 { margin: 0 0 10px; font-size: 22px; letter-spacing: -0.03em; }
      .modal p { margin: 0 0 16px; color: var(--muted); }
      .modal input { width: 100%; margin-bottom: 12px; }
      .modal-actions { display: flex; gap: 10px; justify-content: flex-end; }
      #error { margin: 0 0 14px; color: #a12616; font-size: 13px; min-height: 18px; }
      #settings-error { margin: 0; color: #a12616; font-size: 13px; min-height: 18px; }
      .browser { display: none; border: 1px solid var(--line); border-radius: 16px; padding: 10px; margin: 0 0 12px; max-height: 280px; overflow: auto; background: rgba(255,255,255,0.44); }
      .browser.is-visible { display: block; }
      .browser-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
      .browser-path { flex: 1; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
      .dir-row { width: 100%; display: flex; justify-content: space-between; align-items: center; margin-top: 6px; text-align: left; background: rgba(255,255,255,0.54); }
      .dir-row strong { font-size: 13px; }
      .dir-row span { font-size: 11px; color: var(--muted); }
      #workspace {
        position: fixed;
        inset: 0;
        display: none;
        background: #f7f5ef;
      }
      body.workspace-open #workspace { display: block; }
      #workspace-tabs {
        position: fixed;
        inset: 0 0 auto 0;
        height: 34px;
        display: flex;
        align-items: end;
        gap: 2px;
        padding: 0 8px;
        background: #e9e4dc;
        border-bottom: 1px solid var(--line);
        z-index: 10;
      }
      .workspace-home,
      .workspace-add,
      .workspace-tab {
        height: 28px;
        border-radius: 8px 8px 0 0;
        border: 1px solid var(--line);
        border-bottom: 0;
        background: rgba(255,253,248,0.52);
        color: var(--muted);
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 0 10px;
        font-size: 12px;
      }
      .workspace-home,
      .workspace-add {
        width: 34px;
        justify-content: center;
        padding: 0;
      }
      .workspace-tab {
        max-width: 220px;
        min-width: 142px;
        justify-content: space-between;
        padding: 0 6px 0 10px;
      }
      .workspace-tab.is-active {
        background: #fffdf8;
        color: var(--ink);
        font-weight: 720;
      }
      .workspace-tab-main {
        min-width: 0;
        flex: 1;
        border: 0;
        background: transparent;
        color: inherit;
        padding: 0;
        text-align: left;
        font: inherit;
        font-weight: inherit;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .workspace-close {
        width: 18px;
        height: 18px;
        border: 0;
        border-radius: 6px;
        padding: 0;
        background: transparent;
        color: inherit;
        font-size: 14px;
        line-height: 1;
      }
      .workspace-close:hover { background: rgba(17,16,13,0.08); }
      #workspace-frames {
        position: fixed;
        inset: 34px 0 0 0;
      }
      .workspace-frame {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        border: 0;
        display: none;
        background: white;
      }
      .workspace-frame.is-active { display: block; }
      .picker-list {
        display: grid;
        gap: 8px;
        max-height: 360px;
        overflow: auto;
      }
      .picker-row {
        width: 100%;
        text-align: left;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 10px;
        align-items: center;
      }
      .picker-row strong { display: block; font-size: 14px; }
      .picker-row span { display: block; color: var(--muted); font-size: 11px; overflow-wrap: anywhere; margin-top: 2px; }
      .settings-modal { width: min(840px, calc(100vw - 36px)); }
      .settings-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; margin-bottom: 16px; }
      .settings-head p { margin: 4px 0 0; }
      .settings-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 14px 0; }
      .settings-card { border: 1px solid var(--line); border-radius: 16px; padding: 14px; background: rgba(255,255,255,0.5); }
      .settings-card h4 { margin: 0 0 8px; font-size: 15px; letter-spacing: -0.02em; }
      .settings-card label, .settings-row label { display: grid; gap: 6px; color: var(--muted); font-size: 12px; margin-top: 10px; }
      .settings-card input, .settings-card select, .settings-row input, .settings-row select { width: 100%; padding: 9px 10px; border-radius: 10px; font-size: 13px; }
      .settings-card input[type="checkbox"], .settings-row input[type="checkbox"] { width: auto; }
      .settings-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
      .settings-actions button { border-radius: 10px; padding: 8px 10px; font-size: 12px; }
      .status-line { color: var(--muted); font-size: 12px; min-height: 18px; }
      .settings-row { border-top: 1px solid var(--line); padding-top: 14px; margin-top: 14px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .path-list { color: var(--muted); font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
      @media (max-width: 760px) {
        main { width: min(100vw - 28px, 1180px); padding-top: 26px; }
        header { display: block; }
        .actions { justify-content: flex-start; margin-top: 22px; }
        .toolbar { grid-template-columns: 1fr; }
        .settings-grid, .settings-row { grid-template-columns: 1fr; }
      }
    </style>
  </head>
  <body>
    <main>
      <header>
        <div>
          <div class="eyebrow">Boardwright Home</div>
          <h1>Every canvas,<br />one desk.</h1>
          <p class="sub">Create managed Boardwright projects, link existing canvas folders, and open each project without re-running init for every design.</p>
        </div>
        <div class="actions">
          <button class="primary" id="new-project">New project</button>
          <button class="ghost" id="link-project">Link existing</button>
          <button class="ghost" id="settings-open" title="Settings">Settings</button>
        </div>
      </header>
      <div class="toolbar">
        <input id="search" placeholder="Search projects..." autocomplete="off" />
        <button id="refresh">Refresh</button>
        <button id="show-archived">Show archived</button>
        <span id="project-quota" class="pill" hidden></span>
      </div>
      <section class="grid" id="projects"></section>
    </main>

    <section id="workspace" aria-label="Boardwright workspace">
      <div id="workspace-tabs">
        <button class="workspace-home" id="workspace-home" title="Boardwright Home">⌂</button>
        <div id="workspace-tab-list"></div>
        <button class="workspace-add" id="workspace-add" title="Open another canvas">＋</button>
      </div>
      <div id="workspace-frames"></div>
    </section>

    <dialog id="project-modal">
      <form class="modal" id="project-form">
        <h3 id="modal-title">New project</h3>
        <p id="modal-copy">Creates a managed project under ~/Boardwright.</p>
        <input id="modal-input" autocomplete="off" />
        <div class="browser" id="folder-browser">
          <div class="browser-head">
            <button id="browser-parent" type="button">Up</button>
            <div class="browser-path" id="browser-path"></div>
          </div>
          <div id="browser-list"></div>
        </div>
        <div id="error"></div>
        <div class="modal-actions">
          <button id="modal-cancel" type="button">Cancel</button>
          <button id="modal-submit" class="primary" type="button">Create</button>
        </div>
      </form>
    </dialog>

    <dialog id="settings-modal" class="settings-modal">
      <div class="modal">
        <div class="settings-head">
          <div>
            <h3>Settings</h3>
            <p>Manage chat providers, credentials, and Home preferences.</p>
          </div>
          <button id="settings-close" type="button">Close</button>
        </div>
        <div id="settings-error"></div>
        ${cloud ? `<section class="settings-card" id="cloud-card">
          <h4>Cloud account</h4>
          <div class="status-line">Signed in as <code>${userId || "(loading)"}</code></div>
          <div class="status-line">Personal access tokens authenticate the local <code>boardwright cloud</code> CLI.</div>
          <div class="settings-actions">
            <input id="cloud-token-name" placeholder="laptop, work mac, …" autocomplete="off" />
            <button id="cloud-token-issue" type="button">Generate token</button>
          </div>
          <pre id="cloud-token-revealed" hidden></pre>
          <div id="cloud-token-list" class="path-list">Loading tokens…</div>
        </section>` : ""}
        <label>Default provider
          <select id="settings-default-provider">
            <option value="claude">Claude</option>
            <option value="codex">Codex</option>
            <option value="opencode">OpenCode Go</option>
          </select>
        </label>
        <div class="settings-grid" id="provider-settings"></div>
        <div class="settings-row">
          <label>Theme
            <select id="settings-theme">
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label><span><input id="settings-show-archived" type="checkbox" /> Show archived by default</span></label>
          <label><span><input id="settings-preview-autoload" type="checkbox" /> Load project previews automatically</span></label>
          <label><span><input id="settings-skip-skills" type="checkbox" /> Skip skills for new projects</span></label>
        </div>
        <div class="settings-row">
          <div>
            <h4>Storage</h4>
            <div class="path-list" id="settings-paths"></div>
          </div>
          <div>
            <h4>Runtime</h4>
            <div class="path-list" id="settings-runtime"></div>
          </div>
        </div>
      </div>
    </dialog>

    <dialog id="project-picker">
      <div class="modal">
        <h3>Open canvas</h3>
        <p>Pick a Boardwright project to add as a workspace tab.</p>
        <input id="picker-search" placeholder="Search projects..." autocomplete="off" />
        <div class="picker-list" id="picker-list"></div>
        <div class="modal-actions">
          <button id="picker-cancel" type="button">Cancel</button>
        </div>
      </div>
    </dialog>

    <script>
      var BOARDWRIGHT_CLOUD = ${cloud ? "true" : "false"};
      var projects = [];
      var showArchived = false;
      var mode = "create";
      var modal = document.getElementById("project-modal");
      var modalTitle = document.getElementById("modal-title");
      var modalCopy = document.getElementById("modal-copy");
      var modalInput = document.getElementById("modal-input");
      var modalSubmit = document.getElementById("modal-submit");
      var modalCancel = document.getElementById("modal-cancel");
      var projectForm = document.getElementById("project-form");
      var errorEl = document.getElementById("error");
      var search = document.getElementById("search");
      var editingProject = null;
      var browserEl = document.getElementById("folder-browser");
      var browserPath = document.getElementById("browser-path");
      var browserList = document.getElementById("browser-list");
      var browserParent = document.getElementById("browser-parent");
      var currentBrowsePath = "";
      var modalBusy = false;
      var openTabs = [];
      var activeProjectId = "";
      var frameById = {};
      var workspace = document.getElementById("workspace");
      var workspaceFrames = document.getElementById("workspace-frames");
      var workspaceTabList = document.getElementById("workspace-tab-list");
      var picker = document.getElementById("project-picker");
      var pickerSearch = document.getElementById("picker-search");
      var pickerList = document.getElementById("picker-list");
      var settingsModal = document.getElementById("settings-modal");
      var settingsError = document.getElementById("settings-error");
      var providerSettings = document.getElementById("provider-settings");
      var settingsDefaultProvider = document.getElementById("settings-default-provider");
      var settingsTheme = document.getElementById("settings-theme");
      var settingsShowArchived = document.getElementById("settings-show-archived");
      var settingsPreviewAutoload = document.getElementById("settings-preview-autoload");
      var settingsSkipSkills = document.getElementById("settings-skip-skills");
      var settingsPaths = document.getElementById("settings-paths");
      var settingsRuntime = document.getElementById("settings-runtime");
      var settingsState = null;
      var WORKSPACE_STATE_KEY = "boardwright:home:workspace:v1";
      var restoreAfterLoad = true;

      function esc(s) {
        return String(s).replace(/[&<>"]/g, function(c) {
          return c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;";
        });
      }
      function applyCloudQuota(cloud) {
        var badge = document.getElementById("project-quota");
        var newBtn = document.getElementById("new-project");
        var linkBtn = document.getElementById("link-project");
        if (!cloud) { badge.hidden = true; newBtn.disabled = false; linkBtn.disabled = false; return; }
        var atLimit = cloud.used >= cloud.limit;
        badge.hidden = false;
        badge.textContent = cloud.used + "/" + cloud.limit + (atLimit ? " — limit reached" : " projects");
        newBtn.disabled = atLimit;
        linkBtn.disabled = atLimit;
      }
      async function api(path, init) {
        var res = await fetch("/api/projects" + path, init);
        var data = await res.json().catch(function(){ return null; });
        if (!data || !data.ok) throw new Error((data && (data.reason || data.error)) || "HTTP " + res.status);
        return data;
      }
      async function settingsApi(path, init) {
        var res = await fetch("/api/settings" + path, init);
        var data = await res.json().catch(function(){ return null; });
        if (!data || !data.ok) throw new Error((data && (data.reason || data.error)) || "HTTP " + res.status);
        return data;
      }
      async function load() {
        try {
          settingsState = await settingsApi("/");
          applySettingsToUi();
        } catch (_) {}
        var data = await api("/");
        projects = data.projects || [];
        applyCloudQuota(data.cloud);
        reconcileWorkspaceTabs();
        render();
        renderWorkspaceTabs();
        if (restoreAfterLoad) {
          restoreAfterLoad = false;
          restoreWorkspaceState().catch(function(e){ console.warn("restore workspace failed", e); });
        }
        if (!picker.open) return;
        renderPicker();
      }
      function readWorkspaceState() {
        try {
          var raw = localStorage.getItem(WORKSPACE_STATE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch (_) {
          return null;
        }
      }
      function saveWorkspaceState() {
        try {
          localStorage.setItem(WORKSPACE_STATE_KEY, JSON.stringify({
            openTabs: openTabs,
            activeProjectId: activeProjectId,
            workspaceOpen: document.body.classList.contains("workspace-open"),
          }));
        } catch (_) {}
      }
      function reconcileWorkspaceTabs() {
        var before = openTabs.join("|") + "::" + activeProjectId;
        var valid = {};
        for (var i = 0; i < projects.length; i++) {
          if (projects[i].exists && !projects[i].archived) valid[projects[i].id] = true;
        }
        openTabs = openTabs.filter(function(id){ return !!valid[id]; });
        if (activeProjectId && !valid[activeProjectId]) activeProjectId = openTabs[0] || "";
        Object.keys(frameById).forEach(function(id) {
          if (!valid[id]) {
            frameById[id].remove();
            delete frameById[id];
          }
        });
        var after = openTabs.join("|") + "::" + activeProjectId;
        if (before !== after) saveWorkspaceState();
      }
      async function restoreWorkspaceState() {
        var saved = readWorkspaceState();
        if (!saved || !saved.workspaceOpen) return;
        var ids = Array.isArray(saved.openTabs) ? saved.openTabs : [];
        var validIds = ids.filter(function(id) {
          var p = projectById(id);
          return p && p.exists && !p.archived;
        });
        if (validIds.length === 0) return;
        for (var i = 0; i < validIds.length; i++) {
          await openProjectTab(validIds[i], { focus: false, save: false });
        }
        var active = validIds.indexOf(saved.activeProjectId) >= 0 ? saved.activeProjectId : validIds[validIds.length - 1];
        activateProjectTab(active, { focus: true, save: false });
        saveWorkspaceState();
      }
      function projectById(id) {
        return projects.find(function(p){ return p.id === id; }) || null;
      }
      function setWorkspaceOpen(open, opts) {
        document.body.classList.toggle("workspace-open", !!open);
        workspace.hidden = !open;
        if (!opts || opts.save !== false) saveWorkspaceState();
      }
      function renderWorkspaceTabs() {
        if (!workspaceTabList) return;
        workspaceTabList.innerHTML = openTabs.map(function(id) {
          var p = projectById(id);
          if (!p) return "";
          return '<div class="workspace-tab ' + (id === activeProjectId ? 'is-active' : '') + '" data-workspace-tab="' + esc(id) + '">' +
            '<button class="workspace-tab-main" data-workspace-tab="' + esc(id) + '">' + esc(p.name) + '</button>' +
            '<button class="workspace-close" data-close-tab="' + esc(id) + '" title="Close tab">×</button>' +
          '</div>';
        }).join("");
      }
      function activateProjectTab(id, opts) {
        activeProjectId = id;
        var frames = workspaceFrames.querySelectorAll(".workspace-frame");
        for (var i = 0; i < frames.length; i++) {
          frames[i].classList.toggle("is-active", frames[i].getAttribute("data-project-id") === id);
        }
        setWorkspaceOpen(true, { save: false });
        renderWorkspaceTabs();
        if (!opts || opts.focus !== false) {
          try { frameById[id] && frameById[id].focus(); } catch (_) {}
        }
        if (!opts || opts.save !== false) saveWorkspaceState();
      }
      async function openProjectTab(id, opts) {
        var p = projectById(id);
        if (!p || !p.exists) return;
        if (openTabs.indexOf(id) < 0) openTabs.push(id);
        if (!frameById[id]) {
          var frame = document.createElement("iframe");
          frame.className = "workspace-frame";
          frame.setAttribute("data-project-id", id);
          frame.setAttribute("tabindex", "0");
          frame.title = p.name;
          workspaceFrames.appendChild(frame);
          frameById[id] = frame;
          var data = await api("/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) });
          frame.src = data.workspaceUrl || data.embedUrl || data.url;
        }
        activateProjectTab(id, opts);
      }
      function closeProjectTab(id) {
        openTabs = openTabs.filter(function(x){ return x !== id; });
        var frame = frameById[id];
        if (frame) {
          frame.remove();
          delete frameById[id];
        }
        if (activeProjectId === id) {
          activeProjectId = openTabs[openTabs.length - 1] || "";
        }
        if (activeProjectId) activateProjectTab(activeProjectId);
        else {
          setWorkspaceOpen(false, { save: false });
          renderWorkspaceTabs();
          saveWorkspaceState();
        }
      }
      function renderPicker() {
        var q = (pickerSearch.value || "").toLowerCase();
        var list = projects.filter(function(p) {
          if (p.archived || !p.exists) return false;
          return !q || p.name.toLowerCase().indexOf(q) >= 0 || p.path.toLowerCase().indexOf(q) >= 0;
        });
        pickerList.innerHTML = list.map(function(p) {
          return '<button class="picker-row" data-picker-open="' + esc(p.id) + '">' +
            '<span><strong>' + esc(p.name) + '</strong><span>' + esc(p.path) + '</span></span>' +
            '<span class="pill">' + (openTabs.indexOf(p.id) >= 0 ? 'open' : 'open tab') + '</span>' +
          '</button>';
        }).join("") || '<div class="empty">No projects available.</div>';
      }
      function openPicker() {
        renderPicker();
        picker.showModal();
        setTimeout(function(){ pickerSearch.focus(); }, 30);
      }
      async function loadSettings() {
        settingsState = await settingsApi("/");
        applySettingsToUi();
        renderSettings();
        if (BOARDWRIGHT_CLOUD) await loadCloudTokens().catch(function(e){ settingsError.textContent = e.message || String(e); });
      }
      async function cloudTokenApi(path, init) {
        var opts = init || {};
        opts.credentials = "same-origin";
        var res = await fetch("/api/cloud-tokens" + path, opts);
        if (!res.ok) throw new Error("cloud-tokens HTTP " + res.status);
        return res.json().catch(function(){ return null; });
      }
      async function loadCloudTokens() {
        var listEl = document.getElementById("cloud-token-list");
        if (!listEl) return;
        var body = await cloudTokenApi("", { cache: "no-store" });
        var active = (body && body.tokens || []).filter(function(t){ return !t.revokedAt; });
        listEl.replaceChildren();
        if (!active.length) { listEl.appendChild(Object.assign(document.createElement("em"), { textContent: "No active tokens." })); return; }
        active.forEach(function(t) {
          var row = document.createElement("div");
          row.className = "cloud-token-row";
          row.appendChild(Object.assign(document.createElement("strong"), { textContent: t.name }));
          var metaText = " · " + new Date(t.createdAt).toLocaleDateString() + (t.lastUsedAt ? " · used " + new Date(t.lastUsedAt).toLocaleDateString() : " · unused");
          row.appendChild(Object.assign(document.createElement("span"), { className: "muted", textContent: metaText }));
          var btn = Object.assign(document.createElement("button"), { type: "button", textContent: "Revoke" });
          btn.setAttribute("data-cloud-token-revoke", t.id);
          row.appendChild(btn);
          listEl.appendChild(row);
        });
      }
      async function issueCloudToken() {
        var nameInput = document.getElementById("cloud-token-name");
        var revealed = document.getElementById("cloud-token-revealed");
        var body = await cloudTokenApi("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: (nameInput.value || "").trim() || "boardwright cli" }) });
        revealed.textContent = "Copy now — shown once:\\n" + body.plaintext;
        revealed.hidden = false;
        nameInput.value = "";
        await loadCloudTokens();
      }
      async function revokeCloudToken(id) {
        if (!confirm("Revoke this token? Any CLI using it will be locked out.")) return;
        await cloudTokenApi("/" + encodeURIComponent(id), { method: "DELETE" });
        await loadCloudTokens();
      }
      function providerLabel(id) {
        return id === "claude" ? "Claude" : id === "codex" ? "Codex" : id === "nvidia" ? "NVIDIA NIM" : "OpenCode Go";
      }
      function authText(id) {
        if (!settingsState || !settingsState.auth) return "Unknown";
        if (id === "codex") {
          var apiKey = settingsState.auth.codex && settingsState.auth.codex.apiKey;
          var oauth = settingsState.auth.codex && settingsState.auth.codex.oauth;
          if (apiKey && apiKey.configured) return "API key " + apiKey.source + " " + (apiKey.masked || "");
          if (oauth && oauth.authenticated) return "OAuth " + (oauth.mode || "authenticated");
          return "Not connected";
        }
        var a = settingsState.auth[id];
        if (!a || !a.configured) return "Not connected";
        return a.source + " " + (a.masked || "") + (a.envName ? " (" + a.envName + ")" : "");
      }
      function applySettingsToUi() {
        var s = settingsState && settingsState.settings;
        if (!s) return;
        showArchived = !!s.home.showArchived;
        document.getElementById("show-archived").textContent = showArchived ? "Hide archived" : "Show archived";
      }
      function renderSettings() {
        var s = settingsState && settingsState.settings;
        if (!s) return;
        settingsDefaultProvider.value = s.defaultProvider;
        settingsTheme.value = s.home.theme;
        settingsShowArchived.checked = !!s.home.showArchived;
        settingsPreviewAutoload.checked = !!s.home.previewAutoload;
        settingsSkipSkills.checked = !!s.home.skipSkillsByDefault;
        var locked = settingsState.runtime && settingsState.runtime.providerLockedByCli;
        settingsDefaultProvider.disabled = !!locked;
        var env = settingsState.env || {};
        providerSettings.innerHTML = ["claude", "codex", "opencode"].map(function(id) {
          var cfg = s.providers[id] || {};
          var extra = "";
          if (id === "opencode") {
            var modelEnv = env.BOARDWRIGHT_OPENCODE_MODEL;
            var baseEnv = env.BOARDWRIGHT_OPENCODE_BASE_URL;
            extra =
              '<label>Model' + (modelEnv ? ' (env override active)' : '') + '<input data-setting-model="' + id + '" value="' + esc(cfg.model || "") + '"' + (modelEnv ? ' disabled' : '') + ' /></label>' +
              '<label>Base URL' + (baseEnv ? ' (env override active)' : '') + '<input data-setting-base-url="' + id + '" value="' + esc(cfg.baseUrl || "") + '"' + (baseEnv ? ' disabled' : '') + ' /></label>';
          }
          if (id === "codex") {
            extra =
              '<label><span><input data-codex-api-key-mode type="checkbox" ' + (s.providers.codex.useApiKey ? 'checked' : '') + ' /> Use API-key mode</span></label>' +
              '<div class="settings-actions"><button data-codex-login type="button">OAuth login</button><button data-codex-logout type="button">Logout</button></div>' +
              '<label>Subscription auth.json<textarea data-codex-auth-input rows="4" placeholder="Paste contents of ~/.codex/auth.json" autocomplete="off" spellcheck="false"></textarea></label>' +
              '<div class="settings-actions">' +
                '<button data-codex-auth-save type="button">Save subscription auth</button>' +
                '<button data-codex-auth-clear type="button">Clear subscription auth</button>' +
              '</div>';
          }
          return '<div class="settings-card">' +
            '<h4>' + providerLabel(id) + '</h4>' +
            '<div class="status-line">' + esc(authText(id)) + '</div>' +
            '<label>API key<input data-key-input="' + id + '" type="password" placeholder="Overwrite stored key" autocomplete="off" /></label>' +
            extra +
            '<div class="settings-actions">' +
              '<button data-save-key="' + id + '" type="button">Save key</button>' +
              '<button data-remove-key="' + id + '" type="button">Remove key</button>' +
              '<button data-check-provider="' + id + '" type="button">Check</button>' +
            '</div>' +
          '</div>';
        }).join("");
        settingsPaths.innerHTML =
          "settings: " + esc(settingsState.paths.settings) + "<br />" +
          "credentials: " + esc(settingsState.paths.credentials) + "<br />" +
          "workspace: " + esc(settingsState.paths.workspace);
        settingsRuntime.innerHTML =
          "active provider: " + esc(settingsState.runtime.activeProvider) + "<br />" +
          "provider source: " + (locked ? "CLI override" : "settings");
      }
      async function patchSettings(patch) {
        var data = await settingsApi("/", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        settingsState.settings = data.settings;
        settingsState.runtime = data.runtime;
        applySettingsToUi();
        renderSettings();
        render();
      }
      async function openSettings() {
        settingsError.textContent = "";
        await loadSettings();
        settingsModal.showModal();
      }
      function forwardShortcutToActiveFrame(ev) {
        if (!document.body.classList.contains("workspace-open")) return;
        if (!activeProjectId) return;
        if (picker.open || modal.open) return;
        var target = ev.target;
        var inField = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
        if (inField) return;
        var frame = frameById[activeProjectId];
        if (!frame || document.activeElement === frame) return;
        try {
          var doc = frame.contentDocument;
          if (!doc) return;
          var forwarded = new KeyboardEvent("keydown", {
            key: ev.key,
            code: ev.code,
            altKey: ev.altKey,
            ctrlKey: ev.ctrlKey,
            metaKey: ev.metaKey,
            shiftKey: ev.shiftKey,
            bubbles: true,
            cancelable: true,
          });
          doc.dispatchEvent(forwarded);
          if (forwarded.defaultPrevented) ev.preventDefault();
        } catch (_) {}
      }
      function render() {
        var q = (search.value || "").toLowerCase();
        var list = projects.filter(function(p) {
          if (!showArchived && p.archived) return false;
          return !q || p.name.toLowerCase().indexOf(q) >= 0 || p.path.toLowerCase().indexOf(q) >= 0;
        });
        var root = document.getElementById("projects");
        if (list.length === 0) {
          root.innerHTML = '<div class="empty">No projects here yet. Create a managed project or link an existing canvas folder.</div>';
          return;
        }
        root.innerHTML = list.map(function(p) {
          return '<article class="card ' + (!p.exists ? 'missing' : '') + '">' +
            '<div><div class="thumb" data-preview="' + esc(p.id) + '"><span>Loading preview...</span></div>' +
            '<h2>' + esc(p.name) + '</h2><div class="path">' + esc(p.path) + '</div>' +
            '<div class="meta"><span class="pill">' + esc(p.kind) + '</span><span class="pill">' + (p.exists ? 'ready' : 'missing') + '</span>' + (p.archived ? '<span class="pill">archived</span>' : '') + '</div></div>' +
            '<div class="card-actions">' +
              '<button class="primary" data-open="' + esc(p.id) + '"' + (!p.exists ? ' disabled' : '') + '>Open</button>' +
              '<button data-rename="' + esc(p.id) + '">Rename</button>' +
              '<button data-archive="' + esc(p.id) + '">' + (p.archived ? 'Restore' : 'Archive') + '</button>' +
              '<button data-unlink="' + esc(p.id) + '">Unlink</button>' +
            '</div>' +
          '</article>';
        }).join("");
        var autoload = !settingsState || !settingsState.settings || settingsState.settings.home.previewAutoload !== false;
        if (autoload) hydratePreviews();
      }
      async function hydratePreviews() {
        var nodes = document.querySelectorAll("[data-preview]");
        for (var i = 0; i < nodes.length; i++) {
          (async function(node) {
            var id = node.getAttribute("data-preview");
            if (!id || node.getAttribute("data-loaded")) return;
            node.setAttribute("data-loaded", "1");
            try {
              var data = await api("/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: id }) });
              node.innerHTML = '<iframe src="' + esc(data.url) + '"></iframe>';
            } catch (e) {
              node.innerHTML = '<span>Preview unavailable</span>';
            }
          })(nodes[i]);
        }
      }
      async function browse(path) {
        var res = await fetch("/api/projects/browse?path=" + encodeURIComponent(path || ""));
        var data = await res.json().catch(function(){ return null; });
        if (!data || !data.ok) throw new Error((data && data.reason) || "Could not browse folder");
        currentBrowsePath = data.path;
        browserPath.textContent = data.path;
        browserParent.disabled = !data.parent;
        browserParent.setAttribute("data-path", data.parent || "");
        var html = "";
        if (data.isProject) {
          html += '<button type="button" class="dir-row primary" data-select-path="' + esc(data.path) + '"><strong>Select this Boardwright project</strong><span>boardwright.config.js found</span></button>';
        }
        html += (data.entries || []).map(function(entry) {
          return '<button type="button" class="dir-row" data-browse-path="' + esc(entry.path) + '"><strong>' + esc(entry.name) + '</strong><span>' + (entry.isProject ? 'Boardwright project' : 'Folder') + '</span></button>';
        }).join("");
        browserList.innerHTML = html || '<div class="path">No folders here.</div>';
      }
      function openModal(nextMode, project) {
        mode = nextMode;
        editingProject = project || null;
        setModalBusy(false);
        errorEl.textContent = "";
        modalInput.value = "";
        browserEl.classList.remove("is-visible");
        if (mode === "create") {
          modalTitle.textContent = "New project";
          modalCopy.textContent = "Creates a managed project under ~/Boardwright.";
          modalInput.placeholder = "Launch graphics";
          modalSubmit.textContent = "Create";
        } else if (mode === "link") {
          modalTitle.textContent = "Link existing";
          modalCopy.textContent = "Browse to an existing Boardwright canvas, or paste an absolute path.";
          modalInput.placeholder = "/Users/you/designs/my-canvas";
          modalSubmit.textContent = "Link";
          browserEl.classList.add("is-visible");
          browse("").catch(function(e){ errorEl.textContent = e.message || String(e); });
        } else {
          modalTitle.textContent = "Rename project";
          modalCopy.textContent = "Change the display name in Boardwright Home. Files stay where they are.";
          modalInput.placeholder = "Project name";
          modalInput.value = project ? project.name : "";
          modalSubmit.textContent = "Rename";
        }
        modal.showModal();
        setTimeout(function(){ modalInput.focus(); }, 30);
      }
      function busyLabel() {
        if (mode === "create") return "Creating...";
        if (mode === "link") return "Linking...";
        return "Renaming...";
      }
      function idleLabel() {
        if (mode === "create") return "Create";
        if (mode === "link") return "Link";
        return "Rename";
      }
      function setModalBusy(nextBusy) {
        modalBusy = !!nextBusy;
        modalSubmit.disabled = modalBusy;
        modalInput.disabled = modalBusy;
        modalCancel.disabled = modalBusy;
        modalSubmit.setAttribute("aria-busy", modalBusy ? "true" : "false");
        modalSubmit.textContent = modalBusy ? busyLabel() : idleLabel();
      }
      document.getElementById("new-project").onclick = function(){ openModal("create"); };
      document.getElementById("link-project").onclick = function(){ openModal("link"); };
      document.getElementById("settings-open").onclick = function(){ openSettings().catch(function(e){ alert(e.message || String(e)); }); };
      document.getElementById("settings-close").onclick = function(){ settingsModal.close(); };
      if (BOARDWRIGHT_CLOUD) {
        var cloudIssue = document.getElementById("cloud-token-issue");
        if (cloudIssue) cloudIssue.onclick = function(){
          settingsError.textContent = "";
          issueCloudToken().catch(function(e){ settingsError.textContent = e.message || String(e); });
        };
        var cloudList = document.getElementById("cloud-token-list");
        if (cloudList) cloudList.addEventListener("click", function(ev) {
          var t = ev.target && ev.target.closest ? ev.target.closest("[data-cloud-token-revoke]") : null;
          if (!t) return;
          settingsError.textContent = "";
          revokeCloudToken(t.getAttribute("data-cloud-token-revoke")).catch(function(e){ settingsError.textContent = e.message || String(e); });
        });
      }
      settingsDefaultProvider.onchange = function(){
        patchSettings({ defaultProvider: settingsDefaultProvider.value }).catch(function(e){ settingsError.textContent = e.message || String(e); });
      };
      settingsTheme.onchange = function(){
        patchSettings({ home: { theme: settingsTheme.value } }).catch(function(e){ settingsError.textContent = e.message || String(e); });
      };
      settingsShowArchived.onchange = function(){
        patchSettings({ home: { showArchived: settingsShowArchived.checked } }).catch(function(e){ settingsError.textContent = e.message || String(e); });
      };
      settingsPreviewAutoload.onchange = function(){
        patchSettings({ home: { previewAutoload: settingsPreviewAutoload.checked } }).catch(function(e){ settingsError.textContent = e.message || String(e); });
      };
      settingsSkipSkills.onchange = function(){
        patchSettings({ home: { skipSkillsByDefault: settingsSkipSkills.checked } }).catch(function(e){ settingsError.textContent = e.message || String(e); });
      };
      document.getElementById("workspace-home").onclick = function(){ setWorkspaceOpen(false); };
      document.getElementById("workspace-add").onclick = openPicker;
      document.getElementById("picker-cancel").onclick = function(){ picker.close(); };
      pickerSearch.oninput = renderPicker;
      modalCancel.onclick = function(){ if (!modalBusy) modal.close(); };
      modal.addEventListener("cancel", function(ev) {
        if (modalBusy) ev.preventDefault();
      });
      projectForm.addEventListener("submit", function(ev) {
        ev.preventDefault();
        if (!modalBusy) modalSubmit.click();
      });
      browserParent.onclick = function(){ var p = browserParent.getAttribute("data-path"); if (p) browse(p).catch(function(e){ errorEl.textContent = e.message || String(e); }); };
      document.getElementById("refresh").onclick = load;
      document.getElementById("show-archived").onclick = function(){
        showArchived = !showArchived;
        this.textContent = showArchived ? "Hide archived" : "Show archived";
        render();
      };
      search.oninput = render;
      document.addEventListener("keydown", forwardShortcutToActiveFrame);
      modalSubmit.onclick = async function() {
        if (modalBusy) return;
        var value = (modalInput.value || "").trim();
        if (!value) { errorEl.textContent = mode === "create" ? "Enter a project name." : "Enter a path."; return; }
        errorEl.textContent = "";
        setModalBusy(true);
        try {
          if (mode === "create") await api("/create", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: value }) });
          else if (mode === "link") await api("/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: value }) });
          else await api("/update", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingProject && editingProject.id, name: value }) });
          modal.close();
          await load();
        } catch (e) {
          errorEl.textContent = e && e.message ? e.message : String(e);
        } finally {
          setModalBusy(false);
        }
      };
      providerSettings.addEventListener("change", async function(ev) {
        var t = ev.target;
        if (!t || !t.getAttribute) return;
        var modelId = t.getAttribute("data-setting-model");
        var baseId = t.getAttribute("data-setting-base-url");
        if (t.getAttribute("data-codex-api-key-mode") !== null) {
          await patchSettings({ providers: { codex: { useApiKey: !!t.checked } } }).catch(function(e){ settingsError.textContent = e.message || String(e); });
        } else if (modelId) {
          var p = { providers: {} };
          p.providers[modelId] = { model: t.value };
          await patchSettings(p).catch(function(e){ settingsError.textContent = e.message || String(e); });
        } else if (baseId) {
          var b = { providers: {} };
          b.providers[baseId] = { baseUrl: t.value };
          await patchSettings(b).catch(function(e){ settingsError.textContent = e.message || String(e); });
        }
      });
      providerSettings.addEventListener("click", async function(ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest("[data-save-key],[data-remove-key],[data-check-provider],[data-codex-login],[data-codex-logout],[data-codex-auth-save],[data-codex-auth-clear]") : ev.target;
        if (!t || !t.getAttribute) return;
        settingsError.textContent = "";
        var saveId = t.getAttribute("data-save-key");
        var removeId = t.getAttribute("data-remove-key");
        var checkId = t.getAttribute("data-check-provider");
        try {
          if (t.getAttribute("data-codex-auth-save") !== null) {
            var ta = providerSettings.querySelector("[data-codex-auth-input]");
            var raw = ta && ta.value ? ta.value.trim() : "";
            if (!raw) throw new Error("Paste your ~/.codex/auth.json first.");
            await settingsApi("/auth/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "codex_auth", key: raw }) });
            if (ta) ta.value = "";
            await loadSettings();
            return;
          } else if (t.getAttribute("data-codex-auth-clear") !== null) {
            await settingsApi("/auth/key", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: "codex_auth" }) });
            await loadSettings();
            return;
          }
          if (saveId) {
            var input = providerSettings.querySelector('[data-key-input="' + saveId + '"]');
            var key = input && input.value ? input.value.trim() : "";
            if (!key) throw new Error("Enter a key first.");
            await settingsApi("/auth/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: saveId, key: key }) });
            if (input) input.value = "";
            await loadSettings();
          } else if (removeId) {
            await settingsApi("/auth/key", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: removeId }) });
            await loadSettings();
          } else if (checkId) {
            var result = await settingsApi("/provider-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: checkId }) });
            settingsError.textContent = result.preflight && result.preflight.ok ? providerLabel(checkId) + " ready." : ((result.preflight && (result.preflight.reason + " " + result.preflight.howto)) || "Provider check failed.");
          } else if (t.getAttribute("data-codex-login") !== null) {
            await settingsApi("/auth/codex-login", { method: "POST" });
            await loadSettings();
          } else if (t.getAttribute("data-codex-logout") !== null) {
            await settingsApi("/auth/codex-logout", { method: "POST" });
            await loadSettings();
          }
        } catch (e) {
          settingsError.textContent = e && e.message ? e.message : String(e);
        }
      });
      document.addEventListener("click", async function(ev) {
        var t = ev.target && ev.target.closest ? ev.target.closest("[data-open],[data-rename],[data-archive],[data-unlink],[data-browse-path],[data-select-path],[data-workspace-tab],[data-close-tab],[data-picker-open]") : ev.target;
        if (!t || !t.getAttribute) return;
        var openId = t.getAttribute("data-open");
        var archiveId = t.getAttribute("data-archive");
        var unlinkId = t.getAttribute("data-unlink");
        var renameId = t.getAttribute("data-rename");
        var browsePath = t.getAttribute("data-browse-path");
        var selectPath = t.getAttribute("data-select-path");
        var workspaceTabId = t.getAttribute("data-workspace-tab");
        var closeTabId = t.getAttribute("data-close-tab");
        var pickerOpenId = t.getAttribute("data-picker-open");
        try {
          if (closeTabId) {
            ev.stopPropagation();
            closeProjectTab(closeTabId);
          } else if (workspaceTabId) {
            activateProjectTab(workspaceTabId);
          } else if (pickerOpenId) {
            picker.close();
            await openProjectTab(pickerOpenId);
          } else if (browsePath) {
            await browse(browsePath);
          } else if (selectPath) {
            modalInput.value = selectPath;
          } else if (openId) {
            t.textContent = "Opening...";
            t.disabled = true;
            await openProjectTab(openId);
          } else if (renameId) {
            var renameProject = projects.find(function(x){ return x.id === renameId; });
            openModal("rename", renameProject);
          } else if (archiveId) {
            var p = projects.find(function(x){ return x.id === archiveId; });
            await api("/update", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: archiveId, archived: !(p && p.archived) }) });
            await load();
          } else if (unlinkId) {
            if (!confirm("Unlink this project from Boardwright Home? Files are not deleted.")) return;
            await api("/unlink", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: unlinkId }) });
            closeProjectTab(unlinkId);
            await load();
          }
        } catch (e) {
          alert(e && e.message ? e.message : String(e));
          await load();
        }
      });
      load().catch(function(e){ document.getElementById("projects").innerHTML = '<div class="empty">' + esc(e.message || e) + '</div>'; });
    </script>
  </body>
</html>`;
}
