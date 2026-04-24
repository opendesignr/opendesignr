// Best-effort JSX style patcher used by the "Save" button in the overview's
// Controls panel. Given a hint (preferred: `data-bw-loc` source location
// stamped by bw-runtime; fallback: rendered text content), locate the
// enclosing JSX open tag and merge a `style={{...}}` prop into it.
//
// Design constraints:
// - No AST dependency (boardwright ships with no Babel server-side).
// - Conservative: if the hint can't be resolved, refuse to patch.
// - CSS camelCase property names are emitted as-is (React's JSX style spec).

import {
  findOpeningTagEnd,
  findOpenStartByHint,
} from "../source/jsx-scanner.js";

export interface PatchResult {
  patched: string;
  changed: boolean;
  reason?: string;
}

export interface PatchHint {
  text?: string;
  loc?: string; // "boards/foo.jsx:LINE:COL" — preferred when available
}

function quoteValue(v: string): string {
  // Prefer unquoted numbers when possible, otherwise a JS string literal.
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return v;
  return "'" + v.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
}

// Split the contents of a style={{ ... }} object literal into top-level
// chunks (entries separated by depth-0 commas). Each chunk captures its raw
// text and, when the chunk is a simple `name: value` pair, the identifier
// key. Spreads, comments, and computed keys return `key: null` and are kept
// verbatim on merge — we only know how to de-dupe identifier keys.
interface StyleChunk { raw: string; key: string | null; }

