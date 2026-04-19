import type { IncomingMessage, ServerResponse } from "node:http";
import { query } from "@anthropic-ai/claude-agent-sdk";

export interface ChatContext {
  cwd: string;
}

interface SelectedElement {
  board?: string;
  boardSize?: { w: number; h: number };
  tag?: string;
  id?: string | null;
  classes?: string[];
  text?: string;
  rect?: { x: number; y: number; w: number; h: number };
  styles?: Record<string, string>;
  html?: string;
}

function formatAttachedPrompt(userMessage: string, a: SelectedElement): string {
  const lines: string[] = [];
  lines.push("[The user attached a specific element from the canvas]");
  if (a.board) lines.push(`Board:    ${a.board}` + (a.boardSize ? ` (${a.boardSize.w}×${a.boardSize.h})` : ""));
  if (a.tag) {
    const id = a.id ? `#${a.id}` : "";
    const cls = a.classes && a.classes.length ? "." + a.classes.join(".") : "";
    lines.push(`Element:  <${a.tag}${id}${cls}>`);
  }
  if (a.text) lines.push(`Text:     "${a.text}"`);
  if (a.rect)
    lines.push(
      `Rect:     x=${a.rect.x} y=${a.rect.y} w=${a.rect.w} h=${a.rect.h} (board coords)`,
    );
  if (a.styles) {
    const pretty = Object.entries(a.styles)
      .filter(([, v]) => v && v !== "none" && v !== "normal" && v !== "0px")
      .map(([k, v]) => `${k}: ${v}`)
      .join("; ");
    if (pretty) lines.push(`Styles:   ${pretty}`);
  }
  if (a.html) lines.push(`HTML:     ${a.html}`);
  lines.push("");
  lines.push(
    "Use this context to locate the matching JSX in the board's entry file " +
      "(search by text content or structural shape), then apply the change below.",
  );
  lines.push("");
  lines.push("User request:");
  lines.push(userMessage);
  return lines.join("\n");
}

const MAIN_SYSTEM_APPEND =
  "You are embedded in a Boardwright canvas — a zero-build React/JSX design tool. " +
  "Boards live under boards/, tokens under tokens/tokens.json, and the dev server is " +
  "already running. Typical loop: Read the relevant JSX → Edit it → run " +
  "`boardwright render --board <name>` to produce a PNG under out/ → Read the PNG " +
  "to see the pixels → iterate. Be terse. Lead with the change, not the explanation.\n\n" +
  "BOARD OPERATIONS: For creating, copying, removing, renaming, or resizing boards, " +
  "ALWAYS use the Boardwright CLI via Bash — do NOT edit boardwright.config.js or " +
  "write board JSX files manually. These commands are deterministic and cheap (one " +
  "Bash call vs. several Read/Edit):\n" +
  "  boardwright add <name> [--width N] [--height N] [--from <existing>]\n" +
  "  boardwright duplicate <src> <dst>\n" +
  "  boardwright remove <name>\n" +
  "  boardwright rename <old> <new>\n" +
  "  boardwright resize <name> <WxH>\n" +
  "  boardwright handoff <name> [--target <desc>]   # → ./out/handoff/<name>/ (jsx+tokens+png+prompt)\n" +
  "Only hand-edit a board's JSX when restructuring its contents — that is where LLM " +
  "judgment is actually needed.\n\n" +
  "LIVE CONTROLS: A board can expose window.BOARD_CONTROLS = { key: { label, type, ... } } " +
  "and read window.BOARD_PARAMS for current values. Supported types: range, number, color, " +
  "text, boolean, select (with options). When the user asks to 'make this tweakable' or 'add " +
  "a slider for X', add it to the board's BOARD_CONTROLS — do not build a separate tool. The " +
  "overview's side panel renders the controls automatically.";

