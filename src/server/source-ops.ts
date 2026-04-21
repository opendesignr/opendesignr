// Server-side JSX source range utilities for direct-manipulation ops from
// the overview Controls panel (delete, duplicate, copy, paste, group).
//
// Strategy: prefer a `data-bw-loc` stamp ("file:line:col") from bw-runtime
// when the overview can supply one — it resolves uniquely even with
// duplicate text. Otherwise fall back to a text-hint regex and refuse
// ambiguous matches rather than guessing. Once the opening `<` is found,
// walk forward balancing open/close tags of the same component name to
// locate the matching close tag.

import { parseLoc, findOpeningLtByLoc } from "./loc-index.js";

export interface ElementRange {
  openStart: number;   // index of `<`
  openEnd: number;     // index of `>` that closes the opening tag
  closeEnd: number;    // index just past the element (self-close or `</Tag>`)
  isSelfClosing: boolean;
  name: string;
}

export interface RangeResult {
  range: ElementRange | null;
  reason?: string;
}

export interface RangeHint {
  text?: string;
  loc?: string;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

function isIdentChar(c: string | undefined): boolean {
  return !!c && /[A-Za-z0-9_]/.test(c);
}

function findOpenStartByText(src: string, text: string): { openStart: number; reason?: string } {
  const needle = text.trim();
  if (needle.length < 2) {
    return { openStart: -1, reason: "element has no distinctive text — can't locate it in JSX" };
  }
  const pattern = escapeRegex(needle).replace(/\s+/g, "\\s+");
  const re = new RegExp(pattern, "g");
  const matches = [...src.matchAll(re)];
  if (matches.length === 0) {
    return { openStart: -1, reason: `text "${needle.slice(0, 40)}" not found in source` };
  }
  if (matches.length > 1) {
    return { openStart: -1, reason: `text "${needle.slice(0, 40)}" appears ${matches.length}× — can't disambiguate` };
  }
  const textIdx = matches[0]!.index!;
  for (let i = textIdx - 1; i >= 0; i--) {
    if (src[i] !== "<") continue;
    const next = src[i + 1];
    if (!next) continue;
    if (next === "/" || next === "!" || next === ">") continue;
    if (!/[A-Za-z]/.test(next)) continue;
    return { openStart: i };
  }
  return { openStart: -1, reason: "could not locate opening JSX tag" };
}

export function findElementRange(src: string, hint: RangeHint): RangeResult {
  let openStart = -1;
  let reason: string | undefined;

  if (hint.loc) {
    const parsed = parseLoc(hint.loc);
    if (parsed) {
      openStart = findOpeningLtByLoc(src, parsed);
      if (openStart === -1) reason = `loc ${hint.loc} did not resolve`;
    } else {
      reason = `invalid loc "${hint.loc}"`;
    }
  }
  if (openStart === -1) {
    if (!hint.text) {
      return { range: null, reason: reason ?? "no loc or text hint to locate element" };
    }
    const res = findOpenStartByText(src, hint.text);
    if (res.openStart === -1) {
      return { range: null, reason: res.reason ?? reason };
    }
    openStart = res.openStart;
  }
  const nameMatch = src.slice(openStart + 1).match(/^[A-Za-z][A-Za-z0-9_]*/);
  if (!nameMatch) {
    return { range: null, reason: "couldn't parse component name" };
  }
  const name = nameMatch[0];

  const openEnd = findOpeningTagEnd(src, openStart);
  if (openEnd === -1) {
    return { range: null, reason: "malformed opening tag" };
  }
  const isSelfClosing = src[openEnd - 1] === "/";
  if (isSelfClosing) {
    return {
      range: { openStart, openEnd, closeEnd: openEnd + 1, isSelfClosing: true, name },
    };
  }

  // Walk forward balancing same-named opener/closer pairs.
  let depth = 1;
  let pos = openEnd + 1;
  const openerToken = "<" + name;
  const closerToken = "</" + name;
  while (pos < src.length && depth > 0) {
    const nextOpen = src.indexOf(openerToken, pos);
    const nextClose = src.indexOf(closerToken, pos);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const afterName = src[nextOpen + openerToken.length];
      if (isIdentChar(afterName)) {
        // `<NameFoo...` — different component, skip
        pos = nextOpen + 1;
        continue;
      }
      const tagEnd = findOpeningTagEnd(src, nextOpen);
      if (tagEnd === -1) { pos = nextOpen + openerToken.length; continue; }
      if (src[tagEnd - 1] !== "/") depth++;
      pos = tagEnd + 1;
    } else {
      const afterName = src[nextClose + closerToken.length];
      if (isIdentChar(afterName)) {
        pos = nextClose + 1;
        continue;
      }
      depth--;
      if (depth === 0) {
        const endGt = src.indexOf(">", nextClose);
        if (endGt === -1) return { range: null, reason: "unterminated close tag" };
        return {
          range: { openStart, openEnd, closeEnd: endGt + 1, isSelfClosing: false, name },
        };
      }
      pos = nextClose + closerToken.length;
    }
  }
  return { range: null, reason: `couldn't find balanced </${name}>` };
}

