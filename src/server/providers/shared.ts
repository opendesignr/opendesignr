import { isAbsolute, resolve } from "node:path";

const REVIEWABLE_EXTS = [".jsx", ".js", ".tsx", ".ts", ".json", ".svg"];

export function isReviewableEdit(filePath: string): boolean {
  if (!filePath) return false;
  const p = filePath.toLowerCase();
  return REVIEWABLE_EXTS.some((ext) => p.endsWith(ext));
}

export function resolveInCwd(cwd: string, p: string): string {
  return isAbsolute(p) ? p : resolve(cwd, p);
}
