import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";
import type {
  NormalizedEvent,
  Provider,
  ProviderRun,
} from "./providers/index.js";

export interface ChatContext {
  cwd: string;
  provider: Provider;
}

interface SelectedElement {
  board?: string;
  boardSize?: { w: number; h: number };
  tag?: string;
  id?: string | null;
  // Source-location stamp from bw-runtime: "boards/foo.jsx:LINE:COL". When
  // present, this is the *stable* identifier for the JSX — text can
  // duplicate on the canvas, loc can't. The main-turn prompt surfaces it
  // explicitly so the agent can jump straight to the right line.
  loc?: string | null;
  classes?: string[];
  text?: string;
  rect?: { x: number; y: number; w: number; h: number };
  styles?: Record<string, string>;
  html?: string;
}

interface AttachedFile {
  name: string;
  path: string;
  url: string;
  mime: string;
  size: number;
}

function sanitizeAttachedFiles(
  raw: unknown,
  cwd: string,
): AttachedFile[] {
  if (!Array.isArray(raw)) return [];
  const assetsRoot = resolve(cwd, "boards/assets");
  const out: AttachedFile[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const path = typeof e.path === "string" ? e.path : "";
    if (!path) continue;
    const absolute = resolve(path);
    if (absolute !== assetsRoot && !absolute.startsWith(assetsRoot + sep)) continue;
    out.push({
      name: typeof e.name === "string" ? e.name : "file",
      path: absolute,
      url: typeof e.url === "string" ? e.url : "",
      mime: typeof e.mime === "string" ? e.mime : "application/octet-stream",
      size: typeof e.size === "number" ? e.size : 0,
    });
  }
  return out;
}

const DS_NAME_RE = /^[a-z0-9][a-z0-9.\-]*$/;

async function readActiveDesignName(cwd: string): Promise<string | null> {
  const pointer = resolve(cwd, "design-systems", ".active");
  if (!existsSync(pointer)) return null;
  try {
    const raw = (await readFile(pointer, "utf-8")).trim();
    if (!raw || !DS_NAME_RE.test(raw)) return null;
    if (!existsSync(resolve(cwd, "design-systems", raw, "DESIGN.md"))) return null;
    return raw;
  } catch {
    return null;
  }
}

function formatActiveDesignPrompt(name: string): string {
  return (
    `[Active design system: design-systems/${name}/DESIGN.md]\n` +
    `This is the ONLY authoritative style guide for this turn. The user may have ` +
    `previously pointed you at a different DESIGN.md — ignore any recollection of it. ` +
    `Read design-systems/${name}/DESIGN.md now (with the Read tool) before styling ` +
    `anything, and honor its palette, typography, spacing, and component patterns. ` +
    `Reconcile its palette with tokens/tokens.json rather than hardcoding hexes.\n\n`
  );
}

function formatFilesPrompt(files: AttachedFile[]): string {
  if (!files.length) return "";
  const lines: string[] = [];
  lines.push(`[The user attached ${files.length} file${files.length === 1 ? "" : "s"}]`);
  for (const f of files) {
    const kb = Math.max(1, Math.round(f.size / 1024));
    lines.push(`- ${f.name} (${f.mime}, ${kb} KB)`);
    lines.push(`  path: ${f.path}`);
  }
  lines.push("");
  lines.push(
    "Use the Read tool on each path to inspect the file. For images, describe what's depicted and incorporate visual details into your response.",
  );
  lines.push("");
  return lines.join("\n");
}

