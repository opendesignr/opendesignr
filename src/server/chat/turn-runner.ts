import type {
  AskUserBatchFn,
  AskUserFn,
  NormalizedEvent,
  Provider,
  ProviderRun,
  AttachedFile,
  TurnUsage,
} from "../providers/index.js";
import type { HistoryStore } from "../history/store.js";

export interface TurnOutput {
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
  usage: TurnUsage;
}

export function emptyUsage(): TurnUsage {
  return { input: 0, output: 0, cacheRead: 0, cacheCreate: 0, peakContext: 0 };
}

export function sumUsage(...parts: TurnUsage[]): TurnUsage {
  const out = emptyUsage();
  for (const p of parts) {
    out.input += p.input;
    out.output += p.output;
    out.cacheRead += p.cacheRead;
    out.cacheCreate += p.cacheCreate;
    if (p.peakContext > out.peakContext) out.peakContext = p.peakContext;
  }
  return out;
}

export function sumCost(...parts: (number | null)[]): number | null {
  let total = 0;
  for (const p of parts) {
    if (p === null) return null;
    total += p;
  }
  return total;
}

export interface RunTurnOpts {
  provider: Provider;
  prompt: string;
  resumeId?: string;
  systemAppend: string;
  cwd: string;
  serverUrl: string;
  history?: HistoryStore;
  reqId: string;
  label: "main" | "review" | "fix";
  files?: AttachedFile[];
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
  askUser?: AskUserFn;
  askUserBatch?: AskUserBatchFn;
}

export async function runTurn(opts: RunTurnOpts): Promise<TurnOutput> {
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
    usage: emptyUsage(),
  };

  const run = opts.provider.runTurn({
    prompt: opts.prompt,
    cwd: opts.cwd,
    serverUrl: opts.serverUrl,
    systemAppend: opts.systemAppend,
    resumeId: opts.resumeId,
    readOnly: opts.label === "review",
    reqId: opts.reqId,
    label: opts.label,
    files: opts.files,
    askUser: opts.askUser,
    askUserBatch: opts.askUserBatch,
    history: opts.history,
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
      if (ev.usage) out.usage = ev.usage;
      if (ev.subtype === "aborted") out.aborted = true;
      if (ev.subtype === "error") {
        out.errored = ev.errorMessage ?? out.errored ?? "provider error";
      }
      return;
  }
}
