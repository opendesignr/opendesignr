import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import type { HookCallback } from "@anthropic-ai/claude-agent-sdk";
import { readFile } from "node:fs/promises";
import { isAbsolute, resolve as resolvePath } from "node:path";
import { z } from "zod";
import type { HistoryStore } from "../history/store.js";
import { resolveApiKey } from "../../auth/credentials.js";
import { resolveClaudeProviderConfig } from "../../settings.js";
import {
  toolGetCurrentSelection,
  toolPatchSelectedStyle,
  toolPatchLoc,
  toolAlignSelection,
  toolDistributeSelection,
  toolSetLayerOrder,
  toolReplaceText,
  toolInsertComponent,
  toolGenerateImageForElement,
} from "../../mcp/tools/selection.js";
import {
  type AskUserBatchFn,
  type AskUserFn,
  type NormalizedEvent,
  type PreflightResult,
  type Provider,
  type ProviderRun,
  type ProviderTurnInput,
} from "./types.js";

const STYLES_SHAPE = z.record(z.string(), z.string());

function slug(s: string, i: number): string {
  const base = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 32);
  return base || `opt-${i + 1}`;
}

function slugifyOptions(labels: string[]): Array<{ id: string; label: string }> {
  const seen = new Set<string>();
  return labels.map((label, i) => {
    let id = slug(label, i);
    let n = 2;
    while (seen.has(id)) id = `${slug(label, i)}-${n++}`;
    seen.add(id);
    return { id, label };
  });
}