function formatAttachedPrompt(userMessage: string, a: SelectedElement): string {
  const lines: string[] = [];
  lines.push("[The user attached a specific element from the canvas]");
  if (a.board) lines.push(`Board:    ${a.board}` + (a.boardSize ? ` (${a.boardSize.w}×${a.boardSize.h})` : ""));
  if (a.tag) {
    const id = a.id ? `#${a.id}` : "";
    const cls = a.classes && a.classes.length ? "." + a.classes.join(".") : "";
    lines.push(`Element:  <${a.tag}${id}${cls}>`);
  }
  if (a.loc) lines.push(`Source:   ${a.loc}  (stable JSX location — jump straight here)`);
  if (a.text) lines.push(`Text:     "${a.text}"`);
  if (a.rect)
    lines.push(
      `Rect:     x=${a.rect.x} y=${a.rect.y} w=${a.rect.w} h=${a.rect.h} (board coords)`,
    );
  if (a.styles) {
    const pretty = Object.entries(a.styles)
      .filter(([, v]) => v && v !== "none" && v !== "normal" && v !== "0px")
      .map(([k, v]) => `${k}: ${v}`)
      .join("; ");
    if (pretty) lines.push(`Styles:   ${pretty}`);
  }
  if (a.html) lines.push(`HTML:     ${a.html}`);
  lines.push("");
  if (a.loc) {
    lines.push(
      "Use the `Source` line above to jump to the exact JSX — it's a `file:line:col` stamp " +
        "emitted by the canvas runtime, so you can Read the file and Edit the opening tag at that line directly. " +
        "Don't search by text content unless the loc fails to resolve.",
    );
  } else {
    lines.push(
      "Use this context to locate the matching JSX in the board's entry file " +
        "(search by text content or structural shape), then apply the change below.",
    );
  }
  lines.push("");
  lines.push("User request:");
  lines.push(userMessage);
  return lines.join("\n");
}

export const MAIN_SYSTEM_APPEND =
  "You are embedded in a Boardwright canvas — a zero-build React/JSX design tool. " +
  "Be terse. Lead with the change, not the explanation.\n\n" +
  "IDENTIFYING ELEMENTS: every rendered element carries a `data-bw-loc` source-location stamp " +
  "(`file:line:col`) injected by the canvas runtime. When the user attaches an element, the prompt " +
  "will include a `Source:` line — that's your target. Read the file and Edit the opening tag at that " +
  "exact line instead of searching by text (text duplicates are common and the heuristic breaks there).\n\n" +
  "FIGMA-LIKE MCP TOOLS: when the Boardwright MCP server is connected you also get " +
  "`get_current_selection`, `patch_selected_style`, `patch_loc`, `align_selection`, " +
  "`distribute_selection`, `set_layer_order`, `replace_text`, `insert_component`, `propose_change`, and `select_by_description`. " +
  "Use `select_by_description` when the user names an element by appearance or role instead of picking it (e.g. 'make the red button bigger' when nothing is selected). " +
  "Use `propose_change` for larger or subjective edits (multi-element restyles, copy rewrites, new component insertions) so the user " +
  "can Apply/Discard from the canvas overlay. Prefer the direct tools over reading + " +
  "Edit when the user refers to the CURRENT selection (\"this\", \"it\", \"the selected button\") — " +
  "they hit the live selection cache directly, work atomically across multi-select, and can't " +
  "misidentify duplicate-text elements. Fall back to Read + Edit only when the target isn't in the " +
  "current selection or you need changes richer than a style delta.\n\n" +
  "Consult the agent skills that ship with this canvas — they are the authoritative " +
  "reference, not your training data:\n" +
  "  • `boardwright-system` — how the canvas works, the CLI, window.* globals, BOARD_CONTROLS, JSX well-formedness.\n" +
  "  • `boardwright-tokens` — token discipline (T.color.*, T.space[*], T.radius.*, T.shadow.*, T.font.*). Never hardcode colors, spacing, radius, shadows, or fonts.\n" +
  "  • `frontend-design` — aesthetic direction (install via `boardwright skills install` if missing).\n" +
  "  • `web-design-guidelines` — UI/UX/a11y audit rules.\n" +
  "  • `ui-ux-pro-max` — palettes, font pairings, UI styles, UX heuristics.\n\n" +
  "If `design-systems/<name>/DESIGN.md` files exist, they are authoritative style guides for their named brand/system. " +
  "Before styling, check which DESIGN.md the user wants applied (or ask), read it, and honor its palette/typography/components. " +
  "Reconcile the DESIGN.md palette with `tokens/tokens.json` rather than hardcoding hexes.\n\n" +
  "Typical loop: Read the relevant JSX → Edit it → run `boardwright render --board <name>` " +
  "→ Read the PNG → iterate.";

