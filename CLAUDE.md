# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run build      # tsup bundle → dist/cli.js (the published binary)
npm run dev        # tsup --watch; rebuilds dist/ on every src/ change
```

No test runner, linter, or formatter is wired up. Type-checking happens implicitly via tsup/tsc (strict mode, `tsconfig.json`). Node ≥ 20 is required.

### Manually exercising the CLI during development

The package's bin points at `./dist/cli.js`, so after `npm run build` you can run `node dist/cli.js <subcommand>` from this repo — or scaffold a throwaway canvas elsewhere and run it there:

```bash
node dist/cli.js init /tmp/canvas-test
cd /tmp/canvas-test && npm install
node /Volumes/T7/github/opendesignr/dist/cli.js serve
```

The canvas project is where boards live; **this repo is only the tool**. Don't add boards to `template/` expecting to see them — `template/` is shipped verbatim by `init`.

## Architecture

OpenDesignr is **two layers**:

1. **This repo (the CLI)** — TypeScript in `src/`, bundled to `dist/cli.js`. Commands are registered in `src/cli.ts` and dispatched to handlers in `src/commands/`.
2. **The scaffolded canvas project** (produced by `opendesignr init` from `template/`) — a standalone directory with `opendesignr.config.js`, `boards/*.jsx`, `components/*.jsx`, `tokens/tokens.json`. This is where the user / agent iterates.

Most non-obvious design choices cluster around making layer 2 a **zero-build, browser-only React environment** that an AI agent can drive.

### The zero-build canvas

`template/canvas.html` loads React 18, ReactDOM, and `@babel/standalone` from unpkg, then `<script type="text/babel" src="...">` tags for `tokens.js`, `components/*.jsx`, and the chosen board. Babel transpiles each file in-browser; there is deliberately **no bundler**.

Components register themselves on `window.*` (e.g. `window.Box = Box`). Boards read them back (`const { Box } = window`) without `import`. This is what makes the surface area discoverable — an agent can grep `components/` and know exactly what's available globally.

### The dev server (`src/server/dev-server.ts`)

A `connect`-based HTTP server with three responsibilities:

- **Serves the canvas project as static files** (scoped to the user's `cwd`, not this repo).
- **Injects three things into `canvas.html` per-request**: the selected board's `<script>` tag, a `<meta name="boardwright:board">` for the HUD, and `/__opendesignr/reload.js` which opens an SSE connection to `/__opendesignr/events`.
- **Watches the project** with chokidar; any `.jsx` / tokens / config change triggers an SSE `reload` event.

**Soft reload** is deliberate (see `RELOAD_SCRIPT` in `dev-server.ts`): instead of `location.reload()`, it re-fetches every user script, wraps each in an IIFE (so top-level `const`s don't collide with the originals), re-executes them, and swaps `#root` for a fresh DOM node. This preserves the chat drawer / overview state across edits. Full reload is the fallback if anything throws.

**Iframe SSE constraint**: the overview page hosts each board in an iframe; HTTP/1.1 caps 6 concurrent connections per origin. Iframes **must not** open their own EventSource — the parent overview owns the SSE and forwards events via `postMessage` (`{__bw: 1, kind: 'reload' | ...}`). `RELOAD_SCRIPT` branches on `window.top !== window` to enforce this.

### The overview (`src/server/overview.ts`)

One giant HTML+JS blob served at `/` when no `?board=X` is set. Pan/zoom canvas with every board embedded as an iframe. The right-side panel reads `window.BOARD_CONTROLS` from each iframe (via `postMessage`) and renders live sliders / color pickers; changes flow back as `{kind: 'set-params'}` messages.

### Source mutation (no AST)

OpenDesignr deliberately does not depend on Babel server-side. Two modules implement JSX editing via text scanning:

- `src/server/style-patch.ts` — merges a `style={{...}}` prop into a JSX open tag located via a text hint. Used by the overview's "Save" button.
- `src/server/source-ops.ts` — finds a full element range (open tag + matching close tag) by balancing same-name tag depth. Used by Controls-panel delete / duplicate / copy / paste / group.

Both refuse ambiguous hints rather than guessing. If you're tempted to parse JSX "properly," read those files first — the text-only approach is a load-bearing constraint (ships zero parser to the user canvas, works on any JSX-ish code).

### Tokens pipeline (`src/tokens/sync.ts`)

`tokens/tokens.json` is the source of truth (Style Dictionary shape, `{value: "..."}` leaves). The dev server calls `syncTokens()` on boot and on any file change, flattening the JSON and writing `tokens.js` as `window.TOKENS = {...}`. Boards read `window.TOKENS`. `tokens.js` is auto-generated — don't hand-edit it.

### Rendering (`src/render/capture.ts`)

A shared Playwright Chromium instance. `capture()` opens `<serverUrl>/?board=X&_render=1` in a context sized to the board, waits for `#root` to have children (React must have mounted), clears the auto-fit `transform: scale(...)` applied in `canvas.html`, and screenshots with an explicit `clip` for pixel-exact output. The MCP `render_board` tool wraps this and returns both the image and the saved path.

### MCP server (`src/mcp/server.ts`)

Stdio transport, four tools: `list_boards`, `get_tokens`, `watch_url`, `render_board`. Two things to know:

- **stdout is sacred** — `console.log`/`.info`/`.warn` are rerouted to stderr so they don't corrupt JSON-RPC framing. Any new code added here must use `writeErr(...)` (or `process.stderr.write`) rather than `console.log`.
- **Persistent dev server per session**: `ensureDevServer` lazily starts a server on a random 9000-range port on the first tool call and keeps it alive until stdin closes. `watch_url` returns that URL so the human can open it in a browser and watch the canvas change while the agent edits + renders.

### Chat drawer (`src/server/chat.ts`, `chat-ui.ts`)

The browser chat UI (injected at `/__opendesignr/chat-ui.js`) POSTs to `/api/chat`, which proxies through `@anthropic-ai/claude-agent-sdk`. This means the drawer **reuses the user's Claude Code subscription credentials** — no API key required in the default path. `opendesignr auth` exists for users who want to supply an explicit `ANTHROPIC_API_KEY` instead (stored in `~/.opendesignr/credentials.json`, mode 0600).

The `query()` call passes `settingSources: ['project']` — that's what makes the SDK pick up skills from `<cwd>/.claude/skills/*/SKILL.md` in the user's canvas. If you change this flag, skills silently stop working; there's no runtime error.

### Skills (`template/.claude/skills/*`, `src/commands/skills.ts`)

Two OpenDesignr-authored skills ship in `template/` and are scaffolded into every canvas by `init`:

- `opendesignr-system` — canvas conventions, CLI usage, BOARD_CONTROLS, JSX well-formedness.
- `opendesignr-tokens` — token discipline.

`src/commands/skills.ts` exposes a curated catalog (frontend-design, web-design-guidelines, react-best-practices) and shells out to `npx skills add <url>` to install them into the user's `.claude/skills/`. When adding a new curated skill, just add an entry to `CATALOG` in that file — no other wiring needed, since the SDK auto-discovers whatever lands in the directory.

`MAIN_SYSTEM_APPEND` in `chat.ts` is deliberately terse — it just names the skills Claude should consult. Long prose belongs in a SKILL.md, not the system prompt (pays caching dividends and lets users override by editing the skill file).

### Board CRUD (`src/commands/board-ops.ts` + add / duplicate / rename / resize / remove)

All board names must match `/^[a-z][a-z0-9-]*$/` (kebab-case). `toPascalCase` converts a name to a React function name. `rename` updates the config entry, the file name, **and** the function name inside the JSX — keep that triple-sync in mind when modifying these commands.

## Conventions in this codebase

- ESM only (`"type": "module"`); imports use explicit `.js` extensions even when pointing at `.ts` files (required by `moduleResolution: "Bundler"` + Node ESM emit).
- `strict: true` TypeScript; avoid `any`, prefer narrow types or `unknown` + a type guard.
- The CLI is one-file-per-subcommand under `src/commands/`. New subcommands: add the handler there, wire it up in `src/cli.ts`.
- When adding behavior that touches the user's canvas project, resolve paths from the passed-in `cwd` — never from `process.cwd()` directly (the MCP server is often invoked with `--cwd <elsewhere>`).

## Cloud parity rules

The cloud version (`app.opendesignr.dev`) is a thin SaaS shell that runs **this exact CLI**, unmodified, inside per-project Fly Machines. Pixel and behavior parity between local `opendesignr home` and cloud depend on a small set of env-var seams. Treat these as load-bearing; don't bypass them.

**Env-var alias bridge.** Each seam below is read via `src/env-alias.ts`'s `readEnv()` helper, which checks the new `OPENDESIGNR_*` name first, then falls back to the legacy `BOARDWRIGHT_*` name (with a one-line stderr deprecation warning when only the legacy is set). This keeps existing tenant containers and shell setups working through the rename. Cloud-side emitters should migrate to `OPENDESIGNR_*` at their next deploy; the legacy fallback will be removed no sooner than the first major release after the rename.

- `OPENDESIGNR_WORKSPACE_DIR` (legacy `BOARDWRIGHT_WORKSPACE_DIR`) — overrides `~/.opendesignr`. Cloud sets it to `/data/.boardwright` (volume + tmpfs overlay for credentials).
- `OPENDESIGNR_PROJECTS_DIR` (legacy `BOARDWRIGHT_PROJECTS_DIR`) — overrides `~/OpenDesignr`. Cloud sets it to `/data/projects` (Fly Volume mount).
- `OPENDESIGNR_SERVER_URL` (legacy `BOARDWRIGHT_SERVER_URL`) — when an MCP session should reuse the parent's dev server instead of starting its own (already used by `serve` → embedded MCP).
- `OPENDESIGNR_MCP_HTTP_PORT` (legacy `BOARDWRIGHT_MCP_HTTP_PORT`) — when set, MCP server uses `StreamableHTTPServerTransport` on this port instead of stdio. Cloud exposes this as `/mcp` per Machine so external Claude Code can drive cloud projects.
- `OPENDESIGNR_RENDER_UPLOAD_HOOK` (legacy `BOARDWRIGHT_RENDER_UPLOAD_HOOK`) — a script path; if set, `capture.ts` invokes it with the rendered PNG path after each render and waits for exit. Cloud uses this for Tigris S3 upload. Local users never set this.
- `ANTHROPIC_API_KEY` (and `OPENAI_API_KEY`, `NVIDIA_API_KEY`, `OPENDESIGNR_OPENCODE_API_KEY` (legacy `BOARDWRIGHT_OPENCODE_API_KEY`)) — env vars take precedence over `credentials.json`. Cloud injects KMS-decrypted keys this way.
- `HOST=0.0.0.0` — `dev-server.ts` accepts any host string via `server.listen(port, host)`. Browser-side fetches and the SSE EventSource use relative URLs, so the bound host doesn't leak to clients.

**Workspace dir migration.** First run on a machine that has a legacy `~/.boardwright/` but no `~/.opendesignr/` symlinks the new path to the legacy one (same for `~/Boardwright` ↔ `~/OpenDesignr`). Credentials, settings, and cloud creds carry over without a copy. To opt out, set `OPENDESIGNR_WORKSPACE_DIR` explicitly.

**Hard invariant: total OSS-repo changes for cloud parity must stay under ~500 LOC across all phases.** If a cloud capability needs more than that here, it belongs in the cloud-control-plane / cloud-tenant-image private repos instead. Never fork the runtime to "make it cloud-friendly" — fix the env-var seam.

**Don't touch for cloud reasons:** `template/canvas.html` (pinned CDN deps are parity-critical), `src/server/reload-script.ts` (iframe-postMessage protocol), `src/server/bw-runtime.ts` (Babel transform globals), `src/server/dev-server.ts` chokidar/SSE/injection logic. Behavior changes here break local users without warning.

## Deploying to `ringle` (Hetzner production)

> **Rename note:** the OSS repo, npm package, and **local sibling repo dirs** have been renamed to `opendesignr` (`opendesignr-cloud-stack`, `opendesignr-cloud-tenant-image`, `opendesignr-cloud-control-plane`, `opendesignr-cloud-marketing` on disk; matching `opendesignr/cloud-*` on GitHub). The Hetzner host paths (`/srv/boardwright/`), container prefix (`bw-user-*`), and tenant-image tag (`boardwright/tenant:latest`) are still on the legacy names — they will be migrated in a follow-up brief. Every path under `/srv/boardwright/` below is the current production state on disk.

Cloud production runs on the SSH host `ringle` (root@46.62.237.104, Hetzner). Layout under `/srv/boardwright/`:

- `boardwright-cloud-stack/` — docker-compose top-level + `scripts/build-images.sh`
- `boardwright-cloud-tenant-image/` — Dockerfile that clones THIS repo at `BOARDWRIGHT_REF` (default `main`) into `boardwright/tenant:latest`
- `boardwright-cloud-control-plane/`, `boardwright-cloud-marketing/` — sibling images
- `projects/<projectId>/` — host bind-mount source for each tenant container's `/data`

**Standard deploy after pushing OSS to `main`:**

```bash
# 1. Rebuild tenant image (`--no-cache` is required — see below).
ssh ringle "cd /srv/boardwright/boardwright-cloud-tenant-image && \
  DOCKER_BUILDKIT=1 docker build --no-cache \
    --ssh oss=/root/.ssh/id_bw_oss \
    --build-arg BOARDWRIGHT_REF=main \
    -t boardwright/tenant:latest ."

# 2. Recreate any tenants you want immediately on the new image.
#    NOTE: get explicit per-UUID authorization from the user — multi-tenant box.
ssh ringle "docker rm -f bw-user-<uuid-1> bw-user-<uuid-2>"
```

The control-plane recreates each tenant container on demand when the user's browser loads the canvas. `docker restart` does NOT pick up the new image (the running container has the old image ID baked in) — `rm -f` is required.

**Why `--no-cache`:** the Dockerfile uses `ARG BOARDWRIGHT_REF=main`, which produces a stable cache key; without `--no-cache` Docker reuses the prior `git clone` layer and silently ships the old commit. SHA-pinning via `BOARDWRIGHT_REF=<sha>` does NOT work either — the Dockerfile uses `git clone --depth 1 --branch ${BOARDWRIGHT_REF}` and `--branch` rejects raw commit SHAs.

**Bind-mount safety:** removing a tenant container does NOT lose user files. `/data` is bind-mounted from `/srv/boardwright/projects/<projectId>/`, which lives on the host. Only in-memory dev-server state, active SSE connections, and chat-drawer in-memory history are lost on `rm -f`.

**Refreshing built-in skills in existing canvases:** adding a skill to `template/.claude/skills/` and `BUILTIN_SKILLS` (in `src/commands/skills.ts`) only ships it to **newly scaffolded** canvases. Existing project dirs need an explicit refresh, run from inside the freshly built tenant image so it picks up the new template:

```bash
ssh ringle "for pid in <authorized-id-1> <authorized-id-2>; do \
  docker run --rm -v /srv/boardwright/projects/\$pid:/data --workdir /data \
    --entrypoint node boardwright/tenant:latest \
    /opt/boardwright/dist/cli.js skills refresh-builtin; \
done"
```

User must reload the chat drawer afterward — the agent SDK re-scans `.claude/skills/` per `query()` call.

**Multi-tenant safety:** `ringle` hosts containers and project dirs for multiple users. Any `docker rm -f bw-user-*`, mutation under `/srv/boardwright/projects/<id>/`, or `psql` against `boardwright-cloud-postgres-1` requires **explicit per-UUID authorization** from the user — a blanket "evet" / "yes" doesn't extend the auth to UUIDs the agent inferred on its own.
