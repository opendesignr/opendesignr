import { resolve, sep as pathSep } from "node:path";
import { parseLoc } from "../source/loc.js";

export interface SourceTarget {
  abs: string;
  rel: string;
}

export function resolveLocTarget(
  projectRoot: string,
  boardEntryRel: string,
  hint: { loc?: string } | undefined,
): SourceTarget {
  const boardAbs = resolve(projectRoot, boardEntryRel);
  if (hint?.loc) {
    const parsed = parseLoc(hint.loc);
    if (parsed && parsed.file) {
      const candAbs = resolve(projectRoot, parsed.file);
      const rootAbs = resolve(projectRoot);
      if (candAbs === rootAbs || candAbs.startsWith(rootAbs + pathSep)) {
        return { abs: candAbs, rel: parsed.file };
      }
    }
  }
  return { abs: boardAbs, rel: boardEntryRel };
}