// In-process MCP server exposing the boardwright selection-aware tools
// directly to the Claude agent. No subprocess, no stdio, no ensureDevServer
// round-trip — we ARE the dev-server, so the tools forward straight to the
// HTTP endpoints in this same process. That also means selection state (the
// user's current pick in the overview) is always coherent with what the
// agent sees.
function makeBoardwrightMcpServer(
  serverUrl: string,
  askUser?: AskUserFn,
  askUserBatch?: AskUserBatchFn,
) {
  const toolDefs = [
      tool(
        "pick_option",
        "Render an interactive multiple-choice card in the Boardwright chat drawer (numbered options, keyboard nav, optional freeform input, optional Skip) and block until the user picks. This is the ONLY correct way to present 2-6 design options / directions / alternatives — it replaces writing them in markdown prose. INPUT: `question` = one-sentence prompt (<~80 chars). `options` = flat string[] of 2-6 labels (`[\"Minimal — clean typographic\",\"Editorial — asymmetric split\",\"Product-led — with screenshot\"]`). `allowSkip`/`allowOther` are optional booleans (default true). MANDATORY TRIGGERS (call whenever any apply): user asks you to 'propose options' / 'show me directions' / 'seçenekler sun' / 'bana öneriler göster' / 'ne yapabiliriz' / 'alternatifler neler' / 'which do you recommend'; you're about to emit prose with 2-6 bold-labeled variants (A/B/C, 1/2/3, **name — description**) ending in '?'; or the brainstorming skill says to propose 2-3 directions. When in doubt, call `pick_option` — prose options are almost always wrong. DO NOT call for trivial yes/no, genuinely open-ended paste-copy asks, or reporting results after shipping.",
        {
          question: z.string(),
          options: z.array(z.string()),
          allowSkip: z.boolean().optional(),
          allowOther: z.boolean().optional(),
        },
        async (args) => {
          const payload = args as {
            question: string;
            options: string[];
            allowSkip?: boolean;
            allowOther?: boolean;
          };
          const options = slugifyOptions(payload.options ?? []);
          if (!askUser) {
            return {
              content: [
                {
                  type: "text",
                  text: "pick_option is unavailable in this context — fall back to asking in plain text.",
                },
              ],
              isError: true,
            };
          }
          const res = await askUser({
            question: payload.question,
            options,
            allowSkip: payload.allowSkip ?? true,
            allowOther: payload.allowOther ?? true,
          });
          if (res.aborted) {
            return {
              content: [
                {
                  type: "text",
                  text: "User aborted before answering. Stop and wait for further instructions.",
                },
              ],
            };
          }
          if (res.skipped) {
            return {
              content: [
                {
                  type: "text",
                  text: "User skipped this question. Proceed with a reasonable default and state what you assumed.",
                },
              ],
            };
          }
          if (res.text) {
            return {
              content: [
                {
                  type: "text",
                  text: `User answered (freeform): ${res.text}`,
                },
              ],
            };
          }
          if (res.choiceId) {
            const opt = options.find((o) => o.id === res.choiceId);
            return {
              content: [
                {
                  type: "text",
                  text: opt
                    ? `User picked: ${res.choiceId} — "${opt.label}"`
                    : `User picked: ${res.choiceId}`,
                },
              ],
            };
          }
          return {
            content: [
              { type: "text", text: "User gave no answer." },
            ],
          };
        },
      ),
      tool(
        "ask_questions",
        "Render a SINGLE multi-step question card in the Boardwright chat drawer (progress dots top-right, auto-advance after each answer, left-arrow to revisit a previous step) and block until all questions are answered or the user aborts. PREFER THIS over sequential `pick_option` calls whenever you have 2+ planned questions — e.g. brainstorming a new board (purpose → dimensions → tone → content). Calling `pick_option` repeatedly stacks separate cards; `ask_questions` keeps everything in one compact card with progress. INPUT: `questions` = array of 2-8 `{ question: string, options: string[] (2-6 labels), allowSkip?: boolean, allowOther?: boolean }`. Returns a summary of every answer in order. If later questions genuinely depend on earlier answers, fall back to serial `pick_option` calls instead.",
        {
          questions: z.array(
            z.object({
              question: z.string(),
              options: z.array(z.string()),
              allowSkip: z.boolean().optional(),
              allowOther: z.boolean().optional(),
            }),
          ),
        },
        async (args) => {
          const payload = args as {
            questions: Array<{
              question: string;
              options: string[];
              allowSkip?: boolean;
              allowOther?: boolean;
            }>;
          };
          const questions = (payload.questions ?? []).map((q) => ({
            question: q.question,
            options: slugifyOptions(q.options ?? []),
            allowSkip: q.allowSkip ?? true,
            allowOther: q.allowOther ?? true,
          }));
          if (!askUserBatch) {
            return {
              content: [
                {
                  type: "text",
                  text: "ask_questions is unavailable in this context — fall back to asking in plain text.",
                },
              ],
              isError: true,
            };
          }
          if (questions.length === 0) {
            return {
              content: [
                { type: "text", text: "No questions provided." },
              ],
              isError: true,
            };
          }
          const res = await askUserBatch({ questions });
          if (res.aborted) {
            return {
              content: [
                {
                  type: "text",
                  text: "User aborted before answering. Stop and wait for further instructions.",
                },
              ],
            };
          }
          const lines = res.answers.map((ans, i) => {
            const q = questions[i];
            const qText = q ? q.question : `Question ${i + 1}`;
            if (ans.aborted) return `Q${i + 1} (${qText}): aborted`;
            if (ans.skipped) return `Q${i + 1} (${qText}): skipped`;
            if (ans.text) return `Q${i + 1} (${qText}): freeform — ${ans.text}`;
            if (ans.choiceId) {
              const opt = q?.options.find((o) => o.id === ans.choiceId);
              return opt
                ? `Q${i + 1} (${qText}): ${ans.choiceId} — "${opt.label}"`
                : `Q${i + 1} (${qText}): ${ans.choiceId}`;
            }
            return `Q${i + 1} (${qText}): (no answer)`;
          });
          return {
            content: [
              { type: "text", text: `User answers:\n${lines.join("\n")}` },
            ],
          };
        },
      ),
      tool(
        "get_current_selection",
        "Return whatever element(s) the user currently has selected in the Boardwright overview. Use this FIRST when the user says 'this' / 'the selected thing' / 'it'.",
        {},
        async () => toolGetCurrentSelection(serverUrl),
      ),
      tool(
        "patch_selected_style",
        "Merge a style delta into the JSX source of every element currently selected. Atomic. Prefer this over Read+Edit for style tweaks on the current selection.",
        { styles: STYLES_SHAPE },
        async (args) =>
          toolPatchSelectedStyle(serverUrl, args as { styles: Record<string, string> }),
      ),
      tool(
        "patch_loc",
        "Merge a style delta into a JSX element identified by an explicit 'loc' (file:line:col) or 'text' hint. Use when you already know the target.",
        {
          board: z.string(),
          loc: z.string().optional(),
          text: z.string().optional(),
          styles: STYLES_SHAPE,
        },
        async (args) =>
          toolPatchLoc(serverUrl, args as {
            board: string;
            loc?: string;
            text?: string;
            styles: Record<string, string>;
          }),
      ),
      tool(
        "align_selection",
        "Align every element in the current selection along one axis. Requires 2+ selected.",
        { mode: z.enum(["left", "center", "right", "top", "middle", "bottom"]) },
        async (args) =>
          toolAlignSelection(serverUrl, args as {
            mode: "left" | "center" | "right" | "top" | "middle" | "bottom";
          }),
      ),
      tool(
        "distribute_selection",
        "Even out spacing between 3+ selected elements along one axis.",
        { axis: z.enum(["horizontal", "vertical"]) },
        async (args) =>
          toolDistributeSelection(serverUrl, args as {
            axis: "horizontal" | "vertical";
          }),
      ),
      tool(
        "set_layer_order",
        "Move a JSX element ('srcLoc') relative to another ('destLoc') via before/after/child-start/child-end.",
        {
          board: z.string(),
          srcLoc: z.string(),
          destLoc: z.string(),
          position: z.enum(["before", "after", "child-start", "child-end"]),
        },
        async (args) =>
          toolSetLayerOrder(serverUrl, args as {
            board?: string;
            srcLoc?: string;
            destLoc?: string;
            position?: "before" | "after" | "child-start" | "child-end";
          }),
      ),
      tool(
        "replace_text",
        "Replace an element's visible text content. Locate via loc or text hint.",
        {
          board: z.string(),
          loc: z.string().optional(),
          text: z.string().optional(),
          newText: z.string(),
        },
        async (args) =>
          toolReplaceText(serverUrl, args as {
            board: string;
            loc?: string;
            text?: string;
            newText: string;
          }),
      ),
      tool(
        "insert_component",
        "Insert a component reference or raw JSX snippet before/after/inside a target element. 'child-start' inserts as the first child of the target, 'child-end' as the last.",
        {
          board: z.string(),
          targetLoc: z.string().optional(),
          targetText: z.string().optional(),
          position: z.enum(["before", "after", "child-start", "child-end"]),
          componentName: z.string().optional(),
          snippet: z.string().optional(),
        },
        async (args) =>
          toolInsertComponent(serverUrl, args as {
            board?: string;
            targetLoc?: string;
            targetText?: string;
            position?: "before" | "after" | "child-start" | "child-end";
            componentName?: string;
            snippet?: string;
          }),
      ),
      tool(
        "generate_image_for_element",
        "Generate an AI image with NVIDIA FLUX.2 [klein] 4B and apply it to a target element. Defaults to { target: {kind:'selection'}, placement:'background' }. Prefer this over manual image generation when the user asks to create or swap a visual.",
        {
          prompt: z.string(),
          placement: z.enum(["background", "content"]).optional(),
          target: z
            .object({
              kind: z.enum(["selection", "loc", "text"]),
              board: z.string().optional(),
              loc: z.string().optional(),
              text: z.string().optional(),
            })
            .optional(),
          width: z.number().optional(),
          height: z.number().optional(),
          seed: z.number().optional(),
          steps: z.number().optional(),
          assetName: z.string().optional(),
        },
        async (args) =>
          toolGenerateImageForElement(
            serverUrl,
            args as Parameters<typeof toolGenerateImageForElement>[1],
          ),
      ),
    ];
  // IMPORTANT: server name differs from the stdio MCP server's name
  // ("boardwright", registered via the canvas's `.mcp.json`). If both used
  // the same name the project-level .mcp.json wins and our tools that are
  // UNIQUE to the drawer (pick_option, patch_selected_style, etc.) become
  // invisible to the model. Renaming scopes us into our own namespace and
  // keeps both servers' tool catalogs intact.
  return createSdkMcpServer({
    name: "bwc",
    version: "0.2.0",
    tools: toolDefs,
  });
}

