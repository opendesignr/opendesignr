import { resolve, sep as pathSep } from "node:path";
import { parseLoc } from "../source/loc.js";

export interface SourceTarget {
  abs: string;
  rel: string;
}

// In cloud, the hub proxies projects at `/_bw/projects/<id>/...` and the
// response rewriter changes <script src="boards/foo.jsx"> to absolute
// `/_bw/projects/<id>/boards/foo.jsx` so iframes resolve correctly behind
// the proxy. bw-runtime stamps `data-bw-loc` with the script's fetch URL,
// so locs come back carrying that prefix. The dev server's cwd IS the
// project root, so the prefix must be stripped before joining.
const HUB_PREFIX = /^_bw\/projects\/[^/]+\/(.+)$/;

function stripHubPrefix(file: string): string {
  const m = file.match(HUB_PREFIX);
  return m ? m[1]! : file;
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
      const file = stripHubPrefix(parsed.file);
      const candAbs = resolve(projectRoot, file);
      const rootAbs = resolve(projectRoot);
      if (candAbs === rootAbs || candAbs.startsWith(rootAbs + pathSep)) {
        return { abs: candAbs, rel: file };
      }
    }
  }
  return { abs: boardAbs, rel: boardEntryRel };
}
