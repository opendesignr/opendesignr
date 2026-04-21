// Selection-aware MCP tools. These let the chat agent act on whatever
// the user is currently looking at (the overview's selection) without
// round-tripping every time through "read the file, search for the
// element, Edit the match". They hit the dev-server's HTTP API directly.
//
// The dev-server is persistent per MCP session (see ensureDevServer in
// ../server.ts). Each tool gets its URL and forwards JSON.

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

interface SelectionItem {
  loc?: string | null;
  text?: string | null;
  tag?: string | null;
  rect?: { x: number; y: number; w: number; h: number } | null;
  styles?: Record<string, string> | null;
}

interface SelectionCache {
  ts: number;
  board: string | null;
  items: SelectionItem[];
}

async function fetchSelection(serverUrl: string): Promise<SelectionCache> {
  const res = await fetch(`${serverUrl}/__boardwright/selection`);
  if (!res.ok) throw new Error(`selection fetch failed: ${res.status}`);
  return (await res.json()) as SelectionCache;
}

export async function toolGetCurrentSelection(
  serverUrl: string,
): Promise<CallToolResult> {
  const sel = await fetchSelection(serverUrl);
  if (!sel || !sel.items || sel.items.length === 0) {
    return {
      content: [
        {
          type: "text",
          text:
            "No element is currently selected in the overview. Ask the user to pick an element, or use patch_loc with an explicit source location.",
        },
      ],
    };
  }
  const staleMs = Date.now() - sel.ts;
  const staleNote =
    staleMs > 60_000
      ? `\n\nNote: selection was last updated ${Math.round(
          staleMs / 1000,
        )}s ago — the user may have moved on.`
      : "";
  return {
    content: [
      {
        type: "text",
        text:
          JSON.stringify(
            { board: sel.board, items: sel.items, count: sel.items.length },
            null,
            2,
          ) + staleNote,
      },
    ],
  };
}

interface PatchSelectedStyleArgs {
  styles?: Record<string, string>;
}

export async function toolPatchSelectedStyle(
  serverUrl: string,
  args: PatchSelectedStyleArgs,
): Promise<CallToolResult> {
  if (!args.styles || typeof args.styles !== "object") {
    throw new Error("`styles` object is required (e.g. { backgroundColor: '#fafafa' })");
  }
  const sel = await fetchSelection(serverUrl);
  if (!sel || !sel.items || sel.items.length === 0 || !sel.board) {
    return {
      content: [
        { type: "text", text: "No current selection. Cannot patch." },
      ],
      isError: true,
    };
  }
  const patches = sel.items
    .map((it) => ({
      hint: {
        text: it.text ?? undefined,
        loc: it.loc ?? undefined,
      },
      styles: args.styles,
    }))
    // Drop items with neither hint — can't be located in source.
    .filter((p) => p.hint.loc || p.hint.text);
  if (patches.length === 0) {
    return {
      content: [
        {
          type: "text",
          text:
            "Current selection carries no loc/text — cannot map back to source. Ask the user to re-pick.",
        },
      ],
      isError: true,
    };
  }
  const res = await fetch(`${serverUrl}/__boardwright/patch-style`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ board: sel.board, patches }),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    reason?: string;
    file?: string;
    count?: number;
  };
  if (body.ok) {
    return {
      content: [
        {
          type: "text",
          text: `Patched ${body.count ?? patches.length} element(s) in ${body.file}. The canvas will soft-reload.`,
        },
      ],
    };
  }
  return {
    content: [
      {
        type: "text",
        text: `Patch failed: ${body.reason ?? "unknown"}`,
      },
    ],
    isError: true,
  };
}

interface PatchLocArgs {
  board?: string;
  loc?: string;
  text?: string;
  styles?: Record<string, string>;
}

export async function toolPatchLoc(
  serverUrl: string,
  args: PatchLocArgs,
): Promise<CallToolResult> {
  if (!args.board) throw new Error("`board` is required");
  if (!args.styles || typeof args.styles !== "object") {
    throw new Error("`styles` object is required");
  }
  if (!args.loc && !args.text) {
    throw new Error("one of `loc` or `text` is required");
  }
  const res = await fetch(`${serverUrl}/__boardwright/patch-style`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      board: args.board,
      hint: { loc: args.loc, text: args.text },
      styles: args.styles,
    }),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    reason?: string;
    file?: string;
  };
  if (body.ok) {
    return {
      content: [
        { type: "text", text: `Patched ${body.file}.` },
      ],
    };
  }
  return {
    content: [
      {
        type: "text",
        text: `Patch failed: ${body.reason ?? "unknown"}`,
      },
    ],
    isError: true,
  };
}