const REVIEW_SYSTEM_APPEND =
  "You are a READ-ONLY design reviewer embedded in a Boardwright canvas.\n\n" +
  "If the review touches styling, consult the `boardwright-tokens` skill for the token rules.\n\n" +
  "The main agent has just attempted a user request and edited JSX. Your job is to " +
  "verify the outcome matches the user's intent — nothing more.\n\n" +
  "WORKFLOW:\n" +
  "1. You'll get the user's original request and the list of files the main agent edited.\n" +
  "2. Determine which board(s) those files belong to (look at boardwright.config.js or " +
  "the boards/ directory).\n" +
  "3. Run `boardwright render --board <name>` via Bash for each affected board to produce " +
  "a fresh PNG under out/.\n" +
  "4. Read the PNG(s) to see the actual pixels.\n" +
  "5. Compare against the user's original request.\n\n" +
  "OUTPUT FORMAT (strict):\n" +
  "- If everything matches the request: respond with literally just `LGTM` and nothing else.\n" +
  "- Otherwise: list each concrete issue on its own line, prefixed with `- `. Be specific " +
  "(e.g. `- Headline still says 'Old title' instead of 'New title'`, `- Card is centered " +
  "but request asked for left alignment`). Under 150 words total. Do NOT suggest code — " +
  "just findings.\n\n" +
  "HARD CONSTRAINTS:\n" +
  "- You MUST NOT use Edit, Write, MultiEdit, or any tool that modifies files. Violation " +
  "breaks the pipeline.\n" +
  "- Only use Read, Bash (for `boardwright render` only), Glob, Grep.\n" +
  "- Do not start a conversation or ask clarifying questions.";

const FIX_SYSTEM_APPEND = MAIN_SYSTEM_APPEND;

// (Edit-detection and SDK-cleanup guard moved into provider implementations.)

// ---------------------------------------------------------------------------
// Job registry
//
// A "job" = one POST /api/chat invocation = main turn (+ optional review + fix).
// Jobs live independently of the HTTP connection: when the browser refreshes
// mid-run, the backing Claude Agent SDK query keeps going, and events continue
// to be buffered into `job.events`. A new GET /api/chat/attach?jobId=X&since=N
// replays missed events and then streams live ones so the user's chat drawer
// can pick up where it left off after F5 or a full-reload.
// ---------------------------------------------------------------------------

interface JobEvent {
  seq: number;
  event: string;
  data: unknown;
}

interface Job {
  id: string;
  createdAt: number;
  completedAt: number | null;
  events: JobEvent[];
  activeRes: ServerResponse | null;
  aborted: boolean;
  sessionId: string | null;
  finished: boolean;
  finishedPromise: Promise<void>;
  resolveFinished: () => void;
  // Handle to whichever SDK query() iterable is currently iterating inside
  // runTurn. Set at the top of each runTurn, cleared in its finally. The
  // abort endpoint calls .interrupt() on this so the SDK stops awaiting its
  // in-flight HTTP response immediately instead of waiting for the next
  // event to tick the isAborted() check.
  currentQuery: { interrupt: () => Promise<void> | void } | null;
}

const jobs = new Map<string, Job>();
// Keep finished jobs around long enough that a user can still attach after
// a refresh — 15 min is plenty for a single design turn.
const JOB_TTL_MS = 15 * 60 * 1000;

const gcTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.finished && job.completedAt && now - job.completedAt > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
}, 60_000);
gcTimer.unref();

function createJob(): Job {
  let resolveFinished: () => void = () => {};
  const finishedPromise = new Promise<void>((r) => {
    resolveFinished = r;
  });
  return {
    id: randomBytes(9).toString("base64url"),
    createdAt: Date.now(),
    completedAt: null,
    events: [],
    activeRes: null,
    aborted: false,
    sessionId: null,
    finished: false,
    finishedPromise,
    resolveFinished,
    currentQuery: null,
  };
}

function writeSseFrame(res: ServerResponse, ev: JobEvent): void {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`id: ${ev.seq}\n`);
    res.write(`event: ${ev.event}\n`);
    res.write(`data: ${JSON.stringify(ev.data)}\n\n`);
  } catch {
    /* swallow — activeRes will be cleared by the req.close handler */
  }
}

function appendEvent(job: Job, event: string, data: unknown): void {
  const seq = job.events.length + 1;
  const ev: JobEvent = { seq, event, data };
  job.events.push(ev);
  if (job.activeRes) writeSseFrame(job.activeRes, ev);
}

