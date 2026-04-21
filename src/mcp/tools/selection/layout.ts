import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { fetchSelection } from "./shared.js";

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