const REVIEW_SYSTEM_APPEND =
  "You are a READ-ONLY design reviewer embedded in a Boardwright canvas.\n\n" +
  "The main agent has just attempted a user request and edited JSX. Your job is to " +
  "verify the outcome matches the user's intent — nothing more.\n\n" +
  "WORKFLOW:\n" +
  "1. You'll get the user's original request and the list of files the main agent edited.\n" +
  "2. Determine which board(s) those files belong to (look at boardwright.config.js or " +
  "the boards/ directory).\n" +
  "3. Run `boardwright render --board <name>` via Bash for each affected board to produce " +
  "a fresh PNG under out/.\n" +
  "4. Read the PNG(s) to see the actual pixels.\n" +
  "5. Compare against the user's original request.\n\n" +
  "OUTPUT FORMAT (strict):\n" +
  "- If everything matches the request: respond with literally just `LGTM` and nothing else.\n" +
  "- Otherwise: list each concrete issue on its own line, prefixed with `- `. Be specific " +
  "(e.g. `- Headline still says 'Old title' instead of 'New title'`, `- Card is centered " +
  "but request asked for left alignment`). Under 150 words total. Do NOT suggest code — " +
  "just findings.\n\n" +
  "HARD CONSTRAINTS:\n" +
  "- You MUST NOT use Edit, Write, MultiEdit, or any tool that modifies files. Violation " +
  "breaks the pipeline.\n" +
  "- Only use Read, Bash (for `boardwright render` only), Glob, Grep.\n" +
  "- Do not start a conversation or ask clarifying questions.";

const FIX_SYSTEM_APPEND = MAIN_SYSTEM_APPEND;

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

interface TurnOutput {
  sessionId: string | null;
  editedFiles: Set<string>;
  finalText: string;
  subtype: string | null;
  turns: number;
  durationMs: number;
  costUsd: number;
  aborted: boolean;
  errored: string | null;
}

interface RunTurnOpts {
  prompt: string;
  resumeId?: string;
  systemAppend: string;
  cwd: string;
  reqId: string;
  label: string;
  events: {
    session?: string;
    text: string;
    toolUse?: string;
    toolResult?: string;
  };
  send: (event: string, data: unknown) => void;
  isAborted: () => boolean;
}