function attachRes(job: Job, res: ServerResponse, sinceSeq: number): void {
  // Replay everything the client missed before becoming the live target.
  // Replaying first (and only then setting activeRes) avoids duplicate writes
  // if live events arrive during the replay loop — new events appended during
  // replay go into the buffer, and since activeRes is still null they won't
  // double-write; they'll be picked up at the tail of the for-loop because
  // we index by length each iteration.
  for (let i = 0; i < job.events.length; i++) {
    const ev = job.events[i]!;
    if (ev.seq > sinceSeq) writeSseFrame(res, ev);
  }
  job.activeRes = res;
}

function detachRes(job: Job, res: ServerResponse): void {
  if (job.activeRes === res) job.activeRes = null;
}

function finishJob(job: Job): void {
  if (job.finished) return;
  job.finished = true;
  job.completedAt = Date.now();
  job.resolveFinished();
  // Close any live stream — the client's SSE reader will see end-of-body.
  if (job.activeRes && !job.activeRes.writableEnded) {
    try {
      job.activeRes.end();
    } catch {
      /* ignore */
    }
  }
  job.activeRes = null;
}

// ---------------------------------------------------------------------------
// Per-turn SDK driver
// ---------------------------------------------------------------------------

interface TurnOutput {
  sessionId: string | null;
  editedFiles: Set<string>;
  finalText: string;
  subtype: string | null;
  turns: number;
  durationMs: number;
  // null = priced via subscription (Codex). Cost summing falls back to null
  // for the whole job if any turn was on a subscription.
  costUsd: number | null;
  aborted: boolean;
  errored: string | null;
}

function sumCost(...parts: (number | null)[]): number | null {
  let total = 0;
  for (const p of parts) {
    if (p === null) return null;
    total += p;
  }
  return total;
}

interface RunTurnOpts {
  provider: Provider;
  prompt: string;
  resumeId?: string;
  systemAppend: string;
  cwd: string;
  reqId: string;
  label: "main" | "review" | "fix";
  events: {
    session?: string;
    text: string;
    toolUse?: string;
    toolResult?: string;
  };
  send: (event: string, data: unknown) => void;
  isAborted: () => boolean;
  onRunStart?: (run: ProviderRun) => void;
  onRunEnd?: () => void;
}

async function runTurn(opts: RunTurnOpts): Promise<TurnOutput> {
  const out: TurnOutput = {
    sessionId: null,
    editedFiles: new Set(),
    finalText: "",
    subtype: null,
    turns: 0,
    durationMs: 0,
    costUsd: 0,
    aborted: false,
    errored: null,
  };

  const run = opts.provider.runTurn({
    prompt: opts.prompt,
    cwd: opts.cwd,
    systemAppend: opts.systemAppend,
    resumeId: opts.resumeId,
    readOnly: opts.label === "review",
    reqId: opts.reqId,
    label: opts.label,
  });
  opts.onRunStart?.(run);

  try {
    for await (const ev of run.events) {
      if (opts.isAborted() && ev.kind !== "result") {
        try {
          await run.interrupt();
        } catch {
          /* ignore */
        }
        // Keep iterating — provider should emit a final result event soon.
        continue;
      }
      dispatch(ev, opts, out);
      if (ev.kind === "result") return out;
    }
  } catch (err) {
    if (opts.isAborted()) {
      out.aborted = true;
    } else {
      out.errored = err instanceof Error ? err.message : String(err);
      console.warn(`[chat ${opts.reqId}] ${opts.label} error:`, out.errored);
    }
  } finally {
    opts.onRunEnd?.();
  }

  if (!out.aborted && !out.errored && out.subtype === null && opts.isAborted()) {
    out.aborted = true;
  }

  return out;
}

function dispatch(
  ev: NormalizedEvent,
  opts: RunTurnOpts,
  out: TurnOutput,
): void {
  switch (ev.kind) {
    case "session":
      out.sessionId = ev.sessionId;
      if (opts.events.session) {
        opts.send(opts.events.session, { sessionId: ev.sessionId });
      }
      return;
    case "text":
      opts.send(opts.events.text, { text: ev.text });
      return;
    case "tool_use":
      if (opts.events.toolUse) {
        opts.send(opts.events.toolUse, {
          id: ev.id,
          name: ev.name,
          input: ev.input,
        });
      }
      return;
    case "tool_result":
      if (!opts.events.toolResult) return;
      opts.send(opts.events.toolResult, {
        id: ev.id,
        name: ev.name,
        text: ev.text,
        image: ev.image,
        mime: ev.mime,
        error: ev.error,
      });
      return;
    case "edited_file":
      out.editedFiles.add(ev.path);
      return;
    case "result":
      out.subtype = ev.subtype;
      out.turns = ev.turns;
      out.durationMs = ev.durationMs;
      out.costUsd = ev.costUsd;
      out.finalText = ev.finalText;
      if (ev.subtype === "aborted") out.aborted = true;
      if (ev.subtype === "error") {
        out.errored = ev.errorMessage ?? out.errored ?? "provider error";
      }
      return;
  }
}

