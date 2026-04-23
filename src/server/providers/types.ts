export type ProviderId = "claude" | "codex" | "nvidia" | "opencode";

export interface AttachedFile {
  name: string;
  path: string;
  url: string;
  mime: string;
  size: number;
}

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
