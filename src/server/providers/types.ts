import type { HistoryStore } from "../history/store.js";

export type ProviderId = "claude" | "codex" | "nvidia" | "opencode";

export interface AttachedFile {
  name: string;
  path: string;
  url: string;
  mime: string;
  size: number;
}

export interface AskUserOption {
  id: string;
  label: string;
}

export interface AskUserInvocation {
  question: string;
  options: AskUserOption[];
  allowSkip?: boolean;
  allowOther?: boolean;
}

export interface AskUserResult {
  choiceId?: string;
  text?: string;
  skipped?: boolean;
  aborted?: boolean;
}

export type AskUserFn = (req: AskUserInvocation) => Promise<AskUserResult>;

export interface AskUserBatchQuestion {
  question: string;
  options: AskUserOption[];
  allowSkip?: boolean;
  allowOther?: boolean;
}

export interface AskUserBatchInvocation {
  questions: AskUserBatchQuestion[];
}

export interface AskUserBatchResult {
  answers: AskUserResult[];
  aborted?: boolean;
}

export type AskUserBatchFn = (
  req: AskUserBatchInvocation,
) => Promise<AskUserBatchResult>;

export interface ProviderTurnInput {
  prompt: string;
  cwd: string;
  serverUrl: string;
  systemAppend: string;
  resumeId?: string;
  readOnly?: boolean;
  reqId: string;
  label: "main" | "review" | "fix";
  files?: AttachedFile[];
  askUser?: AskUserFn;
  askUserBatch?: AskUserBatchFn;
  history?: HistoryStore;
}

export type NormalizedEvent =
  | { kind: "session"; sessionId: string }
  | { kind: "text"; text: string }
  | { kind: "tool_use"; id: string; name: string; input: unknown }
  | {
      kind: "tool_result";
      id: string;
      name?: string;
      text?: string;
      image?: string;
      mime?: string;
      error?: string;
    }
  | { kind: "edited_file"; path: string }
  | {
      kind: "result";
      subtype: "success" | "error" | "aborted";
      turns: number;
      durationMs: number;
      costUsd: number | null;
      finalText: string;
      errorMessage?: string;
      usage?: TurnUsage;
    };

export interface TurnUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreate: number;
  /** Max (input + cache_read + cache_create) seen on any single assistant
   *  message this turn — i.e. the peak prompt size shipped to the model. */
  peakContext: number;
}

export interface ProviderRun {
  events: AsyncIterable<NormalizedEvent>;
  interrupt(): Promise<void> | void;
}

export interface PreflightOk {
  ok: true;
  detail?: string;
}
export interface PreflightFail {
  ok: false;
  reason: string;
  howto: string;
}
export type PreflightResult = PreflightOk | PreflightFail;

export interface Provider {
  readonly id: ProviderId;
  readonly displayName: string;
  preflight(): Promise<PreflightResult>;
  runTurn(input: ProviderTurnInput): ProviderRun;
}
