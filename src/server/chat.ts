import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { query } from "@anthropic-ai/claude-agent-sdk";

export interface ChatContext {
  cwd: string;
}

interface SelectedElement {
  board?: string;
  boardSize?: { w: number; h: number };
  tag?: string;
  id?: string | null;
  classes?: string[];
  text?: string;
  rect?: { x: number; y: number; w: number; h: number };
  styles?: Record<string, string>;
  html?: string;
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
  lines.push(
    "Use this context to locate the matching JSX in the board's entry file " +
      "(search by text content or structural shape), then apply the change below.",
  );
  lines.push("");
  lines.push("User request:");
  lines.push(userMessage);
  return lines.join("\n");
}

const MAIN_SYSTEM_APPEND =
  "You are embedded in a Boardwright canvas — a zero-build React/JSX design tool. " +
  "Be terse. Lead with the change, not the explanation.\n\n" +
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

function isReviewableEdit(filePath: string): boolean {
  if (!filePath) return false;
  const p = filePath.toLowerCase();
  return (
    p.endsWith(".jsx") ||
    p.endsWith(".js") ||
    p.endsWith(".tsx") ||
    p.endsWith(".ts") ||
    p.endsWith(".json") ||
    p.endsWith(".svg")
  );
}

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
  costUsd: number;
  aborted: boolean;
  errored: string | null;
}

interface RunTurnOpts {
  prompt: string;
  resumeId?: string;
  systemAppend: string;
  cwd: string;
  reqId: string;
  label: string;
  events: {
    session?: string;
    text: string;
    toolUse?: string;
    toolResult?: string;
  };
  send: (event: string, data: unknown) => void;
  isAborted: () => boolean;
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
  const pendingTools = new Map<string, string>();
  const startedAt = Date.now();

  const q = query({
    prompt: opts.prompt,
    options: {
      cwd: opts.cwd,
      tools: { type: "preset", preset: "claude_code" },
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: opts.systemAppend,
      },
      // Load the canvas project's .claude/ directory so SKILL.md files under
      // .claude/skills/* become available to the agent. The bundled
      // boardwright-system and boardwright-tokens skills are scaffolded by
      // `boardwright init`; users can install more with `boardwright skills install`.
      settingSources: ["project"],
      permissionMode: "bypassPermissions",
      maxTurns: 30,
      resume: opts.resumeId,
    },
  });

  let firstEventAt: number | null = null;
  try {
    for await (const msg of q) {
      if (firstEventAt === null) {
        firstEventAt = Date.now();
        console.log(
          `[chat ${opts.reqId}] ${opts.label} first SDK event after ${firstEventAt - startedAt}ms type=${msg.type}`,
        );
      }
      if (opts.isAborted()) {
        out.aborted = true;
        try {
          q.interrupt();
        } catch {
          /* ignore */
        }
        return out;
      }

      if (msg.type === "system" && msg.subtype === "init") {
        out.sessionId = msg.session_id;
        if (opts.events.session) {
          opts.send(opts.events.session, { sessionId: msg.session_id });
        }
        continue;
      }

      if (msg.type === "assistant") {
        for (const block of msg.message.content) {
          if (block.type === "text" && block.text) {
            opts.send(opts.events.text, { text: block.text });
          } else if (block.type === "tool_use") {
            pendingTools.set(block.id, block.name);
            if (
              (block.name === "Edit" ||
                block.name === "Write" ||
                block.name === "MultiEdit") &&
              block.input &&
              typeof (block.input as { file_path?: unknown }).file_path === "string"
            ) {
              const fp = (block.input as { file_path: string }).file_path;
              if (isReviewableEdit(fp)) out.editedFiles.add(fp);
            }
            if (opts.events.toolUse) {
              opts.send(opts.events.toolUse, {
                id: block.id,
                name: block.name,
                input: block.input,
              });
            }
          }
        }
        continue;
      }

      if (msg.type === "user") {
        if (!opts.events.toolResult) continue;
        const content = msg.message.content;
        if (!Array.isArray(content)) continue;
        for (const block of content) {
          if (
            !block ||
            typeof block !== "object" ||
            !("type" in block) ||
            block.type !== "tool_result"
          )
            continue;
          const b = block as {
            tool_use_id: string;
            content?: unknown;
            is_error?: boolean;
          };
          const name = pendingTools.get(b.tool_use_id);
          const payload: Record<string, unknown> = {
            id: b.tool_use_id,
            name,
          };
          if (typeof b.content === "string") {
            payload.text = b.content;
          } else if (Array.isArray(b.content)) {
            const texts: string[] = [];
            for (const c of b.content) {
              if (
                c &&
                typeof c === "object" &&
                "type" in c &&
                (c as { type: string }).type === "text"
              ) {
                texts.push((c as { text: string }).text);
              } else if (
                c &&
                typeof c === "object" &&
                "type" in c &&
                (c as { type: string }).type === "image"
              ) {
                const src = (c as { source?: { data?: string; media_type?: string } })
                  .source;
                if (src?.data) {
                  payload.image = src.data;
                  payload.mime = src.media_type ?? "image/png";
                }
              }
            }
            if (texts.length) payload.text = texts.join("\n");
          }
          if (b.is_error) payload.error = payload.text ?? "tool error";
          opts.send(opts.events.toolResult, payload);
        }
        continue;
      }

      if (msg.type === "result") {
        out.subtype = msg.subtype;
        out.turns = msg.num_turns;
        out.durationMs = msg.duration_ms;
        out.costUsd = msg.total_cost_usd ?? 0;
        if (msg.subtype === "success" && "result" in msg) {
          out.finalText = (msg as { result?: string }).result ?? "";
        }
        return out;
      }
    }
  } catch (err) {
    out.errored = err instanceof Error ? err.message : String(err);
    console.warn(`[chat ${opts.reqId}] ${opts.label} error:`, out.errored);
  }

  return out;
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
  cwd: string;
}

