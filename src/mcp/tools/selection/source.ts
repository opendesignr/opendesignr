import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

interface SetLayerOrderArgs {
  board?: string;
  srcLoc?: string;
  destLoc?: string;
  position?: "before" | "after" | "child-start" | "child-end";
}

export async function toolSetLayerOrder(
  serverUrl: string,
  args: SetLayerOrderArgs,
): Promise<CallToolResult> {
  if (!args.board) throw new Error("`board` is required");
  if (!args.srcLoc) throw new Error("`srcLoc` is required");
  if (!args.destLoc) throw new Error("`destLoc` is required");
  if (!args.position) throw new Error("`position` is required (before|after|child-start|child-end)");
  const res = await fetch(`${serverUrl}/__boardwright/source-op`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      board: args.board,
      op: "move",
      hint: { loc: args.srcLoc },
      destHint: { loc: args.destLoc },
      position: args.position,
    }),
  });
  const body = (await res.json()) as { ok?: boolean; reason?: string; file?: string };
  if (body.ok) return { content: [{ type: "text", text: `Moved ${args.srcLoc} → ${args.position} ${args.destLoc} in ${body.file}.` }] };
  return { content: [{ type: "text", text: `Move failed: ${body.reason ?? "unknown"}` }], isError: true };
}

interface InsertComponentArgs {
  board?: string;
  targetLoc?: string;
  targetText?: string;
  position?: "before" | "after" | "child-start" | "child-end";
  snippet?: string;
  componentName?: string;
}

// Splice JSX next to a target element. Either `componentName` (emits `<Name />`)
// or `snippet` (raw JSX) — agent picks whichever fits. `targetLoc` beats
// `targetText`; the target is required because inserting "somewhere in the
// file" was always a guess, so we force the agent to pick a neighbor.
export async function toolInsertComponent(
  serverUrl: string,
  args: InsertComponentArgs,
): Promise<CallToolResult> {
  if (!args.board) throw new Error("`board` is required");
  if (!args.targetLoc && !args.targetText) throw new Error("one of `targetLoc` or `targetText` is required");
  if (!args.position) throw new Error("`position` is required (before|after|child-start|child-end)");
  let snippet = args.snippet;
  if (!snippet) {
    if (!args.componentName) throw new Error("either `componentName` or `snippet` is required");
    if (!/^[A-Z][A-Za-z0-9_]*$/.test(args.componentName)) {
      throw new Error("`componentName` must be a PascalCase JSX identifier");
    }
    snippet = `<${args.componentName} />`;
  }
  const res = await fetch(`${serverUrl}/__boardwright/source-op`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      board: args.board,
      op: "insert",
      destHint: { loc: args.targetLoc, text: args.targetText },
      position: args.position,
      snippet,
    }),
  });
  const body = (await res.json()) as { ok?: boolean; reason?: string; file?: string };
  if (body.ok) {
    return {
      content: [
        { type: "text", text: `Inserted ${snippet} ${args.position} target in ${body.file}.` },
      ],
    };
  }
  return { content: [{ type: "text", text: `Insert failed: ${body.reason ?? "unknown"}` }], isError: true };
}

interface ReplaceTextArgs {
  board?: string;
  loc?: string;
  text?: string;
  newText?: string;
}

export async function toolReplaceText(
  serverUrl: string,
  args: ReplaceTextArgs,
): Promise<CallToolResult> {
  if (!args.board) throw new Error("`board` is required");
  if (!args.loc && !args.text) throw new Error("one of `loc` or `text` is required to locate the element");
  if (typeof args.newText !== "string") throw new Error("`newText` is required");
  const res = await fetch(`${serverUrl}/__boardwright/source-op`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      board: args.board,
      op: "replace-text",
      hint: { loc: args.loc, text: args.text },
      text: args.newText,
    }),
  });
  const body = (await res.json()) as { ok?: boolean; reason?: string; file?: string };
  if (body.ok) return { content: [{ type: "text", text: `Replaced text in ${body.file}.` }] };
  return { content: [{ type: "text", text: `Replace failed: ${body.reason ?? "unknown"}` }], isError: true };
}
