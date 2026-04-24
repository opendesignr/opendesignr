import type { IncomingMessage, ServerResponse } from "node:http";
import type { ChatContext, SelectedElement } from "./chat/types.js";
import { sanitizeAttachedFiles } from "./chat/prompts.js";
import {
  appendEvent,
  attachRes,
  createJob,
  detachRes,
  finishJob,
  jobs,
  writeSseFrame,
} from "./chat/job-registry.js";
import { runJob } from "./chat/job-runner.js";
import {
  cancelQuestionsForJob,
  resolveQuestion,
} from "./chat/ask-registry.js";

export type { ChatContext } from "./chat/types.js";
export { MAIN_SYSTEM_APPEND } from "./chat/prompts.js";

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
    serverUrl: ctx.getServerUrl(),
    history: ctx.history,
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
  // Unblock any pick_option tool handlers waiting on a pick — otherwise
  // the SDK sits forever awaiting a tool result after interrupt().
  cancelQuestionsForJob(jobId);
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


export async function handleChatAnswerRequest(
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
    if (body.length > 32_768) {
      res.statusCode = 413;
      res.end("payload too large");
      return;
    }
  }
  let parsed: {
    questionId?: string;
    choiceId?: string;
    text?: string;
    skipped?: boolean;
    answers?: unknown;
  };
  try {
    parsed = JSON.parse(body || "{}");
  } catch {
    res.statusCode = 400;
    res.end("Invalid JSON");
    return;
  }
  const questionId =
    typeof parsed.questionId === "string" ? parsed.questionId : "";
  if (!questionId) {
    res.statusCode = 400;
    res.end("`questionId` required");
    return;
  }
  // Batch submit: UI packs all answers for an `ask_questions` card into
  // `answers[]`. Marshal the array through the single-answer `text` field so
  // the ask-registry stays shape-agnostic; the askUserBatch callback in
  // job-runner unmarshals it back.
  const answer = Array.isArray(parsed.answers)
    ? { text: JSON.stringify(parsed.answers) }
    : {
        choiceId:
          typeof parsed.choiceId === "string" && parsed.choiceId
            ? parsed.choiceId
            : undefined,
        text:
          typeof parsed.text === "string" && parsed.text.trim()
            ? parsed.text.trim()
            : undefined,
        skipped: parsed.skipped === true,
      };
  const ok = resolveQuestion(questionId, answer);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify(
      ok
        ? { ok: true }
        : { ok: false, reason: "unknown or expired questionId" },
    ),
  );
}
