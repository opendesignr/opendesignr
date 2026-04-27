import type { ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import type { ProviderRun } from "../providers/index.js";

export interface JobEvent {
  seq: number;
  event: string;
  data: unknown;
}

export interface Job {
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

export const jobs = new Map<string, Job>();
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

// SSE keepalive. Without this, a quiet stretch (slow tool execution, model
// thinking before its first text frame) lets upstream proxies — Fly Proxy's
// default 60s idle timeout, Cloudflare, corporate VPNs — close the socket.
// The browser then surfaces a "network error" even though the job is still
// running on the server. A bare comment frame every 15s is enough to keep
// every reasonable proxy happy and is silently ignored by the EventSource
// parser.
const heartbeatTimer = setInterval(() => {
  for (const job of jobs.values()) {
    if (job.finished) continue;
    const res = job.activeRes;
    if (!res || res.writableEnded || res.destroyed) continue;
    try {
      res.write(": ping\n\n");
    } catch {
      /* swallow — the req.close handler will clear activeRes */
    }
  }
}, 15_000);
heartbeatTimer.unref();

export function createJob(): Job {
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

export function writeSseFrame(res: ServerResponse, ev: JobEvent): void {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`id: ${ev.seq}\n`);
    res.write(`event: ${ev.event}\n`);
    res.write(`data: ${JSON.stringify(ev.data)}\n\n`);
  } catch {
    /* swallow — activeRes will be cleared by the req.close handler */
  }
}

export function appendEvent(job: Job, event: string, data: unknown): void {
  const seq = job.events.length + 1;
  const ev: JobEvent = { seq, event, data };
  job.events.push(ev);
  if (job.activeRes) writeSseFrame(job.activeRes, ev);
}

export function attachRes(job: Job, res: ServerResponse, sinceSeq: number): void {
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

export function detachRes(job: Job, res: ServerResponse): void {
  if (job.activeRes === res) job.activeRes = null;
}

export function finishJob(job: Job): void {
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
