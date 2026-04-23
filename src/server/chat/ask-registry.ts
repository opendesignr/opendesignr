import { randomBytes } from "node:crypto";

export interface AskOption {
  id: string;
  label: string;
}

export interface AskAnswer {
  choiceId?: string;
  text?: string;
  skipped?: boolean;
  aborted?: boolean;
}

interface PendingEntry {
  id: string;
  jobId: string;
  createdAt: number;
  resolve: (ans: AskAnswer) => void;
}

const pending = new Map<string, PendingEntry>();
const byJob = new Map<string, Set<string>>();

// Questions older than this get garbage-collected with an aborted answer —
// covers the case where the SDK keeps the tool handler alive but the user
// closed the tab without picking. 15 min matches the job TTL in job-registry.
const ASK_TTL_MS = 15 * 60 * 1000;
const gc = setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of pending) {
    if (now - entry.createdAt > ASK_TTL_MS) {
      try {
        entry.resolve({ aborted: true });
      } catch {
        /* ignore */
      }
      remove(entry.jobId, id);
    }
  }
}, 60_000);
gc.unref();

function remove(jobId: string, id: string): void {
  pending.delete(id);
  const set = byJob.get(jobId);
  if (set) {
    set.delete(id);
    if (set.size === 0) byJob.delete(jobId);
  }
}

export function registerQuestion(jobId: string): {
  id: string;
  promise: Promise<AskAnswer>;
} {
  const id = "q_" + randomBytes(6).toString("base64url");
  const promise = new Promise<AskAnswer>((resolve) => {
    pending.set(id, {
      id,
      jobId,
      createdAt: Date.now(),
      resolve: (ans) => {
        remove(jobId, id);
        resolve(ans);
      },
    });
    let set = byJob.get(jobId);
    if (!set) {
      set = new Set();
      byJob.set(jobId, set);
    }
    set.add(id);
  });
  return { id, promise };
}

export function resolveQuestion(id: string, answer: AskAnswer): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  try {
    entry.resolve(answer);
  } catch {
    /* ignore */
  }
  return true;
}

export function cancelQuestionsForJob(jobId: string): void {
  const set = byJob.get(jobId);
  if (!set) return;
  for (const id of [...set]) {
    const entry = pending.get(id);
    if (!entry) continue;
    try {
      entry.resolve({ aborted: true });
    } catch {
      /* ignore */
    }
    remove(entry.jobId, id);
  }
}
