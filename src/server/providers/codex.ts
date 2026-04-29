import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import {
  Codex,
  type Thread,
  type ThreadEvent,
  type ThreadItem,
} from "@openai/codex-sdk";
import { isReviewableEdit } from "./shared.js";
import {
  type NormalizedEvent,
  type PreflightResult,
  type Provider,
  type ProviderRun,
  type ProviderTurnInput,
} from "./types.js";
import { resolveOpenaiApiKey } from "../../auth/credentials.js";
import { codexShouldUseApiKey, resolveCodexProviderConfig } from "../../settings.js";

const CODEX_AUTH_PATH = resolve(homedir(), ".codex", "auth.json");

function buildCodex(serverUrl: string): Codex {
  // Always feed an explicit env so the SDK does not silently inherit
  // OPENAI_API_KEY (which would override the ChatGPT subscription auth
  // stored in ~/.codex/auth.json — see openai/codex#2733). The escape
  // hatch BOARDWRIGHT_CODEX_USE_API_KEY=1 forwards the key intentionally.
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v !== "string") continue;
    if (k === "OPENAI_API_KEY" && !codexShouldUseApiKey()) {
      continue;
    }
    env[k] = v;
  }
  const storedOpenaiKey = resolveOpenaiApiKey();
  if (storedOpenaiKey && codexShouldUseApiKey()) {
    env.OPENAI_API_KEY = storedOpenaiKey;
    env.OPENDESIGNR_CODEX_USE_API_KEY = "1";
    env.BOARDWRIGHT_CODEX_USE_API_KEY = "1";
  }
  // Inject the opendesignr stdio MCP server so Codex can call our
  // selection-aware tools (generate_image_for_element, patch_loc, etc.)
  // directly instead of shelling out to curl. OPENDESIGNR_SERVER_URL tells
  // the spawned mcp process to reuse THIS dev-server (same selection state,
  // same port) rather than booting a second one on a random port.
  return new Codex({
    env,
    config: {
      mcp_servers: {
        opendesignr: {
          command: "npx",
          args: ["opendesignr", "mcp"],
          env: { OPENDESIGNR_SERVER_URL: serverUrl },
        },
      },
    },
  });
}

let warnedAboutApiKey = false;
function maybeWarnApiKey(): void {
  if (warnedAboutApiKey) return;
  if (
    process.env.OPENAI_API_KEY &&
    !codexShouldUseApiKey()
  ) {
    console.warn(
      "[providers/codex] OPENAI_API_KEY present in env; ignoring it and using ChatGPT subscription auth from ~/.codex/auth.json. Set BOARDWRIGHT_CODEX_USE_API_KEY=1 to forward the key instead.",
    );
    warnedAboutApiKey = true;
  }
}

function deriveFileToolName(item: {
  changes: { kind: "add" | "delete" | "update" }[];
}): string {
  const kinds = new Set(item.changes.map((c) => c.kind));
  if (item.changes.length > 1) return "ApplyPatch";
  if (kinds.has("add")) return "Write";
  if (kinds.has("delete")) return "Delete";
  return "Edit";
}

function* mapItemStarted(item: ThreadItem): Generator<NormalizedEvent> {
  switch (item.type) {
    case "command_execution":
      yield {
        kind: "tool_use",
        id: item.id,
        name: "Bash",
        input: { command: item.command },
      };
      return;
    case "file_change": {
      const name = deriveFileToolName(item);
      yield {
        kind: "tool_use",
        id: item.id,
        name,
        input: { changes: item.changes },
      };
      for (const ch of item.changes) {
        if (isReviewableEdit(ch.path)) {
          yield { kind: "edited_file", path: ch.path };
        }
      }
      return;
    }
    case "mcp_tool_call":
      yield {
        kind: "tool_use",
        id: item.id,
        name: `mcp:${item.server}/${item.tool}`,
        input: item.arguments,
      };
      return;
    case "web_search":
      yield {
        kind: "tool_use",
        id: item.id,
        name: "WebSearch",
        input: { query: item.query },
      };
      return;
    default:
      return;
  }
}