async function runJob(job: Job, input: RunJobInput): Promise<void> {
  const reqId = job.id.slice(0, 6);
  const mainPrompt = input.attachment
    ? formatAttachedPrompt(input.userMessage, input.attachment)
    : input.userMessage;
  const startedAt = Date.now();

  const send = (event: string, data: unknown): void => {
    appendEvent(job, event, data);
  };
  const isAborted = (): boolean => job.aborted;

  try {
    // ---------- MAIN TURN ----------
    const main = await runTurn({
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
    });

    if (main.sessionId) job.sessionId = main.sessionId;
    if (main.aborted) return;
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
    });

    if (review.aborted) return;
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
        cost_usd: main.costUsd + review.costUsd,
        duration_ms: Date.now() - startedAt,
        result: main.finalText,
      });
      return;
    }

    // ---------- FIX TURN (capped at 1 iteration) ----------
    const fixPrompt =
      `An independent reviewer inspected your last changes and flagged these issues:\n\n` +
      `${verdict}\n\n` +
      `Fix each one now. Re-render the affected board after editing so the pixels reflect the fix. Be terse.`;

    send("fix_start", {});

    const fix = await runTurn({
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
    });

    if (fix.aborted) return;
    if (fix.errored) {
      send("error", { message: fix.errored });
      return;
    }

    send("end", {
      subtype: fix.subtype ?? main.subtype,
      turns: main.turns + review.turns + fix.turns,
      cost_usd: main.costUsd + review.costUsd + fix.costUsd,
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
  });
  attachRes(job, res, 0);

  console.log(
    `[chat ${job.id.slice(0, 6)}] POST /api/chat user=${JSON.stringify(userMessage).slice(0, 80)} resume=${resumeId ?? "-"} attach=${attachment ? attachment.tag : "-"}`,
  );

  req.on("close", () => {
    detachRes(job, res);
    // Deliberately do NOT abort the job — keep running so the user can
    // reattach after a page refresh.
  });

  // Kick off the work, detached from the request lifecycle.
  runJob(job, { userMessage, resumeId, attachment, cwd: ctx.cwd }).catch((err) => {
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
