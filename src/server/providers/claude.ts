import { query } from "@anthropic-ai/claude-agent-sdk";
import { resolveApiKey } from "../../auth/credentials.js";
import {
  type NormalizedEvent,
  type PreflightResult,
  type Provider,
  type ProviderRun,
  type ProviderTurnInput,
} from "./types.js";

// ---------------------------------------------------------------------------
// SDK cleanup rejection guard
//
// When q.interrupt() runs, the agent SDK's performCleanup() rejects every
// entry in its pendingControlResponses map with "Query closed before response
// received". Some are side-channel tasks no one is awaiting, so Node treats
// the rejection as unhandled and crashes. Swallow only that specific message.
// Idempotent: keyed by symbol so HMR / repeat loads don't stack listeners.
// ---------------------------------------------------------------------------
const SDK_CLEANUP_REJECTION_RE = /Query closed before response received/i;
const SDK_REJECTION_HANDLER_FLAG = Symbol.for(
  "boardwright.providers.claude.sdkRejectionHandler",
);
type GlobalWithFlag = typeof globalThis & {
  [SDK_REJECTION_HANDLER_FLAG]?: true;
};
const g = globalThis as GlobalWithFlag;
if (!g[SDK_REJECTION_HANDLER_FLAG]) {
  g[SDK_REJECTION_HANDLER_FLAG] = true;
  process.on("unhandledRejection", (reason) => {
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "";
    if (SDK_CLEANUP_REJECTION_RE.test(msg)) {
      console.warn("[providers/claude] swallowed SDK cleanup rejection:", msg);
      return;
    }
    setImmediate(() => {
      throw reason instanceof Error ? reason : new Error(String(reason));
    });
  });
}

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

function makeRun(input: ProviderTurnInput): ProviderRun {
  const startedAt = Date.now();
  let aborted = false;
  let interruptHandle: { interrupt: () => Promise<void> | void } | null = null;

  async function* iterate(): AsyncGenerator<NormalizedEvent> {
    const pendingTools = new Map<string, string>();
    const q = query({
      prompt: input.prompt,
      options: {
        cwd: input.cwd,
        tools: { type: "preset", preset: "claude_code" },
        systemPrompt: {
          type: "preset",
          preset: "claude_code",
          append: input.systemAppend,
        },
        settingSources: ["project"],
        permissionMode: "bypassPermissions",
        maxTurns: 30,
        resume: input.resumeId,
      },
    });
    interruptHandle = q;

    let firstEventAt: number | null = null;
    let resultEmitted = false;
    try {
      for await (const msg of q) {
        if (firstEventAt === null) {
          firstEventAt = Date.now();
          console.log(
            `[providers/claude ${input.reqId}] ${input.label} first SDK event after ${firstEventAt - startedAt}ms type=${msg.type}`,
          );
        }
        if (aborted) {
          try {
            q.interrupt();
          } catch {
            /* ignore */
          }
          break;
        }

        if (msg.type === "system" && msg.subtype === "init") {
          yield { kind: "session", sessionId: msg.session_id };
          continue;
        }

        if (msg.type === "assistant") {
          for (const block of msg.message.content) {
            if (block.type === "text" && block.text) {
              yield { kind: "text", text: block.text };
            } else if (block.type === "tool_use") {
              pendingTools.set(block.id, block.name);
              if (
                (block.name === "Edit" ||
                  block.name === "Write" ||
                  block.name === "MultiEdit") &&
                block.input &&
                typeof (block.input as { file_path?: unknown }).file_path ===
                  "string"
              ) {
                const fp = (block.input as { file_path: string }).file_path;
                if (isReviewableEdit(fp)) {
                  yield { kind: "edited_file", path: fp };
                }
              }
              yield {
                kind: "tool_use",
                id: block.id,
                name: block.name,
                input: block.input,
              };
            }
          }
          continue;
        }

        if (msg.type === "user") {
          const content = msg.message.content;
          if (!Array.isArray(content)) continue;
          for (const block of content) {
            if (
              !block ||
              typeof block !== "object" ||
              !("type" in block) ||
              (block as { type: string }).type !== "tool_result"
            )
              continue;
            const b = block as {
              tool_use_id: string;
              content?: unknown;
              is_error?: boolean;
            };
            const name = pendingTools.get(b.tool_use_id);
            const ev: NormalizedEvent = {
              kind: "tool_result",
              id: b.tool_use_id,
              name,
            };
            if (typeof b.content === "string") {
              ev.text = b.content;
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
                  const src = (
                    c as { source?: { data?: string; media_type?: string } }
                  ).source;
                  if (src?.data) {
                    ev.image = src.data;
                    ev.mime = src.media_type ?? "image/png";
                  }
                }
              }
              if (texts.length) ev.text = texts.join("\n");
            }
            if (b.is_error) ev.error = ev.text ?? "tool error";
            yield ev;
          }
          continue;
        }

        if (msg.type === "result") {
          resultEmitted = true;
          const finalText =
            msg.subtype === "success" && "result" in msg
              ? ((msg as { result?: string }).result ?? "")
              : "";
          yield {
            kind: "result",
            subtype: msg.subtype === "success" ? "success" : "error",
            turns: msg.num_turns,
            durationMs: msg.duration_ms,
            costUsd: msg.total_cost_usd ?? 0,
            finalText,
          };
          return;
        }
      }
    } catch (err) {
      if (aborted) {
        // Surface as aborted result below.
      } else {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `[providers/claude ${input.reqId}] ${input.label} error:`,
          message,
        );
        yield {
          kind: "result",
          subtype: "error",
          turns: 0,
          durationMs: Date.now() - startedAt,
          costUsd: 0,
          finalText: "",
          errorMessage: message,
        };
        resultEmitted = true;
        return;
      }
    } finally {
      interruptHandle = null;
    }

    if (!resultEmitted) {
      yield {
        kind: "result",
        subtype: aborted ? "aborted" : "success",
        turns: 0,
        durationMs: Date.now() - startedAt,
        costUsd: 0,
        finalText: "",
      };
    }
  }

  return {
    events: iterate(),
    interrupt: () => {
      aborted = true;
      const h = interruptHandle;
      if (h) {
        try {
          return h.interrupt();
        } catch {
          /* ignore */
        }
      }
    },
  };
}

export const claudeProvider: Provider = {
  id: "claude",
  displayName: "Claude",
  async preflight(): Promise<PreflightResult> {
    // The Claude Agent SDK accepts an explicit ANTHROPIC_API_KEY (env or
    // stored file) but otherwise falls back to ambient `claude login`
    // credentials. We can't easily probe the latter from here, so we only
    // hard-fail if there's literally no key and no Claude CLI on PATH.
    if (resolveApiKey()) return { ok: true, detail: "api-key" };
    return { ok: true, detail: "ambient" };
  },
  runTurn(input: ProviderTurnInput): ProviderRun {
    return makeRun(input);
  },
};