async function runTurn(opts: RunTurnOpts): Promise<TurnOutput> {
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
  };
  const pendingTools = new Map<string, string>();
  const startedAt = Date.now();

  const q = query({
    prompt: opts.prompt,
    options: {
      cwd: opts.cwd,
      tools: { type: "preset", preset: "claude_code" },
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: opts.systemAppend,
      },
      permissionMode: "bypassPermissions",
      maxTurns: 30,
      resume: opts.resumeId,
    },
  });

  let firstEventAt: number | null = null;
  try {
    for await (const msg of q) {
      if (firstEventAt === null) {
        firstEventAt = Date.now();
        console.log(
          `[chat ${opts.reqId}] ${opts.label} first SDK event after ${firstEventAt - startedAt}ms type=${msg.type}`,
        );
      }
      if (opts.isAborted()) {
        out.aborted = true;
        try {
          q.interrupt();
        } catch {
          /* ignore */
        }
        return out;
      }

      if (msg.type === "system" && msg.subtype === "init") {
        out.sessionId = msg.session_id;
        if (opts.events.session) {
          opts.send(opts.events.session, { sessionId: msg.session_id });
        }
        continue;
      }

      if (msg.type === "assistant") {
        for (const block of msg.message.content) {
          if (block.type === "text" && block.text) {
            opts.send(opts.events.text, { text: block.text });
          } else if (block.type === "tool_use") {
            pendingTools.set(block.id, block.name);
            if (
              (block.name === "Edit" ||
                block.name === "Write" ||
                block.name === "MultiEdit") &&
              block.input &&
              typeof (block.input as { file_path?: unknown }).file_path === "string"
            ) {
              const fp = (block.input as { file_path: string }).file_path;
              if (isReviewableEdit(fp)) out.editedFiles.add(fp);
            }
            if (opts.events.toolUse) {
              opts.send(opts.events.toolUse, {
                id: block.id,
                name: block.name,
                input: block.input,
              });
            }
          }
        }
        continue;
      }

      if (msg.type === "user") {
        if (!opts.events.toolResult) continue;
        const content = msg.message.content;
        if (!Array.isArray(content)) continue;
        for (const block of content) {
          if (
            !block ||
            typeof block !== "object" ||
            !("type" in block) ||
            block.type !== "tool_result"
          )
            continue;
          const b = block as {
            tool_use_id: string;
            content?: unknown;
            is_error?: boolean;
          };
          const name = pendingTools.get(b.tool_use_id);
          const payload: Record<string, unknown> = {
            id: b.tool_use_id,
            name,
          };
          if (typeof b.content === "string") {
            payload.text = b.content;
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
                const src = (c as { source?: { data?: string; media_type?: string } })
                  .source;
                if (src?.data) {
                  payload.image = src.data;
                  payload.mime = src.media_type ?? "image/png";
                }
              }
            }
            if (texts.length) payload.text = texts.join("\n");
          }
          if (b.is_error) payload.error = payload.text ?? "tool error";
          opts.send(opts.events.toolResult, payload);
        }
        continue;
      }

      if (msg.type === "result") {
        out.subtype = msg.subtype;
        out.turns = msg.num_turns;
        out.durationMs = msg.duration_ms;
        out.costUsd = msg.total_cost_usd ?? 0;
        if (msg.subtype === "success" && "result" in msg) {
          out.finalText = (msg as { result?: string }).result ?? "";
        }
        return out;
      }
    }
  } catch (err) {
    out.errored = err instanceof Error ? err.message : String(err);
    console.warn(`[chat ${opts.reqId}] ${opts.label} error:`, out.errored);
  }

  return out;
}

