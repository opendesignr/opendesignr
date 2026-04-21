// Best-effort JSX style patcher used by the "Save" button in the overview's
// Controls panel. Given a hint (preferred: `data-bw-loc` source location
// stamped by bw-runtime; fallback: rendered text content), locate the
// enclosing JSX open tag and merge a `style={{...}}` prop into it.
//
// Design constraints:
// - No AST dependency (boardwright ships with no Babel server-side).
// - Conservative: if the hint can't be resolved, refuse to patch.
// - CSS camelCase property names are emitted as-is (React's JSX style spec).

import { parseLoc, findOpeningLtByLoc } from "./loc-index.js";

export interface PatchResult {
  patched: string;
  changed: boolean;
  reason?: string;
}

export interface PatchHint {
  text?: string;
  loc?: string; // "boards/foo.jsx:LINE:COL" — preferred when available
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function quoteValue(v: string): string {
  // Prefer unquoted numbers when possible, otherwise a JS string literal.
  if (/^-?\d+(?:\.\d+)?$/.test(v)) return v;
  return "'" + v.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
}

function findOpeningTagEnd(src: string, openIdx: number): number {
  let depth = 0;
  let inStr: string | null = null;
  let esc = false;
  for (let i = openIdx + 1; i < src.length; i++) {
    const c = src[i]!;
    if (esc) { esc = false; continue; }
    if (inStr) {
      if (c === "\\") { esc = true; continue; }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{") { depth++; continue; }
    if (c === "}") { depth--; continue; }
    if (c === ">" && depth === 0) return i;
  }
  return -1;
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

function mergeStyleInTag(
  openTag: string,
  styles: Record<string, string>,
): string {
  const styleRe = /\bstyle\s*=\s*\{\{/;
  const m = openTag.match(styleRe);
  if (m && m.index !== undefined) {
    const innerStart = m.index + m[0].length;
    let depth = 2;
    let inStr: string | null = null;
    let esc = false;
    let innerEnd = -1;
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
        if (depth === 0) { innerEnd = i; break; }
      }
    }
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
  const styleAttr = ` style={{ ${parts.join(", ")} }}`;
  const selfCloseMatch = openTag.match(/\s*\/>$/);
  if (selfCloseMatch && selfCloseMatch.index !== undefined) {
    return openTag.slice(0, selfCloseMatch.index) + styleAttr + openTag.slice(selfCloseMatch.index);
  }
  if (openTag.endsWith(">")) {
    return openTag.slice(0, -1) + styleAttr + ">";
  }
  return openTag + styleAttr;
}

function findOpenIdxByText(
  src: string,
  text: string,
): { openIdx: number; reason?: string } {
  const needle = text.trim();
  if (needle.length < 2) {
    return {
      openIdx: -1,
      reason: "element has no distinctive text — can't locate it in JSX",
    };
  }
  const pattern = escapeRegex(needle).replace(/\s+/g, "\\s+");
  const re = new RegExp(pattern, "g");
  const matches = [...src.matchAll(re)];
  if (matches.length === 0) {
    return {
      openIdx: -1,
      reason: `text "${needle.slice(0, 40)}" not found in source`,
    };
  }
  if (matches.length > 1) {
    return {
      openIdx: -1,
      reason: `text "${needle.slice(0, 40)}" appears ${matches.length}× — can't disambiguate`,
    };
  }
  const textIdx = matches[0]!.index!;
  for (let i = textIdx - 1; i >= 0; i--) {
    if (src[i] !== "<") continue;
    const next = src[i + 1];
    if (!next) continue;
    if (next === "/" || next === "!" || next === ">") continue;
    if (!/[A-Za-z]/.test(next)) continue;
    return { openIdx: i };
  }
  return { openIdx: -1, reason: "could not locate opening JSX tag" };
}

// Extract the expression inside `key={...}` from a JSX opening tag. Balances
// nested braces so values like `key={`${p.n}-${i}`}` work. Returns null when
// the tag has no key prop (e.g. static JSX outside an iteration) — in that
// case per-key override isn't possible from source alone.
function extractKeyExpr(openTag: string): string | null {
  const m = openTag.match(/\bkey\s*=\s*\{/);
  if (!m || m.index === undefined) return null;
  const start = m.index + m[0].length;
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
  const styleRe = /\bstyle\s*=\s*\{\{/;
  const m = openTag.match(styleRe);
  if (m && m.index !== undefined) {
    const innerStart = m.index + m[0].length;
    let depth = 2;
    let inStr: string | null = null;
    let esc = false;
    let innerEnd = -1;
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
        if (depth === 0) { innerEnd = i; break; }
      }
    }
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
  // No style prop yet — inject one with just the conditional spread.
  const styleAttr = ` style={{ ${spread} }}`;
  const selfCloseMatch = openTag.match(/\s*\/>$/);
  if (selfCloseMatch && selfCloseMatch.index !== undefined) {
    return openTag.slice(0, selfCloseMatch.index) + styleAttr + openTag.slice(selfCloseMatch.index);
  }
  if (openTag.endsWith(">")) {
    return openTag.slice(0, -1) + styleAttr + ">";
  }
  return openTag + styleAttr;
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
  let openIdx = -1;
  let reason: string | undefined;
  if (hint.loc) {
    const parsed = parseLoc(hint.loc);
    if (parsed) {
      openIdx = findOpeningLtByLoc(src, parsed);
      if (openIdx === -1) reason = `loc ${hint.loc} did not resolve`;
    } else {
      reason = `invalid loc "${hint.loc}"`;
    }
  }
  if (openIdx === -1 && hint.text) {
    const res = findOpenIdxByText(src, hint.text);
    if (res.openIdx === -1) {
      return { patched: src, changed: false, reason: res.reason ?? reason };
    }
    openIdx = res.openIdx;
  }
  if (openIdx === -1) {
    return { patched: src, changed: false, reason: reason ?? "no loc or text hint" };
  }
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
  let openIdx = -1;
  let reason: string | undefined;
  if (hint.loc) {
    const parsed = parseLoc(hint.loc);
    if (parsed) {
      openIdx = findOpeningLtByLoc(src, parsed);
      if (openIdx === -1) reason = `loc ${hint.loc} did not resolve`;
    } else {
      reason = `invalid loc "${hint.loc}"`;
    }
  }
  if (openIdx === -1) {
    if (!hint.text) {
      return {
        patched: src,
        changed: false,
        reason: reason ?? "no loc or text hint to locate element",
      };
    }
    const res = findOpenIdxByText(src, hint.text);
    if (res.openIdx === -1) {
      return { patched: src, changed: false, reason: res.reason ?? reason };
    }
    openIdx = res.openIdx;
  }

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
