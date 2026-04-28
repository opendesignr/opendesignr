import { randomBytes } from "node:crypto";

import OpenAI from "openai";
import type {
  ChatCompletionFunctionTool,
  ChatCompletionMessageParam,
  ChatCompletionToolMessageParam,
} from "openai/resources/chat/completions";

import { resolveNvidiaApiKey } from "../../auth/credentials.js";
import { resolveNvidiaProviderConfig } from "../../settings.js";
import { generateImage } from "../image-gen.js";
import {
  adaptBwTools,
  buildFsTools,
  tool,
  type ToolCtx,
  type ToolExec,
} from "./fs-tools.js";
import { isReviewableEdit, resolveInCwd } from "./shared.js";
import {
  type NormalizedEvent,
  type PreflightResult,
  type Provider,
  type ProviderRun,
  type ProviderTurnInput,
} from "./types.js";

// ---------------------------------------------------------------------------
// Why a hand-rolled loop instead of @openai/agents?
//
// NVIDIA NIM's hosted endpoint cold-boots each model on first call — for
// z-ai/glm-5.1 the first response chunk takes ~45s. The Agents SDK has
// internal timeouts/retries that fire before the first delta ever arrives,
// leaving the chat drawer hanging. Since the raw OpenAI chat-completions
// streaming + tool_calls format is identical to what NIM emits, we can speak
// it directly with ~250 lines and no mystery timers. That also means fewer
// transitive deps (agents-core, agents-realtime) in the bundle.
// ---------------------------------------------------------------------------

// Generous — cold boots on NVIDIA's shared endpoint can take >60s for the
// first chunk. The per-turn maxTurns limit is what actually caps runaway loops.
const REQUEST_TIMEOUT_MS = 10 * 60_000;
const MAX_TURNS = 500;

interface NvidiaRequestOverrides {
  maxTokens: number;
  extraBody?: Record<string, unknown>;
}

const MODEL_OVERRIDES: Record<string, NvidiaRequestOverrides> = {
  "deepseek-ai/deepseek-v4-pro": {
    maxTokens: 16384,
    extraBody: { chat_template_kwargs: { thinking: false } },
  },
};
const FALLBACK_OVERRIDES: NvidiaRequestOverrides = { maxTokens: 8192 };

function buildTools(): ToolExec[] {
  return [
    ...buildFsTools(),
    tool(
      "GenerateImage",
      "Generate an AI image using NVIDIA FLUX.2 [klein] 4B and save it to boards/assets/_generated/. Returns the saved file path and public URL.",
      {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Detailed image generation prompt." },
          width: { type: "number", description: "Desired width in pixels." },
          height: { type: "number", description: "Desired height in pixels." },
          seed: { type: "number", description: "Generation seed. Default 0." },
          steps: { type: "number", enum: [1, 2, 3, 4], description: "Inference steps. Default 4." },
          assetName: { type: "string", description: "Optional base name for the saved PNG." },
        },
        required: ["prompt"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const prompt = String(args.prompt);
        if (!prompt) return "ERROR: prompt is required";
        try {
          const asset = await generateImage(
            {
              prompt,
              width: typeof args.width === "number" ? args.width : undefined,
              height: typeof args.height === "number" ? args.height : undefined,
              seed: typeof args.seed === "number" ? args.seed : undefined,
              steps: [1, 2, 3, 4].includes(args.steps as number) ? (args.steps as 1 | 2 | 3 | 4) : undefined,
              assetName: typeof args.assetName === "string" ? args.assetName : undefined,
            },
            ctx.cwd,
          );
          return `Generated image saved to ${asset.path} (${asset.size} bytes). Public URL: ${asset.url}`;
        } catch (err) {
          return `ERROR: ${err instanceof Error ? err.message : String(err)}`;
        }
      },
    ),
    ...adaptBwTools(),
  ];
}

// ---------------------------------------------------------------------------
// Session store — NIM chat completions is stateless, so resume is just a
// cache of the running ChatCompletionMessageParam[] keyed by a synthetic id.
// ---------------------------------------------------------------------------

interface SessionRecord {
  messages: ChatCompletionMessageParam[];
  touchedAt: number;
}
const SESSIONS = new Map<string, SessionRecord>();
const SESSION_TTL_MS = 30 * 60_000;

function gcSessions(): void {
  const now = Date.now();
  for (const [id, rec] of SESSIONS) {
    if (now - rec.touchedAt > SESSION_TTL_MS) SESSIONS.delete(id);
  }
}

