export interface ParsedLoc {
  file: string;
  line: number;
  col: number;
}

export function parseLoc(loc: string): ParsedLoc | null {
  if (!loc || typeof loc !== "string") return null;
  const m = loc.match(/^(.+):(\d+):(\d+)$/);
  if (!m) return null;
  const line = Number(m[2]);
  const col = Number(m[3]);
  if (!Number.isFinite(line) || line < 1) return null;
  if (!Number.isFinite(col) || col < 0) return null;
  return { file: m[1]!, line, col };
}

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

const NEAR_TOLERANCE = 80;

export function findOpeningLtByLoc(src: string, loc: ParsedLoc): number {
  const lineStart = lineStartOffset(src, loc.line);
  if (lineStart < 0) return -1;
  const nl = src.indexOf("\n", lineStart);
  const lineEnd = nl === -1 ? src.length : nl;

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

  for (let d = 1; d <= NEAR_TOLERANCE; d++) {
    const left = primary - d;
    if (left < lineStart) break;
    if (isTagStart(left)) return left;
  }
  for (let d = 1; d <= NEAR_TOLERANCE; d++) {
    const right = primary + d;
    if (right >= lineEnd) break;
    if (isTagStart(right)) return right;
  }
  return -1;
}
