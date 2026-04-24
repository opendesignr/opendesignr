import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import OpenAI from "openai";
import type {
  ChatCompletionFunctionTool,
  ChatCompletionMessageParam,
  ChatCompletionToolMessageParam,
} from "openai/resources/chat/completions";

import { resolveOpencodeApiKey } from "../../auth/credentials.js";
import {
  adaptBwTools,
  buildFsTools,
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
// OpenCode Go provider
//
// OpenCode Go exposes an OpenAI-compatible chat-completions endpoint. We
// speak it directly with the raw openai client (same pattern as nvidia.ts).
// The model defaults to kimi-k2.6; override via BOARDWRIGHT_OPENCODE_MODEL.
// ---------------------------------------------------------------------------

const BASE_URL =
  process.env.BOARDWRIGHT_OPENCODE_BASE_URL ??
  "https://opencode.ai/zen/go/v1";
const DEFAULT_MODEL =
  process.env.BOARDWRIGHT_OPENCODE_MODEL ?? "kimi-k2.6";
const REQUEST_TIMEOUT_MS = 10 * 60_000;
const MAX_TURNS = 30;

async function buildUserContent(
  input: ProviderTurnInput,
): Promise<string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>> {
  const images = input.files?.filter((f) => f.mime.startsWith("image/")) ?? [];
  if (!images.length) return input.prompt;

  const parts: Array<
    { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
  > = [{ type: "text", text: input.prompt }];

  for (const img of images) {
    try {
      const data = await readFile(img.path);
      const b64 = data.toString("base64");
      parts.push({
        type: "image_url",
        image_url: { url: `data:${img.mime};base64,${b64}` },
      });
    } catch (err) {
      process.stderr.write(
        `[providers/opencode] failed to read image ${img.path}: ${err instanceof Error ? err.message : String(err)}\n`,
      );
    }
  }
  return parts;
}

function buildTools(): ToolExec[] {
  return [...buildFsTools(), ...adaptBwTools()];
}

// ---------------------------------------------------------------------------
// Session store — chat completions is stateless, so resume is just a cache of
// the running ChatCompletionMessageParam[] keyed by a synthetic id.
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

// Skills change rarely (the user runs `boardwright skills add ...`); reading
// every SKILL.md from disk on every turn was showing up in profiles for long
// conversations. Cache per cwd with a short TTL so adding a skill mid-session
// still picks up within ~30s without restarting the dev server.
const SKILLS_CACHE = new Map<string, { value: string; loadedAt: number }>();
const SKILLS_TTL_MS = 30_000;

async function loadSkills(cwd: string): Promise<string> {
  const cached = SKILLS_CACHE.get(cwd);
  if (cached && Date.now() - cached.loadedAt < SKILLS_TTL_MS) {
    return cached.value;
  }
  const skillsRoot = resolve(cwd, ".claude", "skills");
  if (!existsSync(skillsRoot)) {
    SKILLS_CACHE.set(cwd, { value: "", loadedAt: Date.now() });
    return "";
  }
  let entries: string[];
  try {
    entries = await readdir(skillsRoot);
  } catch {
    SKILLS_CACHE.set(cwd, { value: "", loadedAt: Date.now() });
    return "";
  }
  const parts: string[] = [];
  for (const name of entries.sort()) {
    if (name.startsWith(".")) continue;
    const skillPath = resolve(skillsRoot, name, "SKILL.md");
    if (!existsSync(skillPath)) continue;
    let raw: string;
    try {
      raw = await readFile(skillPath, "utf-8");
    } catch {
      continue;
    }
    parts.push(`--- Skill: ${name} ---\n${raw.trim()}\n`);
  }
  const value = parts.join("\n");
  SKILLS_CACHE.set(cwd, { value, loadedAt: Date.now() });
  return value;
}

async function buildInstructions(input: ProviderTurnInput): Promise<string> {
  const skillsBlock = await loadSkills(input.cwd);
  const base =
    "You are Boardwright's OpenCode Go-backed design agent, running inside a " +
    "zero-build React/JSX canvas. You have Read/Write/Edit/Bash/Glob/Grep " +
    "tools scoped to the user's project directory. Be terse. Lead with the " +
    "change, not the explanation. Prefer Edit over Write for targeted changes; " +
    "Write only for whole-file rewrites or new files. When you need to act, " +
    "CALL A TOOL — do not describe the action in prose.\n\n" +
    "MANDATORY COMPONENT INSPECTION — before creating or editing ANY board, you MUST " +
    "read every file in the `components/` directory (e.g. `components/primitives.jsx`). " +
    "These files define the ONLY available UI primitives (Box, Card, Text, Button, Stack, etc.) " +
    "and their exact prop signatures. Do NOT assume standard React/CSS props work — " +
    "inspect the source and use ONLY the props each component actually accepts. " +
    "For example, if Box only accepts `radius` and not `borderRadius`, use `radius`. " +
    "If a primitive lacks a prop you need, wrap it with an inline `style={{...}}` prop, " +
    "or create the element with a plain `<div>` instead. NEVER invent props on primitives.";
  let out = base;
  if (skillsBlock) {
    out += "\n\n--- INSTALLED SKILLS ---\n\n" + skillsBlock;
  }
  if (input.systemAppend) {
    out += "\n\n" + input.systemAppend;
  }
  return out;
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
    const apiKey = resolveOpencodeApiKey();
    if (!apiKey) {
      yield {
        kind: "result",
        subtype: "error",
        turns: 0,
        durationMs: 0,
        costUsd: null,
        finalText: "",
        errorMessage:
          "OpenCode Go API key missing. Run `boardwright auth --provider opencode --key <key>` or set BOARDWRIGHT_OPENCODE_API_KEY.",
      };
      return;
    }

    const client = new OpenAI({
      apiKey,
      baseURL: BASE_URL,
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
    const userContent = await buildUserContent(input);
    const systemContent = await buildInstructions(input);
    const messages: ChatCompletionMessageParam[] = prior
      ? [...prior.messages, { role: "user", content: userContent }]
      : [
          { role: "system", content: systemContent },
          { role: "user", content: userContent },
        ];

    let finalText = "";
    let turns = 0;

    try {
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        turns = turn + 1;
        if (aborted) break;

        const stream = await client.chat.completions.create(
          {
            model: DEFAULT_MODEL,
            messages,
            tools: toolSpecs,
            tool_choice: "auto",
            temperature: 1.0,
            top_p: 0.95,
            max_tokens: 8192,
            stream: true,
          },
          { signal: ac.signal },
        );

        let firstChunkAt: number | null = null;
        let finishReason: string | null = null;
        let assistantText = "";
        let reasoningContent = "";
        const pendingByIndex = new Map<number, PendingToolCall>();

        for await (const chunk of stream) {
          if (aborted) break;
          if (firstChunkAt === null) {
            firstChunkAt = Date.now();
            process.stderr.write(
              `[providers/opencode ${input.reqId}] ${input.label} turn=${turns} first chunk @ ${firstChunkAt - startedAt}ms\n`,
            );
          }
          const choice = chunk.choices?.[0];
          if (!choice) continue;
          const delta = choice.delta ?? {};
          if (typeof delta.content === "string" && delta.content.length) {
            assistantText += delta.content;
            yield { kind: "text", text: delta.content };
          }
          // kimi-k2.6 emits reasoning text in delta.reasoning; we must
          // accumulate it so the next turn's assistant message can include
          // reasoning_content (required when thinking is enabled).
          const reasoning = (delta as { reasoning?: string }).reasoning;
          if (typeof reasoning === "string" && reasoning.length) {
            reasoningContent += reasoning;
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
            `[providers/opencode ${input.reqId}] ${input.label} finish=${finishReason ?? "unset"} turns=${turns} no tool calls\n`,
          );
          break;
        }

        // Push the assistant's own tool_calls message so the next turn has
        // the full conversation shape that the chat template expects.
        // kimi-k2.6 requires content to be a string (not null) when tool_calls
        // are present — "thinking" mode rejects null content. It also requires
        // reasoning_content when thinking is enabled.
        const assistantMsg: ChatCompletionMessageParam & {
          reasoning_content?: string;
        } = {
          role: "assistant",
          content: assistantText || "",
          tool_calls: completedCalls.map((c) => ({
            id: c.id,
            type: "function" as const,
            function: { name: c.name, arguments: c.args },
          })),
          ...(reasoningContent ? { reasoning_content: reasoningContent } : {}),
        };
        messages.push(assistantMsg);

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
          `[providers/opencode ${input.reqId}] ${input.label} stream error: ${message}\n`,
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

export const opencodeProvider: Provider = {
  id: "opencode",
  displayName: "OpenCode Go",
  async preflight(): Promise<PreflightResult> {
    if (resolveOpencodeApiKey()) return { ok: true, detail: "api-key" };
    return {
      ok: false,
      reason: "OpenCode Go API key missing.",
      howto:
        "Run `boardwright auth --provider opencode --key <key>` or set BOARDWRIGHT_OPENCODE_API_KEY in your env.",
    };
  },
  runTurn(input: ProviderTurnInput): ProviderRun {
    return makeRun(input);
  },
};