// Align / distribute tools compute their deltas server-side using the cached
// selection's board-space rects, then push a batch of transform-translate
// style patches to /__boardwright/patch-style — same atomic endpoint the
// overview's UI toolbar uses.

interface AlignArgs {
  mode?: "left" | "center" | "right" | "top" | "middle" | "bottom";
}

async function fetchRects(serverUrl: string): Promise<{
  board: string | null;
  entries: Array<{
    loc?: string | null;
    text?: string | null;
    rect: { x: number; y: number; w: number; h: number };
    styles: Record<string, string>;
  }>;
}> {
  const sel = await fetchSelection(serverUrl);
  const entries = (sel.items || [])
    .filter((it) => it.rect && (it.loc || it.text))
    .map((it) => ({
      loc: it.loc ?? null,
      text: it.text ?? null,
      rect: it.rect!,
      styles: it.styles || {},
    }));
  return { board: sel.board, entries };
}

function parseTransformTranslate(transform: string | undefined): { tx: number; ty: number; rest: string } {
  if (!transform || transform === "none") return { tx: 0, ty: 0, rest: "" };
  const re = /([a-zA-Z][a-zA-Z0-9]*)\(([^)]*)\)/g;
  let tx = 0, ty = 0;
  const rest: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(transform)) !== null) {
    const fn = m[1]!.toLowerCase();
    const args = m[2]!.split(",").map((s) => s.trim());
    if (fn === "translate") {
      tx = parseFloat(args[0] || "0") || 0;
      ty = parseFloat(args[1] || "0") || 0;
    } else if (fn === "translatex") {
      tx = parseFloat(args[0] || "0") || 0;
    } else if (fn === "translatey") {
      ty = parseFloat(args[0] || "0") || 0;
    } else {
      rest.push(m[0]);
    }
  }
  return { tx, ty, rest: rest.join(" ") };
}

function composeTranslate(tx: number, ty: number, rest: string): string {
  const parts: string[] = [];
  if (tx !== 0 || ty !== 0) parts.push(`translate(${tx}px, ${ty}px)`);
  if (rest) parts.push(rest);
  return parts.join(" ") || "none";
}

export async function toolAlignSelection(
  serverUrl: string,
  args: AlignArgs,
): Promise<CallToolResult> {
  const mode = args.mode;
  if (!mode) throw new Error("`mode` is required (left|center|right|top|middle|bottom)");
  const { board, entries } = await fetchRects(serverUrl);
  if (!board) return { content: [{ type: "text", text: "No current selection." }], isError: true };
  if (entries.length < 2) {
    return {
      content: [{ type: "text", text: "Align needs at least 2 elements — shift-click more in the canvas first." }],
      isError: true,
    };
  }
  const rects = entries.map((e) => e.rect);
  const minX = Math.min(...rects.map((r) => r.x));
  const maxX = Math.max(...rects.map((r) => r.x + r.w));
  const minY = Math.min(...rects.map((r) => r.y));
  const maxY = Math.max(...rects.map((r) => r.y + r.h));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const patches = entries.map((e) => {
    const r = e.rect;
    const erX = r.x + r.w / 2;
    const erY = r.y + r.h / 2;
    let dx = 0, dy = 0;
    if (mode === "left")   dx = minX - r.x;
    else if (mode === "right")  dx = maxX - (r.x + r.w);
    else if (mode === "center") dx = cx - erX;
    else if (mode === "top")    dy = minY - r.y;
    else if (mode === "bottom") dy = maxY - (r.y + r.h);
    else if (mode === "middle") dy = cy - erY;
    const t = parseTransformTranslate(e.styles.transform);
    return {
      hint: { loc: e.loc ?? undefined, text: e.text ?? undefined },
      styles: { transform: composeTranslate(t.tx + dx, t.ty + dy, t.rest) },
    };
  });

  const res = await fetch(`${serverUrl}/__boardwright/patch-style`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ board, patches }),
  });
  const body = (await res.json()) as { ok?: boolean; reason?: string; file?: string; count?: number };
  if (body.ok) {
    return { content: [{ type: "text", text: `Aligned ${body.count ?? patches.length} element(s) (${mode}) in ${body.file}.` }] };
  }
  return { content: [{ type: "text", text: `Align failed: ${body.reason ?? "unknown"}` }], isError: true };
}

