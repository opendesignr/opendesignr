// Server-side JSX source range utilities for direct-manipulation ops from
// the overview Controls panel (delete, duplicate, copy, paste, group).
//
// Strategy: locate an element in the source via its picked text hint (the
// same heuristic as `style-patch.ts`), then walk forward balancing open/close
// tags of the same component name to find the matching close tag. Refuses
// ambiguous matches rather than guessing.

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

export function findElementRange(src: string, hint: { text?: string }): RangeResult {
  if (!hint.text || hint.text.trim().length < 2) {
    return { range: null, reason: "element has no distinctive text — can't locate it in JSX" };
  }
  const needle = hint.text.trim();
  const pattern = escapeRegex(needle).replace(/\s+/g, "\\s+");
  const re = new RegExp(pattern, "g");
  const matches = [...src.matchAll(re)];
  if (matches.length === 0) {
    return { range: null, reason: `text "${needle.slice(0, 40)}" not found in source` };
  }
  if (matches.length > 1) {
    return { range: null, reason: `text "${needle.slice(0, 40)}" appears ${matches.length}× — can't disambiguate` };
  }
  const textIdx = matches[0]!.index!;

  let openStart = -1;
  for (let i = textIdx - 1; i >= 0; i--) {
    if (src[i] !== "<") continue;
    const next = src[i + 1];
    if (!next) continue;
    if (next === "/" || next === "!" || next === ">") continue;
    if (!/[A-Za-z]/.test(next)) continue;
    openStart = i;
    break;
  }
  if (openStart === -1) {
    return { range: null, reason: "could not locate opening JSX tag" };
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

export function removeElement(src: string, hint: { text?: string }): OpResult {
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

export function duplicateElement(src: string, hint: { text?: string }): OpResult {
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

export function readElement(src: string, hint: { text?: string }): ReadResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { snippet: null, reason };
  return { snippet: src.slice(range.openStart, range.closeEnd) };
}

export function pasteElement(
  src: string,
  hint: { text?: string },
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
  hint: { text?: string },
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