// Cached per-job MCP server. Keyed by askUser because each job creates its
// own askUser closure in job-runner.ts, and all 1-3 turns within a job
// (main/review/fix) share it. Building once per job instead of per-turn
// avoids rebuilding all Zod schemas and the 12-tool array each time.
type BoardwrightMcpServer = ReturnType<typeof makeBoardwrightMcpServer>;
const mcpServerByAskUser = new WeakMap<AskUserFn, BoardwrightMcpServer>();

function getBoardwrightMcpServer(
  serverUrl: string,
  askUser?: AskUserFn,
  askUserBatch?: AskUserBatchFn,
): BoardwrightMcpServer {
  if (!askUser) {
    return makeBoardwrightMcpServer(serverUrl, askUser, askUserBatch);
  }
  const cached = mcpServerByAskUser.get(askUser);
  if (cached) return cached;
  const fresh = makeBoardwrightMcpServer(serverUrl, askUser, askUserBatch);
  mcpServerByAskUser.set(askUser, fresh);
  return fresh;
}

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

// The Claude Agent SDK emits this inside a result message's `errors[]` when
// the CLI cannot find the requested session on disk (TTL expired, wiped, or
// the session id came from a different provider and was never a Claude
// session in the first place). Falling back to a fresh session is strictly
// better than failing the turn — we just lose prior conversation context,
// which the model would have had to re-summarize anyway.
const RESUME_FAIL_RE = /No conversation found with session ID/i;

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