interface DistributeArgs {
  axis?: "horizontal" | "vertical";
}

export async function toolDistributeSelection(
  serverUrl: string,
  args: DistributeArgs,
): Promise<CallToolResult> {
  const axis = args.axis;
  if (!axis) throw new Error("`axis` is required (horizontal|vertical)");
  const { board, entries } = await fetchRects(serverUrl);
  if (!board) return { content: [{ type: "text", text: "No current selection." }], isError: true };
  if (entries.length < 3) {
    return {
      content: [{ type: "text", text: "Distribute needs at least 3 elements." }],
      isError: true,
    };
  }
  const mainKey = axis === "horizontal" ? "x" : "y";
  const sizeKey = axis === "horizontal" ? "w" : "h";
  const sorted = [...entries].sort((a, b) => a.rect[mainKey] - b.rect[mainKey]);
  const first = sorted[0]!.rect[mainKey];
  const last = sorted[sorted.length - 1]!.rect[mainKey] + sorted[sorted.length - 1]!.rect[sizeKey];
  const span = last - first;
  const widthSum = sorted.reduce((s, e) => s + e.rect[sizeKey], 0);
  const gap = (span - widthSum) / (sorted.length - 1);
  let cursor = first;
  const deltas = new Map<typeof entries[number], number>();
  for (const e of sorted) {
    const target = cursor;
    deltas.set(e, target - e.rect[mainKey]);
    cursor += e.rect[sizeKey] + gap;
  }
  const patches = entries.map((e) => {
    const d = deltas.get(e) ?? 0;
    const dx = axis === "horizontal" ? d : 0;
    const dy = axis === "horizontal" ? 0 : d;
    const t = parseTransformTranslate(e.styles.transform);
    return {
      hint: { loc: e.loc ?? undefined, text: e.text ?? undefined },
      styles: { transform: composeTranslate(t.tx + dx, t.ty + dy, t.rest) },
    };
  });
  const res = await fetch(`${serverUrl}/__boardwright/patch-style`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ board, patches }),
  });
  const body = (await res.json()) as { ok?: boolean; reason?: string; file?: string; count?: number };
  if (body.ok) {
    return { content: [{ type: "text", text: `Distributed ${body.count ?? patches.length} element(s) (${axis}) in ${body.file}.` }] };
  }
  return { content: [{ type: "text", text: `Distribute failed: ${body.reason ?? "unknown"}` }], isError: true };
}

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

export interface SelectByDescArgs {
  board?: string;
  description?: string;
  limit?: number;
}

interface CatalogEntryDto {
  loc: string | null;
  tag: string;
  text: string;
  role: string | null;
  rect: { x: number; y: number; w: number; h: number };
  styles: {
    color: string;
    backgroundColor: string;
    fontSize: string;
    fontWeight: string;
  };
}

function scoreCandidate(entry: CatalogEntryDto, words: string[]): number {
  const text = entry.text.toLowerCase();
  const tag = entry.tag.toLowerCase();
  const role = (entry.role || "").toLowerCase();
  const bg = (entry.styles.backgroundColor || "").toLowerCase();
  let score = 0;
  for (const w of words) {
    if (!w) continue;
    if (text.includes(w)) score += 8;
    if (tag === w) score += 4;
    if (role === w) score += 3;
    // Simple color keyword matches.
    if (w === "red" && /rgb\((2[0-9]{2}|1[8-9][0-9]),\s*\d+,\s*\d+\)/.test(bg)) score += 2;
    if (w === "blue" && /rgb\(\d+,\s*\d+,\s*(2[0-9]{2}|1[8-9][0-9])\)/.test(bg)) score += 2;
    if (w === "green" && /rgb\(\d+,\s*(2[0-9]{2}|1[8-9][0-9]),\s*\d+\)/.test(bg)) score += 2;
    if (w === "button" && (tag === "button" || role === "button")) score += 4;
    if (w === "heading" && /^h[1-6]$/.test(tag)) score += 4;
    if (w === "link" && (tag === "a" || role === "link")) score += 3;
    if (w === "image" && tag === "img") score += 3;
    // Position/size hints.
    if (w === "large" && entry.rect.w * entry.rect.h > 120_000) score += 1;
    if (w === "small" && entry.rect.w * entry.rect.h < 10_000) score += 1;
  }
  // Prefer elements with a loc — without one, we can't do a follow-up patch.
  if (entry.loc) score += 1;
  return score;
}