export interface OpResult {
  patched: string;
  changed: boolean;
  reason?: string;
}

function getLeadingIndent(src: string, pos: number): { lineStart: number; indent: string } {
  let i = pos;
  while (i > 0 && src[i - 1] !== "\n") i--;
  return { lineStart: i, indent: src.slice(i, pos) };
}

export function removeElement(src: string, hint: RangeHint): OpResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  // Eat whitespace + trailing newline so we don't leave blank lines behind.
  let cutStart = range.openStart;
  const { lineStart } = getLeadingIndent(src, range.openStart);
  const beforeLine = src.slice(lineStart, range.openStart);
  if (/^\s*$/.test(beforeLine)) cutStart = lineStart > 0 ? lineStart - 1 : 0;
  let cutEnd = range.closeEnd;
  if (src[cutEnd] === "\n" && cutStart > 0 && src[cutStart] === "\n") {
    // Already aligned — keep single newline separator.
  }
  return { patched: src.slice(0, cutStart) + src.slice(cutEnd), changed: true };
}

export function duplicateElement(src: string, hint: RangeHint): OpResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  const snippet = src.slice(range.openStart, range.closeEnd);
  const { indent } = getLeadingIndent(src, range.openStart);
  const inserted = "\n" + indent + snippet;
  return {
    patched: src.slice(0, range.closeEnd) + inserted + src.slice(range.closeEnd),
    changed: true,
  };
}

export interface ReadResult {
  snippet: string | null;
  reason?: string;
}

export function readElement(src: string, hint: RangeHint): ReadResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { snippet: null, reason };
  return { snippet: src.slice(range.openStart, range.closeEnd) };
}

export function pasteElement(
  src: string,
  hint: RangeHint,
  snippet: string,
): OpResult {
  if (!snippet || snippet.trim().length === 0) {
    return { patched: src, changed: false, reason: "empty clipboard" };
  }
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  const { indent } = getLeadingIndent(src, range.openStart);
  const inserted = "\n" + indent + snippet.trim();
  return {
    patched: src.slice(0, range.closeEnd) + inserted + src.slice(range.closeEnd),
    changed: true,
  };
}

export function wrapElement(
  src: string,
  hint: RangeHint,
  wrapperName: string,
): OpResult {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(wrapperName)) {
    return { patched: src, changed: false, reason: "invalid wrapper name" };
  }
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  const { indent } = getLeadingIndent(src, range.openStart);
  const inner = src.slice(range.openStart, range.closeEnd);
  const wrapped = `<${wrapperName}>\n${indent}  ${inner}\n${indent}</${wrapperName}>`;
  return {
    patched: src.slice(0, range.openStart) + wrapped + src.slice(range.closeEnd),
    changed: true,
  };
}

// Move `srcHint`'s element next to `destHint`'s element. `position` controls
// whether it lands before/after the destination at the same nesting level, or
// inside it as the first/last child. Used by the Layers panel's drag-reorder
// and by the `set_layer_order` MCP tool; keeps the depth-balancing invariant
// by cutting the source range verbatim, splicing the destination, then
// inserting the snippet with the destination's indent.
export type MovePosition = "before" | "after" | "child-start" | "child-end";

export function moveElement(
  src: string,
  srcHint: RangeHint,
  destHint: RangeHint,
  position: MovePosition,
): OpResult {
  if (!position) return { patched: src, changed: false, reason: "position required" };
  const srcRange = findElementRange(src, srcHint);
  if (!srcRange.range) return { patched: src, changed: false, reason: srcRange.reason ?? "source not found" };
  const destRange = findElementRange(src, destHint);
  if (!destRange.range) return { patched: src, changed: false, reason: destRange.reason ?? "destination not found" };

  // Refuse overlapping ranges (moving an element into its own subtree, or
  // targeting the same element) rather than silently producing a corrupt file.
  const a = srcRange.range, b = destRange.range;
  const overlap = !(a.closeEnd <= b.openStart || b.closeEnd <= a.openStart);
  if (overlap) return { patched: src, changed: false, reason: "cannot move element into itself" };

  // child-start / child-end only make sense on a container. Self-closing
  // destination elements can't host children; reject clearly instead of
  // producing malformed output.
  if ((position === "child-start" || position === "child-end") && b.isSelfClosing) {
    return { patched: src, changed: false, reason: "cannot nest into a self-closing element" };
  }

  const snippet = src.slice(a.openStart, a.closeEnd);
  const { indent: destIndent } = getLeadingIndent(src, b.openStart);
  // Extra indent step for child-* so the nested element visually sits inside.
  const childIndent = destIndent + "  ";

  // Cut first, then splice — but cut/splice points are in different coordinate
  // spaces once we start editing. Easier: sort the two operations by offset
  // so the later one stays valid after the earlier one has shifted text.
  // The source range is always a full element (openStart..closeEnd); we can
  // compute the destination insertion offset up-front, then patch in order.

  let insertAt: number;
  let insertText: string;
  switch (position) {
    case "before":
      insertAt = b.openStart;
      insertText = snippet + "\n" + destIndent;
      break;
    case "after":
      insertAt = b.closeEnd;
      insertText = "\n" + destIndent + snippet;
      break;
    case "child-start":
      insertAt = b.openEnd + 1;
      insertText = "\n" + childIndent + snippet;
      break;
    case "child-end": {
      // Find the position just before the closing </Name> tag.
      const closeTagStart = src.lastIndexOf("</", b.closeEnd - 1);
      insertAt = closeTagStart === -1 ? b.openEnd + 1 : closeTagStart;
      insertText = "\n" + childIndent + snippet + "\n" + destIndent;
      break;
    }
  }

  // Apply the later edit first so the earlier offset stays valid.
  let patched = src;
  const srcStart = a.openStart;
  const srcEnd = a.closeEnd;
  if (insertAt >= srcEnd) {
    // Insert after source → cut source, then insert at adjusted offset.
    patched = patched.slice(0, srcStart) + patched.slice(srcEnd);
    const adjusted = insertAt - (srcEnd - srcStart);
    patched = patched.slice(0, adjusted) + insertText + patched.slice(adjusted);
  } else if (insertAt <= srcStart) {
    // Insert before source → splice in, then cut the (now shifted) source.
    patched = patched.slice(0, insertAt) + insertText + patched.slice(insertAt);
    const shifted = srcStart + insertText.length;
    patched = patched.slice(0, shifted) + patched.slice(shifted + (srcEnd - srcStart));
  } else {
    // Insert inside source range → would have been caught by overlap check.
    return { patched: src, changed: false, reason: "insertion point inside source range" };
  }

  return { patched, changed: true };
}