function* mapItemCompleted(
  item: ThreadItem,
  agentMessageSink: { lastText: string },
): Generator<NormalizedEvent> {
  switch (item.type) {
    case "agent_message":
      if (item.text) {
        agentMessageSink.lastText = item.text;
        yield { kind: "text", text: item.text };
      }
      return;
    case "reasoning":
      // Per design: hidden from the UI (Claude has no reasoning channel).
      if (item.text) {
        console.log(
          `[providers/codex] reasoning (hidden): ${item.text.slice(0, 200)}${item.text.length > 200 ? "…" : ""}`,
        );
      }
      return;
    case "command_execution": {
      const text = item.aggregated_output ?? "";
      const failed = item.status === "failed" || (item.exit_code ?? 0) !== 0;
      yield {
        kind: "tool_result",
        id: item.id,
        name: "Bash",
        text,
        ...(failed
          ? {
              error: `exit_code=${item.exit_code ?? "?"} status=${item.status}`,
            }
          : {}),
      };
      return;
    }
    case "file_change": {
      const name = deriveFileToolName(item);
      const summary = item.changes
        .map((c) => `${c.kind}: ${c.path}`)
        .join("\n");
      yield {
        kind: "tool_result",
        id: item.id,
        name,
        text: summary,
        ...(item.status === "failed" ? { error: "patch failed" } : {}),
      };
      return;
    }
    case "mcp_tool_call": {
      const name = `mcp:${item.server}/${item.tool}`;
      if (item.error) {
        yield {
          kind: "tool_result",
          id: item.id,
          name,
          error: item.error.message,
        };
        return;
      }
      const text = item.result
        ? JSON.stringify(item.result.structured_content ?? item.result.content)
        : "";
      yield { kind: "tool_result", id: item.id, name, text };
      return;
    }
    case "web_search":
      yield {
        kind: "tool_result",
        id: item.id,
        name: "WebSearch",
        text: item.query,
      };
      return;
    case "error":
      yield {
        kind: "tool_result",
        id: item.id,
        error: item.message,
      };
      return;
    case "todo_list":
      // Codex's running plan — drop for visual parity with Claude.
      return;
    default:
      return;
  }
}

// Error patterns Codex emits when resume is attempted against a thread id
// whose rollout was garbage-collected (disk wipe, cross-provider bleed,
// session older than Codex's retention window). Falling back to a fresh
// thread is strictly better than failing the whole turn — we just lose the
// prior conversation, which the model would have had to re-summarize anyway.
const RESUME_FAIL_RE =
  /thread\/resume (failed|error)|no rollout found for thread id|rollout not found/i;

