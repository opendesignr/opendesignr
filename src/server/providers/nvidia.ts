import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";

import OpenAI from "openai";
import type {
  ChatCompletionFunctionTool,
  ChatCompletionMessageParam,
  ChatCompletionToolMessageParam,
} from "openai/resources/chat/completions";

import { resolveNvidiaApiKey } from "../../auth/credentials.js";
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

const BASE_URL =
  process.env.BOARDWRIGHT_NVIDIA_BASE_URL ??
  "https://integrate.api.nvidia.com/v1";
const DEFAULT_MODEL =
  process.env.BOARDWRIGHT_NVIDIA_MODEL ?? "z-ai/glm-5.1";
// Generous — cold boots on NVIDIA's shared endpoint can take >60s for the
// first chunk. The per-turn maxTurns limit is what actually caps runaway loops.
const REQUEST_TIMEOUT_MS = 10 * 60_000;
const MAX_TURNS = 30;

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

function resolveInCwd(cwd: string, p: string): string {
  return isAbsolute(p) ? p : resolve(cwd, p);
}

// ---------------------------------------------------------------------------
// Tool surface — JSON Schema (no zod) so the request payload is exactly what
// NIM sees in the HTTP trace. Each entry carries its own executor.
// ---------------------------------------------------------------------------

interface ToolExec {
  spec: ChatCompletionFunctionTool;
  exec: (
    args: Record<string, unknown>,
    ctx: ToolCtx,
  ) => Promise<string>;
}

interface ToolCtx {
  cwd: string;
  readOnly: boolean;
  editedFiles: Set<string>;
  signal: AbortSignal;
}

function tool(
  name: string,
  description: string,
  schema: Record<string, unknown>,
  exec: (args: Record<string, unknown>, ctx: ToolCtx) => Promise<string>,
): ToolExec {
  return {
    spec: {
      type: "function",
      function: {
        name,
        description,
        parameters: schema,
      },
    },
    exec,
  };
}