function extractTopKey(entry: string): string | null {
  const trimmed = entry.trim();
  if (trimmed.length === 0 || trimmed.startsWith("...") || trimmed.startsWith("/*")) return null;
  let depth = 0;
  let inStr: string | null = null;
  let esc = false;
  for (let i = 0; i < entry.length; i++) {
    const c = entry[i]!;
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (c === "\\") { esc = true; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{" || c === "(" || c === "[") { depth++; continue; }
    if (c === "}" || c === ")" || c === "]") { depth--; continue; }
    if (c === ":" && depth === 0) {
      let key = entry.slice(0, i).trim();
      const qm = key.match(/^(['"`])(.*)\1$/);
      if (qm) key = qm[2]!;
      return /^[A-Za-z_][\w-]*$/.test(key) ? key : null;
    }
  }
  return null;
}

function parseInnerStyleChunks(inner: string): StyleChunk[] {
  const out: StyleChunk[] = [];
  const cuts: number[] = [0];
  let depth = 0;
  let inStr: string | null = null;
  let esc = false;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (c === "\\") { esc = true; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{" || c === "(" || c === "[") { depth++; continue; }
    if (c === "}" || c === ")" || c === "]") { depth--; continue; }
    if (c === "," && depth === 0) cuts.push(i + 1);
  }
  cuts.push(inner.length + 1);
  for (let i = 0; i < cuts.length - 1; i++) {
    const s = cuts[i]!;
    const e = Math.min(cuts[i + 1]! - 1, inner.length);
    const raw = inner.slice(s, e);
    if (raw.trim().length === 0) continue;
    out.push({ raw: raw.trim(), key: extractTopKey(raw) });
  }
  return out;
}

// Find a top-level JSX attribute named `attrName` whose value is written as
// `{{ ... }}` (a single JS expression containing an object literal, which is
// the canonical React inline-style spelling). Returns the offset of the first
// char INSIDE the inner `{{`, or -1. String-aware: skips over string literals
// and nested braces/parens/brackets so that a stringified code-preview
// containing `style={{...}}` inside a children expression (e.g. a CodeBlock's
// `lines=["...style={{...}}..."]`) is NOT mistaken for the real attribute.
function findTopLevelObjectAttr(openTag: string, attrName: string): number {
  let i = 0;
  // Skip `<TagName` (no attrs can appear before the first whitespace).
  if (openTag[0] === "<") i = 1;
  while (i < openTag.length && /[A-Za-z0-9_.]/.test(openTag[i]!)) i++;
  let inStr: string | null = null;
  let esc = false;
  let depth = 0;
  for (; i < openTag.length; i++) {
    const c = openTag[i]!;
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (c === "\\") { esc = true; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{" || c === "(" || c === "[") { depth++; continue; }
    if (c === "}" || c === ")" || c === "]") { depth--; continue; }
    if (depth !== 0) continue;
    // At top level of the open tag. Check for attrName as an identifier.
    if (c === attrName[0] && openTag.slice(i, i + attrName.length) === attrName) {
      const before = i === 0 ? " " : openTag[i - 1]!;
      const after = openTag[i + attrName.length] || "";
      if (/[A-Za-z0-9_]/.test(before)) continue;
      if (/[A-Za-z0-9_]/.test(after)) continue;
      let j = i + attrName.length;
      while (j < openTag.length && /\s/.test(openTag[j]!)) j++;
      if (openTag[j] !== "=") continue;
      j++;
      while (j < openTag.length && /\s/.test(openTag[j]!)) j++;
      if (openTag[j] === "{" && openTag[j + 1] === "{") return j + 2;
    }
  }
  return -1;
}

// Given `innerStart` (first char inside a `style={{` or similar `{{`), find
// the matching `}}` end. Returns the index of the OUTER closing `}` (one past
// the inner content), or -1 if malformed. String-aware.
function findObjectAttrEnd(openTag: string, innerStart: number): number {
  let depth = 2;
  let inStr: string | null = null;
  let esc = false;
  for (let i = innerStart; i < openTag.length; i++) {
    const c = openTag[i]!;
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (c === "\\") { esc = true; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function appendStyleAttr(openTag: string, styleAttr: string): string {
  const selfCloseMatch = openTag.match(/\s*\/>$/);
  if (selfCloseMatch && selfCloseMatch.index !== undefined) {
    return openTag.slice(0, selfCloseMatch.index) + styleAttr + openTag.slice(selfCloseMatch.index);
  }
  if (openTag.endsWith(">")) {
    return openTag.slice(0, -1) + styleAttr + ">";
  }
  return openTag + styleAttr;
}

function mergeStyleInTag(
  openTag: string,
  styles: Record<string, string>,
): string {
  const innerStart = findTopLevelObjectAttr(openTag, "style");
  if (innerStart !== -1) {
    const innerEnd = findObjectAttrEnd(openTag, innerStart);
    if (innerEnd !== -1) {
      const inner = openTag.slice(innerStart, innerEnd - 1);
      // Parse existing entries and drop those whose identifier key collides
      // with an incoming style — otherwise successive saves of the same
      // property (e.g. `transform`) accumulate duplicate keys in the source
      // and only the last one wins at render time. Spreads / comments /
      // computed keys are kept verbatim.
      const chunks = parseInnerStyleChunks(inner);
      const incoming = new Set(Object.keys(styles));
      const kept = chunks.filter((ch) => !(ch.key && incoming.has(ch.key)));
      const additions: string[] = [];
      for (const [k, v] of Object.entries(styles)) {
        additions.push(`${k}: ${quoteValue(v)}`);
      }
      const pieces = kept.map((ch) => ch.raw).concat(additions);
      const newInner = pieces.length === 0 ? "" : " " + pieces.join(", ") + " ";
      return (
        openTag.slice(0, innerStart) +
        newInner +
        openTag.slice(innerEnd - 1)
      );
    }
  }

  const parts: string[] = [];
  for (const [k, v] of Object.entries(styles)) {
    parts.push(`${k}: ${quoteValue(v)}`);
  }
  return appendStyleAttr(openTag, ` style={{ ${parts.join(", ")} }}`);
}

// Find the offset of the first char inside a top-level `attrName={` (single
// brace form — used for scalar props like `key={expr}`). Returns -1 when the
// tag has no such attribute at its top attribute level. Same string-aware
// scan as findTopLevelObjectAttr; required because a children expression
// (e.g. a CodeBlock that stringifies JSX) may contain `key=` inside a string
// literal that would fool a naive regex.
function findTopLevelScalarAttr(openTag: string, attrName: string): number {
  let i = 0;
  if (openTag[0] === "<") i = 1;
  while (i < openTag.length && /[A-Za-z0-9_.]/.test(openTag[i]!)) i++;
  let inStr: string | null = null;
  let esc = false;
  let depth = 0;
  for (; i < openTag.length; i++) {
    const c = openTag[i]!;
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (c === "\\") { esc = true; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{" || c === "(" || c === "[") { depth++; continue; }
    if (c === "}" || c === ")" || c === "]") { depth--; continue; }
    if (depth !== 0) continue;
    if (c === attrName[0] && openTag.slice(i, i + attrName.length) === attrName) {
      const before = i === 0 ? " " : openTag[i - 1]!;
      const after = openTag[i + attrName.length] || "";
      if (/[A-Za-z0-9_]/.test(before)) continue;
      if (/[A-Za-z0-9_]/.test(after)) continue;
      let j = i + attrName.length;
      while (j < openTag.length && /\s/.test(openTag[j]!)) j++;
      if (openTag[j] !== "=") continue;
      j++;
      while (j < openTag.length && /\s/.test(openTag[j]!)) j++;
      if (openTag[j] === "{") return j + 1;
    }
  }
  return -1;
}

// Extract the expression inside `key={...}` from a JSX opening tag. Balances
// nested braces so values like `key={`${p.n}-${i}`}` work. Returns null when
// the tag has no key prop (e.g. static JSX outside an iteration) — in that
// case per-key override isn't possible from source alone.
function extractKeyExpr(openTag: string): string | null {
  const start = findTopLevelScalarAttr(openTag, "key");
  if (start === -1) return null;
  let depth = 1;
  let inStr: string | null = null;
  let esc = false;
  for (let i = start; i < openTag.length; i++) {
    const c = openTag[i]!;
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (c === "\\") { esc = true; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{") { depth++; continue; }
    if (c === "}") {
      depth--;
      if (depth === 0) return openTag.slice(start, i).trim();
    }
  }
  return null;
}

// Build the conditional-spread literal written into the style object. A
// leading block-comment marker lets a future iteration find and merge
// prior overrides for the same (keyExpr, keyValue) pair instead of
// appending new ones every save. For now we always append.
function buildConditionalSpread(
  keyExpr: string,
  keyValue: string | number,
  styles: Record<string, string>,
): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(styles)) {
    parts.push(`${k}: ${quoteValue(v)}`);
  }
  const valueLiteral = JSON.stringify(keyValue);
  const marker = `/*bw:ov(${keyExpr.trim()},${valueLiteral})*/`;
  return `${marker} ...((${keyExpr}) === ${valueLiteral} ? { ${parts.join(", ")} } : {})`;
}

function mergeConditionalStyleInTag(
  openTag: string,
  styles: Record<string, string>,
  keyExpr: string,
  keyValue: string | number,
): string {
  const spread = buildConditionalSpread(keyExpr, keyValue, styles);
  const innerStart = findTopLevelObjectAttr(openTag, "style");
  if (innerStart !== -1) {
    const innerEnd = findObjectAttrEnd(openTag, innerStart);
    if (innerEnd !== -1) {
      const inner = openTag.slice(innerStart, innerEnd - 1);
      const trimmed = inner.replace(/\s+$/, "").replace(/,\s*$/, "");
      const sep = trimmed.trim().length === 0 ? "" : ", ";
      const newInner = trimmed + sep + spread;
      return (
        openTag.slice(0, innerStart) +
        newInner +
        openTag.slice(innerEnd - 1)
      );
    }
  }
  return appendStyleAttr(openTag, ` style={{ ${spread} }}`);
}

// Append a per-key conditional spread to the element's inline style so only
// one rendered copy of a repeated JSX (e.g. inside Array.map) picks up the
// override. Fails when the source tag has no key={...} prop — we need the
// expression from source to emit the right equality check.
export function patchInlineStyleForKey(
  src: string,
  hint: PatchHint,
  styles: Record<string, string>,
  keyValue: string | number,
): PatchResult {
  if (Object.keys(styles).length === 0) {
    return { patched: src, changed: false, reason: "no style changes" };
  }
  const found = findOpenStartByHint(src, hint);
  if (found.openStart === -1) {
    return { patched: src, changed: false, reason: found.reason };
  }
  const openIdx = found.openStart;
  const tagEnd = findOpeningTagEnd(src, openIdx);
  if (tagEnd === -1) {
    return { patched: src, changed: false, reason: "malformed opening tag" };
  }
  const openTag = src.slice(openIdx, tagEnd + 1);
  const keyExpr = extractKeyExpr(openTag);
  if (!keyExpr) {
    return {
      patched: src,
      changed: false,
      reason: "target tag has no key={...} prop — per-instance override requires one",
    };
  }
  const merged = mergeConditionalStyleInTag(openTag, styles, keyExpr, keyValue);
  if (merged === openTag) {
    return { patched: src, changed: false, reason: "no change produced" };
  }
  const patched = src.slice(0, openIdx) + merged + src.slice(tagEnd + 1);
  return { patched, changed: true };
}

export function patchInlineStyle(
  src: string,
  hint: PatchHint,
  styles: Record<string, string>,
): PatchResult {
  if (Object.keys(styles).length === 0) {
    return { patched: src, changed: false, reason: "no style changes" };
  }

  // Prefer loc-based lookup (data-bw-loc stamp). If the loc doesn't resolve
  // (e.g. file was edited since the canvas rendered), fall through to the
  // text-hint heuristic.
  const found = findOpenStartByHint(src, hint);
  if (found.openStart === -1) {
    return { patched: src, changed: false, reason: found.reason };
  }
  const openIdx = found.openStart;

  const tagEnd = findOpeningTagEnd(src, openIdx);
  if (tagEnd === -1) {
    return { patched: src, changed: false, reason: "malformed opening tag" };
  }
  const openTag = src.slice(openIdx, tagEnd + 1);
  const merged = mergeStyleInTag(openTag, styles);
  if (merged === openTag) {
    return { patched: src, changed: false, reason: "no change produced" };
  }
  const patched = src.slice(0, openIdx) + merged + src.slice(tagEnd + 1);
  return { patched, changed: true };
}