export async function toolSelectByDescription(
  args: SelectByDescArgs,
  getCatalog: (board: string) => Promise<CatalogEntryDto[]>,
): Promise<CallToolResult> {
  if (!args.board) throw new Error("`board` is required");
  if (!args.description || typeof args.description !== "string") {
    throw new Error("`description` is required");
  }
  const limit = Math.max(1, Math.min(20, args.limit ?? 5));
  const entries = await getCatalog(args.board);
  const words = args.description
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  const ranked = entries
    .map((e) => ({ entry: e, score: scoreCandidate(e, words) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  if (ranked.length === 0) {
    return {
      content: [
        {
          type: "text",
          text:
            "No candidates matched the description. The board has " +
            String(entries.length) +
            " visible elements. Try a more specific phrase or call get_current_selection after the user picks manually.",
        },
      ],
    };
  }

  const top = ranked[0];
  const runaway = ranked.length === 1 || top.score >= ranked[1].score * 1.8;
  const body = {
    best: runaway ? top.entry : null,
    candidates: ranked.map((r) => ({
      loc: r.entry.loc,
      tag: r.entry.tag,
      text: r.entry.text,
      role: r.entry.role,
      rect: r.entry.rect,
      score: r.score,
    })),
    totalCatalog: entries.length,
    words,
  };
  return {
    content: [{ type: "text", text: JSON.stringify(body, null, 2) }],
  };
}

interface ProposeChangeArgs {
  rationale?: string;
  target?: {
    kind?: "selection" | "loc" | "text";
    board?: string;
    loc?: string;
    text?: string;
  };
  change?:
    | { kind: "patch-style"; styles?: Record<string, string> }
    | { kind: "replace-text"; newText?: string }
    | {
        kind: "insert";
        position?: "before" | "after" | "child-start" | "child-end";
        snippet?: string;
        componentName?: string;
      }
    | { kind: "remove" };
}

export async function toolProposeChange(
  serverUrl: string,
  args: ProposeChangeArgs,
): Promise<CallToolResult> {
  if (!args.target || !args.target.kind) {
    throw new Error(
      "`target.kind` is required ('selection' | 'loc' | 'text')",
    );
  }
  if (!args.change || typeof args.change !== "object" || !args.change.kind) {
    throw new Error(
      "`change.kind` is required ('patch-style' | 'replace-text' | 'insert' | 'remove')",
    );
  }
  const t = args.target;
  let target: Record<string, unknown>;
  if (t.kind === "selection") {
    target = { kind: "selection" };
  } else if (t.kind === "loc") {
    if (!t.board) throw new Error("loc target requires `board`");
    if (!t.loc) throw new Error("loc target requires `loc`");
    target = { kind: "loc", board: t.board, loc: t.loc };
  } else if (t.kind === "text") {
    if (!t.board) throw new Error("text target requires `board`");
    if (!t.text) throw new Error("text target requires `text`");
    target = { kind: "text", board: t.board, text: t.text };
  } else {
    throw new Error(`unknown target.kind "${t.kind}"`);
  }

  const c = args.change;
  let change: Record<string, unknown>;
  if (c.kind === "patch-style") {
    if (!c.styles || typeof c.styles !== "object") {
      throw new Error("patch-style change requires `styles`");
    }
    change = { kind: "patch-style", styles: c.styles };
  } else if (c.kind === "replace-text") {
    if (typeof c.newText !== "string") throw new Error("replace-text requires `newText`");
    change = { kind: "replace-text", newText: c.newText };
  } else if (c.kind === "insert") {
    if (!c.position) throw new Error("insert requires `position`");
    let snippet = c.snippet;
    if (!snippet) {
      if (!c.componentName) throw new Error("insert requires `snippet` or `componentName`");
      if (!/^[A-Z][A-Za-z0-9_]*$/.test(c.componentName)) {
        throw new Error(`componentName must be PascalCase (got "${c.componentName}")`);
      }
      snippet = `<${c.componentName} />`;
    }
    change = { kind: "insert", position: c.position, snippet };
  } else if (c.kind === "remove") {
    change = { kind: "remove" };
  } else {
    throw new Error(`unknown change.kind "${(c as { kind: string }).kind}"`);
  }

  const res = await fetch(`${serverUrl}/__boardwright/proposals`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rationale: args.rationale,
      target,
      change,
    }),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    reason?: string;
    proposal?: { id: string; status: string };
  };
  if (!body.ok || !body.proposal) {
    return {
      content: [
        {
          type: "text",
          text: `Proposal create failed: ${body.reason ?? "unknown"}`,
        },
      ],
      isError: true,
    };
  }
  return {
    content: [
      {
        type: "text",
        text: `Proposal created: id=${body.proposal.id} status=${body.proposal.status}. The overview now shows an Apply/Discard card for the user. Poll GET /__boardwright/proposals/${body.proposal.id} if you need to wait for the decision.`,
      },
    ],
  };
}

export const SELECTION_TOOL_DEFS = [
  {
    name: "get_current_selection",
    description:
      "Return whatever element(s) the user currently has selected in the Boardwright overview. Each item includes a `loc` (source location stamp like 'boards/foo.jsx:45:7') when available, rendered text, tag, bounding rect, and computed styles. Use this FIRST when the user asks to change 'this' / 'the selected thing' / 'it' — then call patch_selected_style or Edit rather than re-guessing which element.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "patch_selected_style",
    description:
      "Merge a style delta into the JSX source of every element currently selected in the overview. Atomic across the batch. Prefer this over reading the file + Edit'ing when the user asks for a style tweak on their current selection — it's faster, cheaper, and won't misidentify the target when duplicate text exists on the canvas.",
    inputSchema: {
      type: "object",
      properties: {
        styles: {
          type: "object",
          description:
            "React-style camelCase CSS properties → string values. Example: { backgroundColor: '#111', borderRadius: '12px' }. All values are emitted as JS string literals in the JSX, or numeric literals when the value is a bare number.",
        },
      },
      required: ["styles"],
    },
  },
  {
    name: "patch_loc",
    description:
      "Merge a style delta into a JSX element identified by an explicit `loc` (source location 'file:line:col') or a `text` hint. Use when you already know the target from a previous tool call (e.g. from list_boards + Read) and don't want to round-trip through the browser's selection.",
    inputSchema: {
      type: "object",
      properties: {
        board: {
          type: "string",
          description: "Board name as declared in boardwright.config.js.",
        },
        loc: {
          type: "string",
          description:
            "Source location stamp 'file:line:col' — preferred when available (stable across duplicate text).",
        },
        text: {
          type: "string",
          description:
            "Distinctive text content of the element. Used when loc is not available. Must be unique in the file.",
        },
        styles: {
          type: "object",
          description: "React-style camelCase CSS properties → string values.",
        },
      },
      required: ["board", "styles"],
    },
  },
  {
    name: "align_selection",
    description:
      "Align every element in the current selection along one axis — left/center/right edges or top/middle/bottom edges, using the bounding box of the selection. Atomic batch patch: one undo reverses the whole thing. Requires 2+ elements selected; use multi-pick in the overview (Shift-click) or call get_current_selection to verify count first.",
    inputSchema: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["left", "center", "right", "top", "middle", "bottom"],
          description: "Alignment edge. center/middle align the visual centers along X/Y respectively.",
        },
      },
      required: ["mode"],
    },
  },
  {
    name: "distribute_selection",
    description:
      "Even out spacing between elements in the current selection along one axis. Horizontal distributes the X spacing; vertical distributes Y. Requires 3+ elements selected.",
    inputSchema: {
      type: "object",
      properties: {
        axis: {
          type: "string",
          enum: ["horizontal", "vertical"],
        },
      },
      required: ["axis"],
    },
  },
  {
    name: "set_layer_order",
    description:
      "Move a JSX element to a new sibling position or into a new parent. `position` is relative to the destination element: 'before'/'after' at the same depth, 'child-start'/'child-end' nests it inside. Used for reparenting and z-order changes that are really source order in JSX.",
    inputSchema: {
      type: "object",
      properties: {
        board:    { type: "string", description: "Board name as declared in boardwright.config.js." },
        srcLoc:   { type: "string", description: "Source location 'file:line:col' of the element to move." },
        destLoc:  { type: "string", description: "Source location 'file:line:col' of the destination element." },
        position: { type: "string", enum: ["before", "after", "child-start", "child-end"] },
      },
      required: ["board", "srcLoc", "destLoc", "position"],
    },
  },
  {
    name: "replace_text",
    description:
      "Replace the text content of a JSX element (only works when the element has pure text children — refuses on elements with nested JSX). Preferred over Edit when the text change is simple and the element is already identified by loc.",
    inputSchema: {
      type: "object",
      properties: {
        board:   { type: "string", description: "Board name." },
        loc:     { type: "string", description: "Source location 'file:line:col' — preferred." },
        text:    { type: "string", description: "Distinctive existing text to locate the element when no loc is available." },
        newText: { type: "string", description: "Replacement text." },
      },
      required: ["board", "newText"],
    },
  },
  {
    name: "select_by_description",
    description:
      "Identify a JSX element on a board by natural-language description ('the big CTA button', 'the heading that says Welcome', 'the red badge'). Uses a live DOM catalog from Playwright: extracts every visible element's tag, text, role, bounding rect, and key styles, then fuzzy-matches against the description. Returns a ranked candidate list with source `loc` values — pass the best one to patch_loc / replace_text / insert_component. When there's a runaway top match, the `best` field is populated. Scope is one board; pick the board explicitly first.",
    inputSchema: {
      type: "object",
      properties: {
        board: { type: "string", description: "Board name." },
        description: {
          type: "string",
          description:
            "Free-text description of the element. Keywords like 'button', 'heading', 'link', 'image', 'red', 'blue', 'large', 'small' help scoring alongside text matches.",
        },
        limit: {
          type: "number",
          description: "Max candidates to return (default 5, max 20).",
        },
      },
      required: ["board", "description"],
    },
  },
  {
    name: "propose_change",
    description:
      "Stage a change as an Apply/Discard proposal shown in the overview instead of writing it immediately. Use this for larger or subjective edits where the user should confirm — e.g. 'make all cards bigger', 'rewrite the heading to be friendlier', 'drop a CTA into the hero'. For trivial deterministic edits, call patch_selected_style / replace_text / insert_component directly.",
    inputSchema: {
      type: "object",
      properties: {
        rationale: {
          type: "string",
          description: "Short human-readable reason shown in the overlay (e.g. 'More breathing room around the CTA').",
        },
        target: {
          type: "object",
          description:
            "What the proposal applies to. `kind: 'selection'` = whatever the user has picked in the overview right now. `kind: 'loc'` = an explicit element identified by {board, loc}. `kind: 'text'` = an explicit element identified by {board, text}.",
          properties: {
            kind: { type: "string", enum: ["selection", "loc", "text"] },
            board: { type: "string" },
            loc: { type: "string" },
            text: { type: "string" },
          },
          required: ["kind"],
        },
        change: {
          type: "object",
          description:
            "The mutation to apply on Apply. One of: patch-style (styles delta), replace-text (newText), insert (snippet/componentName at position), remove.",
          properties: {
            kind: {
              type: "string",
              enum: ["patch-style", "replace-text", "insert", "remove"],
            },
            styles: { type: "object", description: "For patch-style: camelCase → string map." },
            newText: { type: "string", description: "For replace-text." },
            position: { type: "string", enum: ["before", "after", "child-start", "child-end"] },
            snippet: { type: "string", description: "For insert: raw JSX." },
            componentName: { type: "string", description: "For insert: PascalCase component (emits `<Name />`). Ignored when snippet is set." },
          },
          required: ["kind"],
        },
      },
      required: ["target", "change"],
    },
  },
  {
    name: "insert_component",
    description:
      "Insert a component or JSX snippet next to (or inside) an existing element. Use when the user asks to 'add a button', 'drop in a Card here', or similar. Pass `componentName` to emit `<Name />`, or `snippet` to splice arbitrary JSX. Position is relative to the target element: 'before'/'after' at the same depth, 'child-start'/'child-end' nests inside.",
    inputSchema: {
      type: "object",
      properties: {
        board:         { type: "string", description: "Board name." },
        targetLoc:     { type: "string", description: "Source location 'file:line:col' of the target — preferred." },
        targetText:    { type: "string", description: "Distinctive text content of the target element when loc is unavailable." },
        position:      { type: "string", enum: ["before", "after", "child-start", "child-end"] },
        componentName: { type: "string", description: "PascalCase component name (emits `<Name />`). Ignored if `snippet` is provided." },
        snippet:       { type: "string", description: "Raw JSX to insert verbatim (with props/children)." },
      },
      required: ["board", "position"],
    },
  },
];
