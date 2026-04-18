import { randomUUID } from "node:crypto";

export interface CanvasComment {
  id: string;
  createdAt: number;
  board?: string;
  x?: number;
  y?: number;
  text: string;
}

type Listener = (c: CanvasComment) => void;

const queue: CanvasComment[] = [];
const listeners = new Set<Listener>();

export function postComment(
  input: Partial<CanvasComment> & { text: string },
): CanvasComment {
  const c: CanvasComment = {
    id: randomUUID(),
    createdAt: Date.now(),
    board: input.board,
    x: input.x,
    y: input.y,
    text: input.text,
  };
  queue.push(c);
  for (const l of listeners) l(c);
  return c;
}

export function drainComments(): CanvasComment[] {
  const out = queue.slice();
  queue.length = 0;
  return out;
}

export function nextComment(timeoutMs: number): Promise<CanvasComment | null> {
  if (queue.length > 0) {
    return Promise.resolve(queue.shift() ?? null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (c: CanvasComment | null) => {
      if (settled) return;
      settled = true;
      listeners.delete(listener);
      clearTimeout(timer);
      resolve(c);
    };
    const listener: Listener = (c) => {
      // The listener fires before we shift the queue; we own this one.
      const idx = queue.indexOf(c);
      if (idx >= 0) queue.splice(idx, 1);
      finish(c);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    listeners.add(listener);
  });
}

export function pendingCount(): number {
  return queue.length;
}
