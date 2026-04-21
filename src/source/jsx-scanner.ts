import { findOpeningLtByLoc, parseLoc } from "./loc.js";

export interface RangeHint {
  text?: string;
  loc?: string;
}

export interface ElementRange {
  openStart: number;
  openEnd: number;
  closeEnd: number;
  isSelfClosing: boolean;
  name: string;
}

export interface RangeResult {
  range: ElementRange | null;
  reason?: string;
}

export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findOpeningTagEnd(src: string, openIdx: number): number {
  let depth = 0;
  let inStr: string | null = null;
  let esc = false;
  for (let i = openIdx + 1; i < src.length; i++) {
    const c = src[i]!;
    if (esc) {
      esc = false;
      continue;
    }
    if (inStr) {
      if (c === "\\") {
        esc = true;
        continue;
      }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      inStr = c;
      continue;
    }
    if (c === "{") {
      depth++;
      continue;
    }
    if (c === "}") {
      depth--;
      continue;
    }
    if (c === ">" && depth === 0) return i;
  }
  return -1;
}

export function getLeadingIndent(
  src: string,
  pos: number,
): { lineStart: number; indent: string } {
  let i = pos;
  while (i > 0 && src[i - 1] !== "\n") i--;
  return { lineStart: i, indent: src.slice(i, pos) };
}

function isIdentChar(c: string | undefined): boolean {
  return !!c && /[A-Za-z0-9_]/.test(c);
}

export function findOpenStartByText(
  src: string,
  text: string,
): { openStart: number; reason?: string } {
  const needle = text.trim();
  if (needle.length < 2) {
    return {
      openStart: -1,
      reason: "element has no distinctive text — can't locate it in JSX",
    };
  }
  const pattern = escapeRegex(needle).replace(/\s+/g, "\\s+");
  const re = new RegExp(pattern, "g");
  const matches = [...src.matchAll(re)];
  if (matches.length === 0) {
    return {
      openStart: -1,
      reason: `text "${needle.slice(0, 40)}" not found in source`,
    };
  }
  if (matches.length > 1) {
    return {
      openStart: -1,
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
    return { openStart: i };
  }
  return { openStart: -1, reason: "could not locate opening JSX tag" };
}

export function findOpenStartByHint(
  src: string,
  hint: RangeHint,
): { openStart: number; reason?: string } {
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
      return {
        openStart: -1,
        reason: reason ?? "no loc or text hint to locate element",
      };
    }
    const res = findOpenStartByText(src, hint.text);
    if (res.openStart === -1) {
      return { openStart: -1, reason: res.reason ?? reason };
    }
    openStart = res.openStart;
  }
  return { openStart };
}

export function findElementRange(src: string, hint: RangeHint): RangeResult {
  const found = findOpenStartByHint(src, hint);
  if (found.openStart === -1) {
    return { range: null, reason: found.reason };
  }

  const openStart = found.openStart;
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
        pos = nextOpen + 1;
        continue;
      }
      const tagEnd = findOpeningTagEnd(src, nextOpen);
      if (tagEnd === -1) {
        pos = nextOpen + openerToken.length;
        continue;
      }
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