function makeRun(input: ProviderTurnInput): ProviderRun {
  const startedAt = Date.now();
  const ac = new AbortController();
  let aborted = false;

  async function* iterate(): AsyncGenerator<NormalizedEvent> {
    maybeWarnApiKey();
    const codex = buildCodex(input.serverUrl);
    const providerConfig = resolveCodexProviderConfig();
    const threadOptions = {
      workingDirectory: input.cwd,
      skipGitRepoCheck: true,
      approvalPolicy: "never" as const,
      sandboxMode: "danger-full-access" as const,
      ...(providerConfig.model ? { model: providerConfig.model } : {}),
    };

    // Codex has no per-thread system-prompt option; prepend the systemAppend
    // as a leading instructions block in the prompt. For resume turns this is
    // redundant (the thread already has context) but harmless — costs ~few
    // hundred tokens cached after the first turn.
    const wrappedPrompt = input.systemAppend
      ? `[Boardwright system instructions]\n${input.systemAppend}\n\n[User]\n${input.prompt}`
      : input.prompt;

    const openThread = (resumeId: string | undefined): Thread =>
      resumeId
        ? codex.resumeThread(resumeId, threadOptions)
        : codex.startThread(threadOptions);

    let thread = openThread(input.resumeId);
    let streamed;
    try {
      streamed = await thread.runStreamed(wrappedPrompt, {
        signal: ac.signal,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (input.resumeId && !aborted && RESUME_FAIL_RE.test(message)) {
        console.warn(
          `[providers/codex ${input.reqId}] resume failed for thread ${input.resumeId} — starting fresh thread. (${message})`,
        );
        thread = openThread(undefined);
        try {
          streamed = await thread.runStreamed(wrappedPrompt, {
            signal: ac.signal,
          });
        } catch (retryErr) {
          const retryMessage =
            retryErr instanceof Error ? retryErr.message : String(retryErr);
          console.warn(
            `[providers/codex ${input.reqId}] ${input.label} fresh-start after resume-fail also threw:`,
            retryMessage,
          );
          yield {
            kind: "result",
            subtype: aborted ? "aborted" : "error",
            turns: 0,
            durationMs: Date.now() - startedAt,
            costUsd: null,
            finalText: "",
            ...(aborted ? {} : { errorMessage: retryMessage }),
          };
          return;
        }
      } else {
        console.warn(
          `[providers/codex ${input.reqId}] ${input.label} runStreamed threw:`,
          message,
        );
        yield {
          kind: "result",
          subtype: aborted ? "aborted" : "error",
          turns: 0,
          durationMs: Date.now() - startedAt,
          costUsd: null,
          finalText: "",
          ...(aborted ? {} : { errorMessage: message }),
        };
        return;
      }
    }

    const agentMessageSink = { lastText: "" };
    let firstEventAt: number | null = null;
    let resultEmitted = false;

    try {
      for await (const ev of streamed.events as AsyncGenerator<ThreadEvent>) {
        if (firstEventAt === null) {
          firstEventAt = Date.now();
          console.log(
            `[providers/codex ${input.reqId}] ${input.label} first event after ${firstEventAt - startedAt}ms type=${ev.type}`,
          );
        }
        if (aborted) break;

        switch (ev.type) {
          case "thread.started":
            yield { kind: "session", sessionId: ev.thread_id };
            break;
          case "turn.started":
            // no-op
            break;
          case "item.started":
            yield* mapItemStarted(ev.item);
            break;
          case "item.updated":
            // Updates are noisy (streaming command output, partial messages).
            // Final state is delivered in item.completed.
            break;
          case "item.completed":
            yield* mapItemCompleted(ev.item, agentMessageSink);
            break;
          case "turn.completed":
            resultEmitted = true;
            yield {
              kind: "result",
              subtype: "success",
              turns: 1,
              durationMs: Date.now() - startedAt,
              costUsd: null,
              finalText: agentMessageSink.lastText,
            };
            return;
          case "turn.failed":
            resultEmitted = true;
            yield {
              kind: "result",
              subtype: "error",
              turns: 1,
              durationMs: Date.now() - startedAt,
              costUsd: null,
              finalText: agentMessageSink.lastText,
              errorMessage: ev.error.message,
            };
            return;
          case "error":
            resultEmitted = true;
            yield {
              kind: "result",
              subtype: "error",
              turns: 0,
              durationMs: Date.now() - startedAt,
              costUsd: null,
              finalText: agentMessageSink.lastText,
              errorMessage: ev.message,
            };
            return;
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (aborted || /abort/i.test(message)) {
        // fall through to resultEmitted check below
      } else {
        console.warn(
          `[providers/codex ${input.reqId}] ${input.label} stream error:`,
          message,
        );
        yield {
          kind: "result",
          subtype: "error",
          turns: 0,
          durationMs: Date.now() - startedAt,
          costUsd: null,
          finalText: agentMessageSink.lastText,
          errorMessage: message,
        };
        resultEmitted = true;
        return;
      }
    }

    if (!resultEmitted) {
      yield {
        kind: "result",
        subtype: aborted ? "aborted" : "success",
        turns: aborted ? 0 : 1,
        durationMs: Date.now() - startedAt,
        costUsd: null,
        finalText: agentMessageSink.lastText,
      };
    }
  }

  return {
    events: iterate(),
    interrupt: () => {
      aborted = true;
      try {
        ac.abort();
      } catch {
        /* ignore */
      }
    },
  };
}

export const codexProvider: Provider = {
  id: "codex",
  displayName: "Codex",
  async preflight(): Promise<PreflightResult> {
    if (resolveOpenaiApiKey() && codexShouldUseApiKey()) {
      return { ok: true, detail: "api-key" };
    }
    if (existsSync(CODEX_AUTH_PATH)) {
      return { ok: true, detail: "subscription" };
    }
    return {
      ok: false,
      reason: "Codex is not authenticated.",
      howto:
        "Run `boardwright auth --provider codex` to sign in with your ChatGPT subscription, or set OPENAI_API_KEY and BOARDWRIGHT_CODEX_USE_API_KEY=1 to use API-key billing.",
    };
  },
  runTurn(input: ProviderTurnInput): ProviderRun {
    return makeRun(input);
  },
};