// Stop-hook that keeps the brainstorm/clarification flow going.
//
// Why: when the model fires `mcp__bwc__ask_questions` or `mcp__bwc__pick_option`
// and receives the user's answer, Sonnet sometimes treats the tool result as a
// turn boundary and stops — leaving the brainstorm recap + `boardwright add`
// unwritten. The SKILL.md tells the model "tool results are NOT turn
// boundaries," but a wording rule in prose is fragile. This hook enforces it at
// the transport layer: on Stop, we inspect the transcript tail, and if the most
// recent tool_use was one of the drawer askers, we return `decision: "block"`
// with a reason that pushes the model to continue.
//
// Guards: `stop_hook_active` prevents a loop if the hook fires a second time
// in the same turn (model is ignoring the nudge — let it stop). Transcript
// read is best-effort; any IO error falls through to a no-op.
const BRAINSTORM_ASK_TOOLS = new Set([
  "mcp__bwc__ask_questions",
  "mcp__bwc__pick_option",
]);

const CONTINUE_NUDGE =
  "You just received the user's answer from a bwc ask tool. This is NOT a turn boundary. Continue the opendesignr-brainstorm flow NOW: if more clarifying questions remain, ask the next one; if the brief is complete, write the short recap, get explicit approval, then run `opendesignr add` and start editing. Do not end the turn here.";

function makeHistorySnapshotHook(history: HistoryStore, cwd: string): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    const name = input.tool_name;
    if (name !== "Write" && name !== "Edit" && name !== "MultiEdit") return {};
    const fp = (input.tool_input as { file_path?: unknown } | undefined)?.file_path;
    if (typeof fp !== "string" || !fp) return {};
    const abs = isAbsolute(fp) ? fp : resolvePath(cwd, fp);
    try {
      await history.snapshotBeforeWrite({
        abs,
        source: name === "Write" ? "agent-write" : "agent-edit",
      });
    } catch (err) {
      console.warn(
        "[providers/claude] history snapshot hook failed:",
        err instanceof Error ? err.message : err,
      );
    }
    return {};
  };
}

