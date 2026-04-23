import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { resolveApiKey } from "../../auth/credentials.js";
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
  type NormalizedEvent,
  type PreflightResult,
  type Provider,
  type ProviderRun,
  type ProviderTurnInput,
} from "./types.js";

// In-process MCP server exposing the boardwright selection-aware tools
// directly to the Claude agent. No subprocess, no stdio, no ensureDevServer
// round-trip — we ARE the dev-server, so the tools forward straight to the
// HTTP endpoints in this same process. That also means selection state (the
// user's current pick in the overview) is always coherent with what the
// agent sees.
function makeBoardwrightMcpServer(serverUrl: string) {
  const stylesShape = z.record(z.string(), z.string());
  return createSdkMcpServer({
    name: "boardwright",
    version: "0.2.0",
    tools: [
      tool(
        "get_current_selection",
        "Return whatever element(s) the user currently has selected in the Boardwright overview. Use this FIRST when the user says 'this' / 'the selected thing' / 'it'.",
        {},
        async () => toolGetCurrentSelection(serverUrl),
      ),
      tool(
        "patch_selected_style",
        "Merge a style delta into the JSX source of every element currently selected. Atomic. Prefer this over Read+Edit for style tweaks on the current selection.",
        { styles: stylesShape },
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
          styles: stylesShape,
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
    ],
  });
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

function makeRun(input: ProviderTurnInput): ProviderRun {
  const startedAt = Date.now();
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
          systemPrompt: {
            type: "preset",
            preset: "claude_code",
            append: input.systemAppend,
          },
          settingSources: ["project"],
          permissionMode: "bypassPermissions",
          model: "claude-sonnet-4-6",
          maxTurns: 80,
          resume: currentResumeId,
          mcpServers: {
            boardwright: makeBoardwrightMcpServer(input.serverUrl),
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
          console.log(
            `[providers/claude ${input.reqId}] ${input.label} first SDK event after ${firstEventAt - startedAt}ms type=${msg.type}${sub}`,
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
          console.log(
            `[providers/claude ${input.reqId}] ${input.label} usage: ` +
              `in=${usageTotals.input} out=${usageTotals.output} ` +
              `cache_read=${usageTotals.cacheRead} cache_create=${usageTotals.cacheCreate} ` +
              `hit=${cacheHitPct}% turns=${msg.num_turns} cost=$${(msg.total_cost_usd ?? 0).toFixed(4)}`,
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