function buildTools(): ToolExec[] {
  return [
    tool(
      "Read",
      "Read a file from disk. Paths are resolved against the project cwd.",
      {
        type: "object",
        properties: {
          file_path: { type: "string" },
          offset: {
            type: "integer",
            description: "1-indexed line to start at",
          },
          limit: { type: "integer", description: "Maximum lines to return" },
        },
        required: ["file_path"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const fp = String(args.file_path);
        const abs = resolveInCwd(ctx.cwd, fp);
        const raw = await readFile(abs, "utf-8");
        const offset = typeof args.offset === "number" ? args.offset : 0;
        const limit = typeof args.limit === "number" ? args.limit : 0;
        if (!offset && !limit) return raw;
        const lines = raw.split("\n");
        const start = Math.max(0, offset ? offset - 1 : 0);
        const end = limit ? start + limit : lines.length;
        return lines.slice(start, end).join("\n");
      },
    ),
    tool(
      "Write",
      "Create or overwrite a file. Refuses in read-only mode.",
      {
        type: "object",
        properties: {
          file_path: { type: "string" },
          content: { type: "string" },
        },
        required: ["file_path", "content"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        if (ctx.readOnly) return "ERROR: read-only mode; Write is disabled.";
        const fp = String(args.file_path);
        const content = String(args.content ?? "");
        const abs = resolveInCwd(ctx.cwd, fp);
        await mkdir(dirname(abs), { recursive: true });
        await writeFile(abs, content, "utf-8");
        if (isReviewableEdit(abs)) ctx.editedFiles.add(abs);
        return `wrote ${content.length} chars to ${abs}`;
      },
    ),
    tool(
      "Edit",
      "Replace a unique substring in a file. Fails if old_string isn't found or appears more than once (unless replace_all is true). Refuses in read-only mode.",
      {
        type: "object",
        properties: {
          file_path: { type: "string" },
          old_string: { type: "string" },
          new_string: { type: "string" },
          replace_all: { type: "boolean" },
        },
        required: ["file_path", "old_string", "new_string"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        if (ctx.readOnly) return "ERROR: read-only mode; Edit is disabled.";
        const fp = String(args.file_path);
        const oldStr = String(args.old_string ?? "");
        const newStr = String(args.new_string ?? "");
        const replaceAll = !!args.replace_all;
        const abs = resolveInCwd(ctx.cwd, fp);
        const raw = await readFile(abs, "utf-8");
        if (!raw.includes(oldStr)) {
          return `ERROR: old_string not found in ${abs}`;
        }
        let out: string;
        if (replaceAll) {
          out = raw.split(oldStr).join(newStr);
        } else {
          const first = raw.indexOf(oldStr);
          const next = raw.indexOf(oldStr, first + oldStr.length);
          if (next !== -1) {
            return `ERROR: old_string matches ${raw.split(oldStr).length - 1} times; pass replace_all:true or give more context.`;
          }
          out = raw.slice(0, first) + newStr + raw.slice(first + oldStr.length);
        }
        await writeFile(abs, out, "utf-8");
        if (isReviewableEdit(abs)) ctx.editedFiles.add(abs);
        return `edited ${abs}`;
      },
    ),
    tool(
      "Bash",
      "Run a shell command via /bin/sh. Output is stdout+stderr (cap: 200KB). Non-zero exit codes are reported.",
      {
        type: "object",
        properties: {
          command: { type: "string" },
          timeout_ms: { type: "integer" },
        },
        required: ["command"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const command = String(args.command);
        const tmo = Math.min(
          Math.max(
            typeof args.timeout_ms === "number" ? args.timeout_ms : 120_000,
            1000,
          ),
          600_000,
        );
        return await new Promise<string>((res) => {
          const child = spawn("/bin/sh", ["-c", command], {
            cwd: ctx.cwd,
            env: process.env,
          });
          let out = "";
          let capped = false;
          const grab = (chunk: Buffer) => {
            if (capped) return;
            if (out.length + chunk.length > 200_000) {
              out += chunk.subarray(0, 200_000 - out.length).toString("utf-8");
              out += "\n…(truncated)";
              capped = true;
              return;
            }
            out += chunk.toString("utf-8");
          };
          child.stdout.on("data", grab);
          child.stderr.on("data", grab);
          const killTimer = setTimeout(() => child.kill("SIGKILL"), tmo);
          const onAbort = () => child.kill("SIGKILL");
          ctx.signal.addEventListener("abort", onAbort, { once: true });
          child.on("close", (code) => {
            clearTimeout(killTimer);
            ctx.signal.removeEventListener("abort", onAbort);
            const prefix = code === 0 ? "" : `exit_code=${code ?? "?"}\n`;
            res(prefix + out);
          });
          child.on("error", (err) => {
            clearTimeout(killTimer);
            ctx.signal.removeEventListener("abort", onAbort);
            res(`ERROR: ${err.message}`);
          });
        });
      },
    ),
    tool(
      "Glob",
      "List files matching a glob pattern (up to 500 paths). Uses bash globstar.",
      {
        type: "object",
        properties: {
          pattern: { type: "string" },
          path: { type: "string" },
        },
        required: ["pattern"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const pattern = String(args.pattern);
        const dir = args.path ? resolveInCwd(ctx.cwd, String(args.path)) : ctx.cwd;
        const safe = pattern.replace(/'/g, "'\\''");
        const cmd = `shopt -s globstar nullglob 2>/dev/null; printf '%s\\n' ${safe} 2>/dev/null | head -500`;
        return await new Promise<string>((res) => {
          const child = spawn("/bin/bash", ["-O", "globstar", "-c", cmd], {
            cwd: dir,
            env: process.env,
          });
          let out = "";
          child.stdout.on("data", (c: Buffer) => (out += c.toString("utf-8")));
          child.on("close", () => res(out.trim() || "(no matches)"));
          child.on("error", (err) => res(`ERROR: ${err.message}`));
        });
      },
    ),
    tool(
      "Grep",
      "Search file contents with ripgrep (rg). Returns matching lines (capped at 500).",
      {
        type: "object",
        properties: {
          pattern: { type: "string" },
          path: { type: "string" },
          glob: { type: "string" },
          case_insensitive: { type: "boolean" },
        },
        required: ["pattern"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const pattern = String(args.pattern);
        const target = args.path
          ? resolveInCwd(ctx.cwd, String(args.path))
          : ctx.cwd;
        const rgArgs = ["--no-heading", "-n", "--color", "never"];
        if (args.case_insensitive) rgArgs.push("-i");
        if (args.glob) rgArgs.push("--glob", String(args.glob));
        rgArgs.push("--max-count", "100", "--max-filesize", "2M");
        rgArgs.push("-e", pattern, target);
        return await new Promise<string>((res) => {
          const child = spawn("rg", rgArgs, {
            cwd: ctx.cwd,
            env: process.env,
          });
          let out = "";
          const grab = (c: Buffer) => {
            if (out.length > 120_000) return;
            out += c.toString("utf-8");
          };
          child.stdout.on("data", grab);
          child.stderr.on("data", grab);
          child.on("close", (code) => {
            if (code === 1 && !out) res("(no matches)");
            else if (out) res(out.split("\n").slice(0, 500).join("\n"));
            else res(`rg exited with ${code ?? "?"}`);
          });
          child.on("error", (err) => {
            res(
              `ERROR: ${err.message} (ripgrep not on PATH? install with \`brew install ripgrep\`)`,
            );
          });
        });
      },
    ),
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
      readOnly: input.label === "review",
      editedFiles,
      signal: ac.signal,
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
        const pendingByIndex = new Map<number, PendingToolCall>();

        for await (const chunk of stream) {
          if (aborted) break;
          if (firstChunkAt === null) {
            firstChunkAt = Date.now();
            console.log(
              `[providers/nvidia ${input.reqId}] ${input.label} turn=${turns} first chunk @ ${firstChunkAt - startedAt}ms`,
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
          console.log(
            `[providers/nvidia ${input.reqId}] ${input.label} finish=${finishReason ?? "unset"} turns=${turns} no tool calls`,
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
        console.warn(
          `[providers/nvidia ${input.reqId}] ${input.label} stream error:`,
          message,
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