// ---------------------------------------------------------------------------
// Job orchestration — runs the main/review/fix triad without being coupled to
// any particular HTTP response. Events are appended to the job; whatever
// response is currently attached streams them live, and future attaches can
// replay from the buffer.
// ---------------------------------------------------------------------------

interface RunJobInput {
  userMessage: string;
  resumeId: string | undefined;
  attachment: SelectedElement | null;
  files: AttachedFile[];
  cwd: string;
  provider: Provider;
}

async function runJob(job: Job, input: RunJobInput): Promise<void> {
  const reqId = job.id.slice(0, 6);
  const basePrompt = input.attachment
    ? formatAttachedPrompt(input.userMessage, input.attachment)
    : input.userMessage;
  const filesBlock = formatFilesPrompt(input.files);
  // Read the active DS pointer fresh on every turn — if the user switched DS
  // in the modal, resume-session context must not override them with the old
  // one. The directive is prepended to the user message so the model sees it
  // after any cached system prompt.
  const activeDs = await readActiveDesignName(input.cwd);
  const dsBlock = activeDs ? formatActiveDesignPrompt(activeDs) : "";
  const mainPrompt = dsBlock + (filesBlock ? filesBlock + "\n" + basePrompt : basePrompt);
  const startedAt = Date.now();

  const send = (event: string, data: unknown): void => {
    appendEvent(job, event, data);
  };
  const isAborted = (): boolean => job.aborted;
  const onRunStart = (r: ProviderRun): void => {
    job.currentQuery = r;
  };
  const onRunEnd = (): void => {
    job.currentQuery = null;
  };

  try {
    // ---------- MAIN TURN ----------
    const main = await runTurn({
      provider: input.provider,
      prompt: mainPrompt,
      resumeId: input.resumeId,
      systemAppend: MAIN_SYSTEM_APPEND,
      cwd: input.cwd,
      reqId,
      label: "main",
      events: {
        session: "session",
        text: "text",
        toolUse: "tool_use",
        toolResult: "tool_result",
      },
      send,
      isAborted,
      onRunStart,
      onRunEnd,
    });

    if (main.sessionId) job.sessionId = main.sessionId;
    if (main.aborted) {
      send("aborted", {});
      return;
    }
    if (main.errored) {
      send("error", { message: main.errored });
      return;
    }

    const shouldReview = main.editedFiles.size > 0;
    if (!shouldReview) {
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: main.costUsd,
        duration_ms: main.durationMs,
        result: main.finalText,
      });
      return;
    }

    // ---------- REVIEW TURN (read-only) ----------
    const editedList = [...main.editedFiles];
    const reviewPrompt =
      `Review the main agent's work.\n\n` +
      `Original user request:\n"""${input.userMessage}"""\n\n` +
      `Files the main agent edited:\n${editedList.map((f) => `- ${f}`).join("\n")}\n\n` +
      `Now run the review workflow and output LGTM or issues per the system prompt.`;

    send("review_start", { files: editedList });

    const review = await runTurn({
      provider: input.provider,
      prompt: reviewPrompt,
      systemAppend: REVIEW_SYSTEM_APPEND,
      cwd: input.cwd,
      reqId,
      label: "review",
      events: {
        text: "review_text",
        toolUse: "review_tool_use",
      },
      send,
      isAborted,
      onRunStart,
      onRunEnd,
    });

    if (review.aborted) {
      send("aborted", {});
      return;
    }
    if (review.errored) {
      send("review_end", { lgtm: true, summary: "(review errored, skipping fix)" });
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: main.costUsd,
        duration_ms: main.durationMs,
        result: main.finalText,
      });
      return;
    }

    const verdict = (review.finalText ?? "").trim();
    const lgtm = /^\s*LGTM\s*\.?\s*$/i.test(verdict);
    send("review_end", {
      lgtm,
      summary: verdict,
      turns: review.turns,
      duration_ms: review.durationMs,
      cost_usd: review.costUsd,
    });

    if (lgtm) {
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: sumCost(main.costUsd, review.costUsd),
        duration_ms: Date.now() - startedAt,
        result: main.finalText,
      });
      return;
    }

    // ---------- FIX TURN (capped at 1 iteration) ----------
    const fixPrompt =
      dsBlock +
      `An independent reviewer inspected your last changes and flagged these issues:\n\n` +
      `${verdict}\n\n` +
      `Fix each one now. Re-render the affected board after editing so the pixels reflect the fix. Be terse.`;

    send("fix_start", {});

    const fix = await runTurn({
      provider: input.provider,
      prompt: fixPrompt,
      resumeId: main.sessionId ?? input.resumeId,
      systemAppend: FIX_SYSTEM_APPEND,
      cwd: input.cwd,
      reqId,
      label: "fix",
      events: {
        text: "text",
        toolUse: "tool_use",
        toolResult: "tool_result",
      },
      send,
      isAborted,
      onRunStart,
      onRunEnd,
    });

    if (fix.aborted) {
      send("aborted", {});
      return;
    }
    if (fix.errored) {
      send("error", { message: fix.errored });
      return;
    }

    send("end", {
      subtype: fix.subtype ?? main.subtype,
      turns: main.turns + review.turns + fix.turns,
      cost_usd: sumCost(main.costUsd, review.costUsd, fix.costUsd),
      duration_ms: Date.now() - startedAt,
      result: fix.finalText || main.finalText,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[chat ${reqId}] fatal:`, message);
    appendEvent(job, "error", { message });
  } finally {
    console.log(`[chat ${reqId}] done after ${Date.now() - startedAt}ms`);
    finishJob(job);
  }
}

// ---------------------------------------------------------------------------
// HTTP handlers
// ---------------------------------------------------------------------------

function writeSseHeaders(res: ServerResponse): void {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(": connected\n\n");
}

export async function handleChatRequest(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ChatContext,
): Promise<void> {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end("Method Not Allowed");
    return;
  }

  let body = "";
  for await (const chunk of req) {
    body += typeof chunk === "string" ? chunk : chunk.toString();
    if (body.length > 200_000) {
      res.statusCode = 413;
      res.end("payload too large");
      return;
    }
  }

  let parsed: {
    userMessage?: string;
    sessionId?: string;
    attachment?: SelectedElement | null;
    files?: unknown;
  };
  try {
    parsed = JSON.parse(body);
  } catch {
    res.statusCode = 400;
    res.end("Invalid JSON");
    return;
  }

  const userMessage = String(parsed.userMessage ?? "").trim();
  if (!userMessage) {
    res.statusCode = 400;
    res.end("`userMessage` required");
    return;
  }
  const resumeId =
    typeof parsed.sessionId === "string" && parsed.sessionId
      ? parsed.sessionId
      : undefined;
  const attachment =
    parsed.attachment && typeof parsed.attachment === "object"
      ? parsed.attachment
      : null;
  const files = sanitizeAttachedFiles(parsed.files, ctx.cwd);

  const job = createJob();
  jobs.set(job.id, job);

  writeSseHeaders(res);
  // Announce the jobId BEFORE any other events so the client persists it
  // immediately. The user_message event comes right after so reattach can
  // rebuild the user bubble — the UI never renders its own local copy.
  appendEvent(job, "job", { jobId: job.id });
  appendEvent(job, "user_message", {
    text: userMessage,
    attachment,
    files,
  });
  attachRes(job, res, 0);

  // Preflight: if the configured provider isn't authenticated, surface a
  // single error event and end cleanly so the UI can show a clickable hint.
  const pre = await ctx.provider.preflight();
  if (!pre.ok) {
    appendEvent(job, "error", { message: `${pre.reason} ${pre.howto}`.trim() });
    finishJob(job);
    return;
  }

  console.log(
    `[chat ${job.id.slice(0, 6)}] POST /api/chat user=${JSON.stringify(userMessage).slice(0, 80)} resume=${resumeId ?? "-"} attach=${attachment ? attachment.tag : "-"} files=${files.length}`,
  );

  req.on("close", () => {
    detachRes(job, res);
    // Deliberately do NOT abort the job — keep running so the user can
    // reattach after a page refresh.
  });

  // Kick off the work, detached from the request lifecycle.
  runJob(job, {
    userMessage,
    resumeId,
    attachment,
    files,
    cwd: ctx.cwd,
    provider: ctx.provider,
  }).catch((err) => {
    console.warn(`[chat ${job.id.slice(0, 6)}] runJob threw:`, err);
    const message = err instanceof Error ? err.message : String(err);
    appendEvent(job, "error", { message });
    finishJob(job);
  });

  // Keep the handler alive while the job runs OR until the client disconnects;
  // whichever comes first.
  await Promise.race([
    job.finishedPromise,
    new Promise<void>((resolve) => {
      req.once("close", () => resolve());
    }),
  ]);
  if (!res.writableEnded) {
    try {
      res.end();
    } catch {
      /* ignore */
    }
  }
}

export async function handleChatAbortRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end("Method Not Allowed");
    return;
  }
  let body = "";
  for await (const chunk of req) {
    body += typeof chunk === "string" ? chunk : chunk.toString();
    if (body.length > 1024) {
      res.statusCode = 413;
      res.end("payload too large");
      return;
    }
  }
  let parsed: { jobId?: string };
  try {
    parsed = JSON.parse(body || "{}");
  } catch {
    res.statusCode = 400;
    res.end("Invalid JSON");
    return;
  }
  const jobId = typeof parsed.jobId === "string" ? parsed.jobId : "";
  const job = jobs.get(jobId);
  res.setHeader("Content-Type", "application/json");
  if (!job) {
    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false, reason: "unknown or expired jobId" }));
    return;
  }
  if (job.finished) {
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, alreadyFinished: true }));
    return;
  }
  job.aborted = true;
  // Best-effort immediate interrupt of the in-flight SDK request. If the loop
  // happens to be between turns (currentQuery cleared), the next runTurn's
  // first isAborted() check will bail out right away.
  const q = job.currentQuery;
  if (q) {
    try {
      await q.interrupt();
    } catch (err) {
      console.warn(
        `[chat ${jobId.slice(0, 6)}] interrupt threw:`,
        err instanceof Error ? err.message : err,
      );
    }
  }
  console.log(`[chat ${jobId.slice(0, 6)}] abort requested`);
  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true }));
}

export function handleChatProviderRequest(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ChatContext,
): void {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end("Method Not Allowed");
    return;
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      id: ctx.provider.id,
      displayName: ctx.provider.displayName,
    }),
  );
}

export async function handleChatAttachRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end("Method Not Allowed");
    return;
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  const jobId = url.searchParams.get("jobId") ?? "";
  const sinceRaw = url.searchParams.get("since") ?? "0";
  const sinceSeq = Math.max(0, Number.parseInt(sinceRaw, 10) || 0);

  const job = jobs.get(jobId);
  if (!job) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: false, reason: "unknown or expired jobId" }));
    return;
  }

  writeSseHeaders(res);
  console.log(
    `[chat ${job.id.slice(0, 6)}] GET /api/chat/attach since=${sinceSeq} finished=${job.finished}`,
  );

  // If the job is already finished, replay all missed events and end. No need
  // to hold the connection open.
  if (job.finished) {
    for (const ev of job.events) {
      if (ev.seq > sinceSeq) writeSseFrame(res, ev);
    }
    try {
      res.end();
    } catch {
      /* ignore */
    }
    return;
  }

  // If another client is already attached, kick it off — only one live reader
  // per job keeps the event ordering straightforward. Edge case: rare, but
  // happens if the user opens the canvas in two tabs.
  if (job.activeRes && job.activeRes !== res && !job.activeRes.writableEnded) {
    try {
      job.activeRes.end();
    } catch {
      /* ignore */
    }
    job.activeRes = null;
  }

  attachRes(job, res, sinceSeq);

  req.on("close", () => {
    detachRes(job, res);
  });

  await Promise.race([
    job.finishedPromise,
    new Promise<void>((resolve) => {
      req.once("close", () => resolve());
    }),
  ]);
  if (!res.writableEnded) {
    try {
      res.end();
    } catch {
      /* ignore */
    }
  }
}