export async function handleChatRequest(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: ChatContext,
): Promise<void> {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end("Method Not Allowed");
    return;
  }

  let body = "";
  for await (const chunk of req) {
    body += typeof chunk === "string" ? chunk : chunk.toString();
    if (body.length > 200_000) {
      res.statusCode = 413;
      res.end("payload too large");
      return;
    }
  }

  let parsed: {
    userMessage?: string;
    sessionId?: string;
    attachment?: SelectedElement | null;
  };
  try {
    parsed = JSON.parse(body);
  } catch {
    res.statusCode = 400;
    res.end("Invalid JSON");
    return;
  }

  const userMessage = String(parsed.userMessage ?? "").trim();
  if (!userMessage) {
    res.statusCode = 400;
    res.end("`userMessage` required");
    return;
  }
  const resumeId =
    typeof parsed.sessionId === "string" && parsed.sessionId
      ? parsed.sessionId
      : undefined;
  const attachment =
    parsed.attachment && typeof parsed.attachment === "object"
      ? parsed.attachment
      : null;

  const mainPrompt = attachment
    ? formatAttachedPrompt(userMessage, attachment)
    : userMessage;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write(": connected\n\n");

  const reqId = Math.random().toString(36).slice(2, 8);
  console.log(
    `[chat ${reqId}] POST /api/chat user=${JSON.stringify(userMessage).slice(0, 80)} resume=${resumeId ?? "-"} attach=${attachment ? attachment.tag : "-"}`,
  );

  let clientAborted = false;
  req.on("close", () => {
    clientAborted = true;
  });
  const isAborted = () => clientAborted;

  const send = (event: string, data: unknown): void => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  const startedAt = Date.now();
  try {
    // ---------- MAIN TURN ----------
    const main = await runTurn({
      prompt: mainPrompt,
      resumeId,
      systemAppend: MAIN_SYSTEM_APPEND,
      cwd: ctx.cwd,
      reqId,
      label: "main",
      events: {
        session: "session",
        text: "text",
        toolUse: "tool_use",
        toolResult: "tool_result",
      },
      send,
      isAborted,
    });

    if (main.aborted) return;
    if (main.errored) {
      send("error", { message: main.errored });
      return;
    }

    // Decide whether to review: main must have edited at least one reviewable file.
    const shouldReview = main.editedFiles.size > 0;

    if (!shouldReview) {
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: main.costUsd,
        duration_ms: main.durationMs,
        result: main.finalText,
      });
      return;
    }

    // ---------- REVIEW TURN (read-only) ----------
    const editedList = [...main.editedFiles];
    const reviewPrompt =
      `Review the main agent's work.\n\n` +
      `Original user request:\n"""${userMessage}"""\n\n` +
      `Files the main agent edited:\n${editedList.map((f) => `- ${f}`).join("\n")}\n\n` +
      `Now run the review workflow and output LGTM or issues per the system prompt.`;

    send("review_start", { files: editedList });

    const review = await runTurn({
      prompt: reviewPrompt,
      // No resume — fresh session so review doesn't see main's context verbatim.
      systemAppend: REVIEW_SYSTEM_APPEND,
      cwd: ctx.cwd,
      reqId,
      label: "review",
      events: {
        // No session event — UI keeps the main sessionId.
        text: "review_text",
        toolUse: "review_tool_use",
        // No tool_result — keep the review bubble terse; internal reads stay server-side.
      },
      send,
      isAborted,
    });

    if (review.aborted) return;
    if (review.errored) {
      send("review_end", { lgtm: true, summary: "(review errored, skipping fix)" });
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: main.costUsd,
        duration_ms: main.durationMs,
        result: main.finalText,
      });
      return;
    }

    const verdict = (review.finalText ?? "").trim();
    const lgtm = /^\s*LGTM\s*\.?\s*$/i.test(verdict);
    send("review_end", {
      lgtm,
      summary: verdict,
      turns: review.turns,
      duration_ms: review.durationMs,
      cost_usd: review.costUsd,
    });

    if (lgtm) {
      send("end", {
        subtype: main.subtype,
        turns: main.turns,
        cost_usd: main.costUsd + review.costUsd,
        duration_ms: Date.now() - startedAt,
        result: main.finalText,
      });
      return;
    }

    // ---------- FIX TURN (capped at 1 iteration) ----------
    // Resume the main session so the fix turn has full context of what was
    // attempted and can reference previous Reads / diffs.
    const fixPrompt =
      `An independent reviewer inspected your last changes and flagged these issues:\n\n` +
      `${verdict}\n\n` +
      `Fix each one now. Re-render the affected board after editing so the pixels reflect the fix. Be terse.`;

    send("fix_start", {});

    const fix = await runTurn({
      prompt: fixPrompt,
      resumeId: main.sessionId ?? resumeId,
      systemAppend: FIX_SYSTEM_APPEND,
      cwd: ctx.cwd,
      reqId,
      label: "fix",
      events: {
        // session event intentionally omitted — UI keeps main's sessionId
        // (resumed session keeps same id anyway).
        text: "text",
        toolUse: "tool_use",
        toolResult: "tool_result",
      },
      send,
      isAborted,
    });

    if (fix.aborted) return;
    if (fix.errored) {
      send("error", { message: fix.errored });
      return;
    }

    send("end", {
      subtype: fix.subtype ?? main.subtype,
      turns: main.turns + review.turns + fix.turns,
      cost_usd: main.costUsd + review.costUsd + fix.costUsd,
      duration_ms: Date.now() - startedAt,
      result: fix.finalText || main.finalText,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[chat ${reqId}] fatal:`, message);
    try {
      send("error", { message });
    } catch {
      /* ignore */
    }
  } finally {
    console.log(`[chat ${reqId}] done after ${Date.now() - startedAt}ms`);
    res.end();
  }
}