// Insert `snippet` (a JSX fragment) next to the destination element. `position`
// mirrors `moveElement`: before/after at the same depth, or child-start/child-end
// inside the destination. Used by the Components library drag-insert and by the
// `insert_component` MCP tool; the snippet is spliced verbatim with
// destination-matched indentation so the file stays well-formed.
export function insertElement(
  src: string,
  destHint: RangeHint,
  position: MovePosition,
  snippet: string,
): OpResult {
  if (!snippet || snippet.trim().length === 0) {
    return { patched: src, changed: false, reason: "empty snippet" };
  }
  const destRes = findElementRange(src, destHint);
  if (!destRes.range) {
    return { patched: src, changed: false, reason: destRes.reason ?? "destination not found" };
  }
  const b = destRes.range;
  if ((position === "child-start" || position === "child-end") && b.isSelfClosing) {
    return { patched: src, changed: false, reason: "cannot nest into a self-closing element" };
  }
  const { indent: destIndent } = getLeadingIndent(src, b.openStart);
  const childIndent = destIndent + "  ";
  const trimmed = snippet.trim();

  let insertAt: number;
  let insertText: string;
  switch (position) {
    case "before":
      insertAt = b.openStart;
      insertText = trimmed + "\n" + destIndent;
      break;
    case "after":
      insertAt = b.closeEnd;
      insertText = "\n" + destIndent + trimmed;
      break;
    case "child-start":
      insertAt = b.openEnd + 1;
      insertText = "\n" + childIndent + trimmed;
      break;
    case "child-end": {
      const closeTagStart = src.lastIndexOf("</", b.closeEnd - 1);
      insertAt = closeTagStart === -1 ? b.openEnd + 1 : closeTagStart;
      insertText = "\n" + childIndent + trimmed + "\n" + destIndent;
      break;
    }
  }
  return {
    patched: src.slice(0, insertAt) + insertText + src.slice(insertAt),
    changed: true,
  };
}

// Replace the text content (children) of a matched element with `newText`.
// Used by the Layers panel rename flow and inline text edit.
export function replaceElementText(
  src: string,
  hint: RangeHint,
  newText: string,
): OpResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  if (range.isSelfClosing) {
    return { patched: src, changed: false, reason: "self-closing element has no text children" };
  }
  // The children span sits between `>` at openEnd and the matching `</Name>`
  // start. Finding that start cleanly: scan backward from closeEnd for the
  // last `</`, which necessarily begins the close tag of `name`.
  const closeTagStart = src.lastIndexOf("</", range.closeEnd - 1);
  if (closeTagStart === -1 || closeTagStart <= range.openEnd) {
    return { patched: src, changed: false, reason: "couldn't locate close tag for text replace" };
  }
  const before = src.slice(0, range.openEnd + 1);
  const after = src.slice(closeTagStart);
  // Preserve leading/trailing whitespace strategy: if the original children
  // were just text (no child elements), do a flat replace. Refuse if there's
  // embedded JSX — safer than corrupting markup.
  const oldChildren = src.slice(range.openEnd + 1, closeTagStart);
  if (/<[A-Za-z]/.test(oldChildren)) {
    return { patched: src, changed: false, reason: "element contains nested markup — won't overwrite" };
  }
  // Escape JSX-reserved chars in newText ({ }); if the user literally wants
  // a brace they'll have to use the source, not this helper.
  const safe = newText.replace(/[{}]/g, (c) => `{'${c}'}`);
  return { patched: before + safe + after, changed: true };
}
