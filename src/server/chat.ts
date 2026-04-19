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

/**
 * Incoming request shape:
 *   { userMessage: string; sessionId?: string }
 *
 * `sessionId` is what the SDK calls `session_id`. When present, we pass it
 * as `resume` so Claude continues the previous conversation. When absent
 * (first user turn), the SDK starts a fresh session and emits the new id
 * in its `system:init` message, which we forward to the browser.
 *
 * Outgoing SSE events:
 *   text         — assistant text chunk
 *   tool_use     — agent is about to run a tool (name + input preview)
 *   tool_result  — tool finished (text + optional image)
 *   session      — one-shot: the current session_id (store and resend)
 *   end          — loop finished; payload has cost/turn count
 *   error        — fatal error
 */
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

  // Prepend attached element context so Claude can find it in the JSX.
  const prompt = attachment
    ? formatAttachedPrompt(userMessage, attachment)
    : userMessage;

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  // Emit an immediate "connected" frame so the browser's fetch reader sees
  // headers + first chunk right away, and we can tell in logs that the
  // request reached us. If this never prints in the server stdout, the
  // request is stuck before the handler (middleware / body parse).
  res.write(": connected\n\n");
  const reqId = Math.random().toString(36).slice(2, 8);
  console.log(
    `[chat ${reqId}] POST /api/chat user=${JSON.stringify(userMessage).slice(0, 80)} resume=${resumeId ?? "-"} attach=${attachment ? attachment.tag : "-"}`,
  );

  const send = (event: string, data: unknown): void => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  // Track pending tool_use blocks by id so we can correlate tool_result blocks.
  const pendingTools = new Map<string, string>(); // id → tool name

  let clientAborted = false;
  req.on("close", () => {
    clientAborted = true;
  });

  const startedAt = Date.now();
  try {
    const q = query({
      prompt,
      options: {
        cwd: ctx.cwd,
        // Built-in Claude Code tools: Read, Edit, Write, Bash, Glob, Grep.
        // Give Claude the full design-loop toolset.
        tools: { type: "preset", preset: "claude_code" },
        systemPrompt: {
          type: "preset",
          preset: "claude_code",
          append:
            "You are embedded in a Boardwright canvas — a zero-build React/JSX design tool. " +
            "Boards live under boards/, tokens under tokens/tokens.json, and the dev server is " +
            "already running. Typical loop: Read the relevant JSX → Edit it → run " +
            "`boardwright render --board <name>` to produce a PNG under out/ → Read the PNG " +
            "to see the pixels → iterate. Be terse. Lead with the change, not the explanation.",
        },
        // Local dev tool, trusted environment — no interactive approval UI.
        // bypassPermissions lets the agent run Bash, Edit, Write, etc. without
        // blocking on headless approval prompts.
        permissionMode: "bypassPermissions",
        maxTurns: 30,
        resume: resumeId,
      },
    });

    let firstEventAt: number | null = null;
    for await (const msg of q) {
      if (firstEventAt === null) {
        firstEventAt = Date.now();
        console.log(
          `[chat ${reqId}] first SDK event after ${firstEventAt - startedAt}ms type=${msg.type}`,
        );
      }
      if (clientAborted) {
        console.log(`[chat ${reqId}] client aborted, bailing`);
        try {
          q.interrupt();
        } catch {
          /* ignore */
        }
        return;
      }

      if (msg.type === "system" && msg.subtype === "init") {
        send("session", { sessionId: msg.session_id });
        continue;
      }

      if (msg.type === "assistant") {
        const content = msg.message.content;
        for (const block of content) {
          if (block.type === "text" && block.text) {
            send("text", { text: block.text });
          } else if (block.type === "tool_use") {
            pendingTools.set(block.id, block.name);
            send("tool_use", {
              id: block.id,
              name: block.name,
              input: block.input,
            });
          }
        }
        continue;
      }

      if (msg.type === "user") {
        // user messages include tool_result blocks emitted by Claude Code itself
        const content = msg.message.content;
        if (Array.isArray(content)) {
          for (const block of content) {
            if (
              block &&
              typeof block === "object" &&
              "type" in block &&
              block.type === "tool_result"
            ) {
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
              // content may be a string, or an array of content blocks (text/image)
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
              send("tool_result", payload);
            }
          }
        }
        continue;
      }

      if (msg.type === "result") {
        const finalText =
          msg.subtype === "success" && "result" in msg
            ? (msg as { result?: string }).result
            : undefined;
        send("end", {
          subtype: msg.subtype,
          turns: msg.num_turns,
          cost_usd: msg.total_cost_usd,
          duration_ms: msg.duration_ms,
          result: finalText,
        });
        return;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[chat ${reqId}] error:`, message);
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