const brainstormContinueHook: HookCallback = async (input) => {
  if (input.hook_event_name !== "Stop") return {};
  if (input.stop_hook_active) return {}; // already nudged this turn

  try {
    const raw = await readFile(input.transcript_path, "utf-8");
    const lines = raw.trimEnd().split("\n");
    // Walk backward through the last ~40 lines looking for the most recent
    // assistant tool_use block. JSONL entries vary (thinking, text, tool_use,
    // tool_result on user turns); we want the latest `tool_use`.
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 40); i--) {
      const line = lines[i];
      if (!line) continue;
      let entry: unknown;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const content = (entry as { message?: { content?: unknown } })?.message
        ?.content;
      if (!Array.isArray(content)) continue;
      for (let j = content.length - 1; j >= 0; j--) {
        const block = content[j] as { type?: string; name?: string };
        if (block?.type !== "tool_use") continue;
        if (typeof block.name === "string" && BRAINSTORM_ASK_TOOLS.has(block.name)) {
          return { decision: "block", reason: CONTINUE_NUDGE };
        }
        // Most recent tool_use wasn't a bwc asker — don't interfere.
        return {};
      }
    }
  } catch {
    /* transcript unreadable; let the stop proceed */
  }
  return {};
};

function makeRun(input: ProviderTurnInput): ProviderRun {
  const startedAt = Date.now();
  const providerConfig = resolveClaudeProviderConfig();
  let aborted = false;
  let interruptHandle: { interrupt: () => Promise<void> | void } | null = null;

  async function* iterate(): AsyncGenerator<NormalizedEvent> {
    const pendingTools = new Map<string, string>();
    let currentResumeId: string | undefined = input.resumeId;
    let resultEmitted = false;
    let retryWithoutResume = false;
    const usageTotals = {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheCreate: 0,
      peakContext: 0,
    };

    const bwcServer = getBoardwrightMcpServer(
      input.serverUrl,
      input.askUser,
      input.askUserBatch,
    );

    // At most two attempts: original (maybe with resume), then fresh if the
    // resume id turned out to be stale. The inner loop re-enters on retry.
    retryLoop: for (let attempt = 0; attempt < 2; attempt++) {
      if (aborted) break;
      retryWithoutResume = false;

      const q = query({
        prompt: input.prompt,
        options: {
          cwd: input.cwd,
          tools: { type: "preset", preset: "claude_code" },
          // Two bans:
          //   • `AskUserQuestion` — claude_code built-in, not wired to our
          //     drawer UI; if the model calls it, it errors out and then the
          //     model falls back to prose instead of our `pick_option`.
          //   • `ToolSearch` — lets the model rummage the deferred-tool index
          //     looking for multiple-choice pickers. Our MCP tools are NOT in
          //     that index (it covers only claude_code built-ins), so every
          //     search for `pick_option` returns "not found" and the model
          //     bails. Disabling ToolSearch forces the model to use the
          //     eagerly-loaded tool list — which is where our MCP tools live.
          disallowedTools: ["AskUserQuestion", "ToolSearch"],
          systemPrompt: {
            type: "preset",
            preset: "claude_code",
            append: input.systemAppend,
          },
          settingSources: ["project"],
          permissionMode: "bypassPermissions",
          model: providerConfig.model,
          maxTurns: 80,
          resume: currentResumeId,
          mcpServers: {
            // key must match the server name used in createSdkMcpServer —
            // tools surface to the model as `mcp__<key>__<tool>`.
            bwc: bwcServer,
          },
          hooks: input.history
            ? {
                Stop: [{ hooks: [brainstormContinueHook] }],
                PreToolUse: [
                  {
                    matcher: "Write|Edit|MultiEdit",
                    hooks: [makeHistorySnapshotHook(input.history, input.cwd)],
                  },
                ],
              }
            : {
                Stop: [{ hooks: [brainstormContinueHook] }],
              },
        },
      });
      interruptHandle = q;

      let firstEventAt: number | null = null;
      try {
      for await (const msg of q) {
        if (firstEventAt === null) {
          firstEventAt = Date.now();
          const sub =
            msg.type === "result" || msg.type === "system"
              ? ` subtype=${(msg as { subtype?: string }).subtype ?? "?"}`
              : "";
          process.stderr.write(
            `[providers/claude ${input.reqId}] ${input.label} first SDK event after ${firstEventAt - startedAt}ms type=${msg.type}${sub}\n`,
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
          const u = msg.message.usage;
          if (u) {
            const inTok = u.input_tokens ?? 0;
            const outTok = u.output_tokens ?? 0;
            const cr = u.cache_read_input_tokens ?? 0;
            const cc = u.cache_creation_input_tokens ?? 0;
            usageTotals.input += inTok;
            usageTotals.output += outTok;
            usageTotals.cacheRead += cr;
            usageTotals.cacheCreate += cc;
            const ctx = inTok + cr + cc;
            if (ctx > usageTotals.peakContext) usageTotals.peakContext = ctx;
          }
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
          const r = msg as {
            subtype: string;
            result?: string;
            is_error?: boolean;
            errors?: unknown;
            terminal_reason?: unknown;
            api_error_status?: number | null;
          };
          const isSuccess = r.subtype === "success" && !r.is_error;
          const finalText =
            isSuccess && typeof r.result === "string" ? r.result : "";
          let errorMessage: string | undefined;
          const errParts: string[] = [];
          if (!isSuccess) {
            if (Array.isArray(r.errors)) {
              for (const e of r.errors) {
                if (typeof e === "string" && e) errParts.push(e);
              }
            }
            if (typeof r.terminal_reason === "string" && r.terminal_reason) {
              errParts.push(`terminal_reason=${r.terminal_reason}`);
            } else if (
              r.terminal_reason &&
              typeof r.terminal_reason === "object"
            ) {
              try {
                errParts.push(
                  `terminal_reason=${JSON.stringify(r.terminal_reason)}`,
                );
              } catch {
                /* ignore */
              }
            }
            if (typeof r.api_error_status === "number") {
              errParts.push(`api_error_status=${r.api_error_status}`);
            }
            errorMessage = errParts.length
              ? `Claude SDK ${r.subtype}: ${errParts.join("; ")}`
              : `Claude SDK ${r.subtype}`;
            console.warn(
              `[providers/claude ${input.reqId}] ${input.label} result error:`,
              errorMessage,
            );
          }

          // Stale resume id → one-shot retry with a fresh session. Do this
          // BEFORE yielding the error result so the caller sees only the
          // final (successful-or-genuine-failure) outcome.
          if (
            !isSuccess &&
            currentResumeId &&
            attempt === 0 &&
            errParts.some((p) => RESUME_FAIL_RE.test(p))
          ) {
            console.warn(
              `[providers/claude ${input.reqId}] resume failed for session ${currentResumeId} — starting fresh thread.`,
            );
            currentResumeId = undefined;
            retryWithoutResume = true;
            pendingTools.clear();
            break;
          }

          resultEmitted = true;
          const cacheHitPct =
            usageTotals.cacheRead + usageTotals.input > 0
              ? Math.round(
                  (100 * usageTotals.cacheRead) /
                    (usageTotals.cacheRead + usageTotals.input),
                )
              : 0;
          process.stderr.write(
            `[providers/claude ${input.reqId}] ${input.label} usage: ` +
              `in=${usageTotals.input} out=${usageTotals.output} ` +
              `cache_read=${usageTotals.cacheRead} cache_create=${usageTotals.cacheCreate} ` +
              `hit=${cacheHitPct}% turns=${msg.num_turns} cost=$${(msg.total_cost_usd ?? 0).toFixed(4)}\n`,
          );
          yield {
            kind: "result",
            subtype: isSuccess ? "success" : "error",
            turns: msg.num_turns,
            durationMs: msg.duration_ms,
            costUsd: msg.total_cost_usd ?? 0,
            finalText,
            usage: { ...usageTotals },
            ...(errorMessage ? { errorMessage } : {}),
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
          resultEmitted = true;
          yield {
            kind: "result",
            subtype: "error",
            turns: 0,
            durationMs: Date.now() - startedAt,
            costUsd: 0,
            finalText: "",
            errorMessage: message,
          };
          return;
        }
      } finally {
        interruptHandle = null;
      }

      if (retryWithoutResume) continue retryLoop;
      break;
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
