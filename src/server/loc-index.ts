// Source-location helpers shared between style-patch.ts and source-ops.ts.
//
// The canvas's bw-runtime stamps every rendered JSX element with
// `data-bw-loc="boards/foo.jsx:LINE:COL"` (line is 1-based, column is
// 0-based — babel convention). The overview sends that string back as
// a patch hint; these helpers parse it and locate the opening `<` in a
// source buffer, bypassing the ambiguous text-hint heuristic whenever
// the loc is present.

export interface ParsedLoc {
  file: string;
  line: number; // 1-based
  col: number; // 0-based
}

export function parseLoc(loc: string): ParsedLoc | null {
  if (!loc || typeof loc !== "string") return null;
  // Allow colons inside the filename by matching ":LINE:COL" from the right.
  const m = loc.match(/^(.+):(\d+):(\d+)$/);
  if (!m) return null;
  const line = Number(m[2]);
  const col = Number(m[3]);
  if (!Number.isFinite(line) || line < 1) return null;
  if (!Number.isFinite(col) || col < 0) return null;
  return { file: m[1]!, line, col };
}

// Return the character offset of the start of the given 1-based line in `src`.
// Returns -1 if the line number exceeds the buffer.
export function lineStartOffset(src: string, line: number): number {
  if (line <= 1) return 0;
  let offset = 0;
  let cur = 1;
  while (cur < line) {
    const next = src.indexOf("\n", offset);
    if (next === -1) return -1;
    offset = next + 1;
    cur++;
  }
  return offset;
}

// Find the `<` at (or very near) the given (line, col) in `src` and return
// its absolute character offset. Returns -1 if nothing sensible is found.
//
// Tolerance: babel's reported `col` points at the `<` of the opening tag,
// but small drift (leading whitespace, a stale file where the user just
// typed, etc.) is common. We look at the exact column first, then scan a
// handful of characters forward/backward on the same line as a fallback —
// a hit still has to be a `<` followed by an identifier start.
const NEAR_TOLERANCE = 80;

export function findOpeningLtByLoc(src: string, loc: ParsedLoc): number {
  const lineStart = lineStartOffset(src, loc.line);
  if (lineStart < 0) return -1;
  // Clamp to end of line so we don't wander onto the next line.
  const lineEnd = (() => {
    const nl = src.indexOf("\n", lineStart);
    return nl === -1 ? src.length : nl;
  })();

  function isTagStart(idx: number): boolean {
    if (idx < lineStart || idx >= lineEnd) return false;
    if (src[idx] !== "<") return false;
    const next = src[idx + 1];
    if (!next) return false;
    if (next === "/" || next === "!" || next === ">" || next === " ") return false;
    return /[A-Za-z]/.test(next);
  }

  const primary = lineStart + loc.col;
  if (isTagStart(primary)) return primary;

  // Backward scan (tag may sit a few cols left of the stamp — babel cols
  // are usually exact, but some transforms shift them by one).
  for (let d = 1; d <= NEAR_TOLERANCE; d++) {
    const left = primary - d;
    if (left < lineStart) break;
    if (isTagStart(left)) return left;
  }
  // Forward scan on the same line as a last resort.
  for (let d = 1; d <= NEAR_TOLERANCE; d++) {
    const right = primary + d;
    if (right >= lineEnd) break;
    if (isTagStart(right)) return right;
  }
  return -1;
}