function buildInstructions(input: ProviderTurnInput): string {
  const base =
    "You are Boardwright's NVIDIA-NIM-backed design agent, running inside a " +
    "zero-build React/JSX canvas. You have Read/Write/Edit/Bash/Glob/Grep " +
    "tools scoped to the user's project directory. Be terse. Lead with the " +
    "change, not the explanation. Prefer Edit over Write for targeted changes; " +
    "Write only for whole-file rewrites or new files. When you need to act, " +
    "CALL A TOOL — do not describe the action in prose.";
  return input.systemAppend ? `${base}\n\n${input.systemAppend}` : base;
}

// Accumulator for a streaming tool_call assembled from many delta chunks.
interface PendingToolCall {
  id: string;
  name: string;
  args: string;
}

// ---------------------------------------------------------------------------
// Per-turn driver — runs the agent loop until the model emits finish_reason
// 'stop' (or 'length'), or until MAX_TURNS exhausted.
// ---------------------------------------------------------------------------

function makeRun(input: ProviderTurnInput): ProviderRun {
  const startedAt = Date.now();
  const ac = new AbortController();
  let aborted = false;

  async function* iterate(): AsyncGenerator<NormalizedEvent> {
    const apiKey = resolveNvidiaApiKey();
    if (!apiKey) {
      yield {
        kind: "result",
        subtype: "error",
        turns: 0,
        durationMs: 0,
        costUsd: null,
        finalText: "",
        errorMessage:
          "NVIDIA API key missing. Run `boardwright auth --provider nvidia --key nvapi-…` or set NVIDIA_API_KEY.",
      };
      return;
    }

    const providerConfig = resolveNvidiaProviderConfig();
    const client = new OpenAI({
      apiKey,
      baseURL: providerConfig.baseUrl,
      timeout: REQUEST_TIMEOUT_MS,
    });

    const tools = buildTools();
    const toolByName = new Map(tools.map((t) => [t.spec.function.name, t]));
    const toolSpecs: ChatCompletionFunctionTool[] = tools.map((t) => t.spec);

    const editedFiles = new Set<string>();
    const ctx: ToolCtx = {
      cwd: input.cwd,
      serverUrl: input.serverUrl,
      readOnly: input.label === "review",
      editedFiles,
      signal: ac.signal,
      history: input.history,
    };

    gcSessions();
    const sessionId = input.resumeId ?? randomBytes(9).toString("base64url");
    yield { kind: "session", sessionId };

    const prior = input.resumeId ? SESSIONS.get(input.resumeId) : null;
    const messages: ChatCompletionMessageParam[] = prior
      ? [...prior.messages, { role: "user", content: input.prompt }]
      : [
          { role: "system", content: buildInstructions(input) },
          { role: "user", content: input.prompt },
        ];

    let finalText = "";
    let turns = 0;

    const overrides = MODEL_OVERRIDES[providerConfig.model] ?? FALLBACK_OVERRIDES;
    process.stderr.write(
      `[providers/nvidia ${input.reqId}] model=${providerConfig.model} maxTokens=${overrides.maxTokens} extraBody=${overrides.extraBody ? JSON.stringify(overrides.extraBody) : "none"}\n`,
    );

    try {
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        turns = turn + 1;
        if (aborted) break;

        const stream = await client.chat.completions.create(
          {
            model: providerConfig.model,
            messages,
            tools: toolSpecs,
            tool_choice: "auto",
            temperature: 1.0,
            top_p: 0.95,
            max_tokens: overrides.maxTokens,
            stream: true,
            // Vacuous-type spread keeps the `stream: true` literal narrowing
            // (broader casts widen the return to ChatCompletion | Stream).
            ...((overrides.extraBody ?? {}) as Record<string, never>),
          },
          { signal: ac.signal },
        );

        let firstChunkAt: number | null = null;
        let finishReason: string | null = null;
        let assistantText = "";
        const pendingByIndex = new Map<number, PendingToolCall>();

        for await (const chunk of stream) {
          if (aborted) break;
          if (firstChunkAt === null) {
            firstChunkAt = Date.now();
            process.stderr.write(
              `[providers/nvidia ${input.reqId}] ${input.label} turn=${turns} first chunk @ ${firstChunkAt - startedAt}ms\n`,
            );
          }
          const choice = chunk.choices?.[0];
          if (!choice) continue;
          const delta = choice.delta ?? {};
          if (typeof delta.content === "string" && delta.content.length) {
            assistantText += delta.content;
            yield { kind: "text", text: delta.content };
          }
          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const idx = typeof tc.index === "number" ? tc.index : 0;
              let pending = pendingByIndex.get(idx);
              if (!pending) {
                pending = { id: "", name: "", args: "" };
                pendingByIndex.set(idx, pending);
              }
              if (tc.id) pending.id = tc.id;
              if (tc.function?.name) pending.name = tc.function.name;
              if (typeof tc.function?.arguments === "string") {
                pending.args += tc.function.arguments;
              }
            }
          }
          if (choice.finish_reason) finishReason = choice.finish_reason;
        }

        if (aborted) break;
        if (assistantText) finalText = assistantText;

        const completedCalls = [...pendingByIndex.entries()]
          .sort(([a], [b]) => a - b)
          .map(([, v]) => v)
          .filter((c) => c.name && c.id);

        if (completedCalls.length === 0) {
          // Plain text turn — we're done.
          process.stderr.write(
            `[providers/nvidia ${input.reqId}] ${input.label} finish=${finishReason ?? "unset"} turns=${turns} no tool calls\n`,
          );
          break;
        }

        // Push the assistant's own tool_calls message so the next turn has
        // the full conversation shape that NIM's chat template expects.
        messages.push({
          role: "assistant",
          content: assistantText || null,
          tool_calls: completedCalls.map((c) => ({
            id: c.id,
            type: "function" as const,
            function: { name: c.name, arguments: c.args },
          })),
        });

        // Execute each tool call in order, emitting tool_use + tool_result
        // and pushing the corresponding tool-role message back into history.
        for (const call of completedCalls) {
          if (aborted) break;
          let parsed: Record<string, unknown> = {};
          try {
            parsed = call.args ? JSON.parse(call.args) : {};
          } catch {
            /* leave empty — the tool exec may return an error */
          }

          // edited_file signaling mirrors claude.ts
          if (
            (call.name === "Write" || call.name === "Edit") &&
            typeof parsed.file_path === "string"
          ) {
            const abs = resolveInCwd(ctx.cwd, parsed.file_path);
            if (isReviewableEdit(abs)) {
              yield { kind: "edited_file", path: abs };
            }
          }
          yield {
            kind: "tool_use",
            id: call.id,
            name: call.name,
            input: parsed,
          };

          const def = toolByName.get(call.name);
          let result: string;
          if (!def) {
            result = `ERROR: unknown tool "${call.name}"`;
          } else {
            try {
              result = await def.exec(parsed, ctx);
            } catch (err) {
              result = `ERROR: ${err instanceof Error ? err.message : String(err)}`;
            }
          }

          yield {
            kind: "tool_result",
            id: call.id,
            name: call.name,
            text: result,
          };

          const toolMsg: ChatCompletionToolMessageParam = {
            role: "tool",
            tool_call_id: call.id,
            content: result,
          };
          messages.push(toolMsg);
        }

        if (finishReason === "stop" || finishReason === "length") break;
        // Otherwise loop back and let the model react to tool results.
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!aborted) {
        process.stderr.write(
          `[providers/nvidia ${input.reqId}] ${input.label} stream error: ${message}\n`,
        );
        yield {
          kind: "result",
          subtype: "error",
          turns,
          durationMs: Date.now() - startedAt,
          costUsd: null,
          finalText,
          errorMessage: message,
        };
        return;
      }
    }

    // Persist the conversation so chat.ts's fix turn can resume.
    SESSIONS.set(sessionId, { messages, touchedAt: Date.now() });

    yield {
      kind: "result",
      subtype: aborted ? "aborted" : "success",
      turns,
      durationMs: Date.now() - startedAt,
      costUsd: null,
      finalText,
    };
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

// ---------------------------------------------------------------------------
// Provider entry
// ---------------------------------------------------------------------------

export const nvidiaProvider: Provider = {
  id: "nvidia",
  displayName: "NVIDIA NIM",
  async preflight(): Promise<PreflightResult> {
    if (resolveNvidiaApiKey()) return { ok: true, detail: "api-key" };
    return {
      ok: false,
      reason: "NVIDIA API key missing.",
      howto:
        "Run `boardwright auth --provider nvidia --key nvapi-…` or set NVIDIA_API_KEY in your env.",
    };
  },
  runTurn(input: ProviderTurnInput): ProviderRun {
    return makeRun(input);
  },
};
