// Best-effort JSX style patcher used by the "Save" button in the overview's
// Controls panel. Given a text content hint (the element the user picked),
// locate the enclosing JSX open tag and merge a `style={{...}}` prop into it.
//
// Design constraints:
// - No AST dependency (boardwright ships with no Babel server-side).
// - Conservative: if the text is ambiguous or missing, refuse to patch.
// - CSS camelCase property names are emitted as-is (React's JSX style spec).

export interface PatchResult {
  patched: string;
  changed: boolean;
  reason?: string;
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
      const additions: string[] = [];
      for (const [k, v] of Object.entries(styles)) {
        additions.push(`${k}: ${quoteValue(v)}`);
      }
      const trimmed = inner.replace(/\s+$/, "").replace(/,\s*$/, "");
      const sep = trimmed.trim().length === 0 ? "" : ", ";
      const newInner = trimmed + sep + additions.join(", ");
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

export function patchInlineStyle(
  src: string,
  hint: { text?: string },
  styles: Record<string, string>,
): PatchResult {
  if (!hint.text || hint.text.trim().length < 2) {
    return {
      patched: src,
      changed: false,
      reason: "element has no distinctive text — can't locate it in JSX",
    };
  }
  if (Object.keys(styles).length === 0) {
    return { patched: src, changed: false, reason: "no style changes" };
  }

  const needle = hint.text.trim();
  const pattern = escapeRegex(needle).replace(/\s+/g, "\\s+");
  const re = new RegExp(pattern, "g");
  const matches = [...src.matchAll(re)];
  if (matches.length === 0) {
    return {
      patched: src,
      changed: false,
      reason: `text "${needle.slice(0, 40)}" not found in source`,
    };
  }
  if (matches.length > 1) {
    return {
      patched: src,
      changed: false,
      reason: `text "${needle.slice(0, 40)}" appears ${matches.length}× — can't disambiguate`,
    };
  }
  const textIdx = matches[0]!.index!;

  let openIdx = -1;
  for (let i = textIdx - 1; i >= 0; i--) {
    if (src[i] !== "<") continue;
    const next = src[i + 1];
    if (!next) continue;
    if (next === "/" || next === "!" || next === ">") continue;
    if (!/[A-Za-z]/.test(next)) continue;
    openIdx = i;
    break;
  }
  if (openIdx === -1) {
    return { patched: src, changed: false, reason: "could not locate opening JSX tag" };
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
