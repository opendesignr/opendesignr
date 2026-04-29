import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import type { BoardwrightConfig, BoardConfig, VideoConfig } from "../config.js";
import { findConfigPath, loadConfig } from "../config.js";

/** Default config filename for newly scaffolded canvases. Existing canvases
 * may still use `boardwright.config.js` — see findConfigPath() in src/config.ts
 * for read resolution; writeConfig() honors whichever file already exists. */
export const CONFIG_FILENAME = "opendesignr.config.js";

export const KEBAB_NAME_RE = /^[a-z][a-z0-9-]*$/;

export function validateBoardName(name: string): void {
  if (!KEBAB_NAME_RE.test(name)) {
    throw new Error(
      `invalid board name "${name}" — must be lowercase kebab-case (e.g. "my-board-2")`,
    );
  }
}

export function toPascalCase(kebab: string): string {
  return kebab
    .split(/[-_]/)
    .filter((s) => s.length > 0)
    .map((s) => s[0]!.toUpperCase() + s.slice(1))
    .join("");
}

export function boardEntryPath(name: string): string {
  return `boards/${name}.jsx`;
}

export function blankBoardTemplate(name: string, w: number, h: number): string {
  const pascal = toPascalCase(name);
  return `// Board: ${name}
const { Box } = window;
const T = window.TOKENS;

// Optional: expose live controls in the overview side panel.
// Uncomment and tweak — values flow into window.BOARD_PARAMS.
// window.BOARD_CONTROLS = {
//   padding: { label: "Padding", type: "range", min: 0, max: 64, step: 2, default: 16 },
//   bg: { label: "Background", type: "color", default: T.color.cream },
// };
// const P = window.BOARD_PARAMS || {};

function ${pascal}() {
  return <Box width={${w}} height={${h}} bg={T.color.cream} />;
}

ReactDOM.createRoot(document.getElementById("root")).render(<${pascal} />);
`;
}

export function rewriteFunctionName(
  src: string,
  oldPascal: string,
  newPascal: string,
): { updated: string; changed: boolean } {
  if (oldPascal === newPascal) return { updated: src, changed: false };
  let changed = false;
  // `function OldName(` at a word boundary
  let updated = src.replace(
    new RegExp(`\\bfunction\\s+${oldPascal}\\s*\\(`, "g"),
    (match) => {
      changed = true;
      return match.replace(oldPascal, newPascal);
    },
  );
  // `<OldName` followed by space, `/`, or `>` (JSX open/self-close tag)
  updated = updated.replace(
    new RegExp(`<${oldPascal}(\\s|/|>)`, "g"),
    (_m, tail: string) => {
      changed = true;
      return `<${newPascal}${tail}`;
    },
  );
  // `</OldName>` close tag
  updated = updated.replace(
    new RegExp(`</${oldPascal}>`, "g"),
    () => {
      changed = true;
      return `</${newPascal}>`;
    },
  );
  return { updated, changed };
}

export function serializeConfig(cfg: BoardwrightConfig): string {
  const lines: string[] = [];
  lines.push("/** @type {import('opendesignr').BoardwrightConfig} */");
  lines.push("export default {");
  lines.push("  boards: [");
  for (const b of cfg.boards) {
    lines.push("    {");
    lines.push(`      name: ${JSON.stringify(b.name)},`);
    lines.push(`      entry: ${JSON.stringify(b.entry)},`);
    lines.push(`      width: ${b.width},`);
    lines.push(`      height: ${b.height},`);
    if (typeof b.scale === "number") {
      lines.push(`      scale: ${b.scale},`);
    }
    if (Array.isArray(b.breakpoints) && b.breakpoints.length > 0) {
      lines.push(`      breakpoints: [`);
      for (const bp of b.breakpoints) {
        const heightPart = typeof bp.height === "number" ? `, height: ${bp.height}` : "";
        lines.push(`        { label: ${JSON.stringify(bp.label)}, width: ${bp.width}${heightPart} },`);
      }
      lines.push(`      ],`);
    }
    lines.push("    },");
  }
  lines.push("  ],");

  const videos: VideoConfig[] = cfg.videos ?? [];
  if (videos.length > 0) {
    lines.push("  videos: [");
    for (const v of videos) {
      lines.push("    {");
      lines.push(`      name: ${JSON.stringify(v.name)},`);
      lines.push(`      entry: ${JSON.stringify(v.entry)},`);
      lines.push(`      width: ${v.width},`);
      lines.push(`      height: ${v.height},`);
      lines.push(`      duration: ${v.duration},`);
      if (typeof v.fps === "number") {
        lines.push(`      fps: ${v.fps},`);
      }
      const scenes = v.scenes ?? [];
      if (scenes.length > 0) {
        lines.push(`      scenes: [`);
        for (const s of scenes) {
          const startPart = typeof s.start === "number" ? `, start: ${s.start}` : "";
          const endPart = typeof s.end === "number" ? `, end: ${s.end}` : "";
          lines.push(`        { name: ${JSON.stringify(s.name)}, entry: ${JSON.stringify(s.entry)}${startPart}${endPart} },`);
        }
        lines.push(`      ],`);
      }
      lines.push("    },");
    }
    lines.push("  ],");
  } else {
    lines.push("  videos: [],");
  }

  const server = cfg.server ?? {};
  lines.push("  server: {");
  if (typeof server.port === "number") lines.push(`    port: ${server.port},`);
  if (typeof server.host === "string") lines.push(`    host: ${JSON.stringify(server.host)},`);
  lines.push("  },");

  const render = cfg.render ?? {};
  lines.push("  render: {");
  if (typeof render.defaultScale === "number") lines.push(`    defaultScale: ${render.defaultScale},`);
  if (typeof render.out === "string") lines.push(`    out: ${JSON.stringify(render.out)},`);
  lines.push("  },");

  lines.push("};");
  return lines.join("\n") + "\n";
}

export async function writeConfig(cwd: string, cfg: BoardwrightConfig): Promise<void> {
  // Honor an existing legacy boardwright.config.js if the canvas was scaffolded
  // before the rename — overwriting under a new filename would leave the old
  // file as a stale orphan.
  const path = findConfigPath(cwd) ?? resolve(cwd, CONFIG_FILENAME);
  await writeFile(path, serializeConfig(cfg), "utf-8");
}

export async function readConfig(cwd: string): Promise<BoardwrightConfig> {
  return loadConfig(cwd);
}

export function findBoardOrThrow(cfg: BoardwrightConfig, name: string): BoardConfig {
  const b = cfg.boards.find((x) => x.name === name);
  if (!b) throw new Error(`board "${name}" not found`);
  return b;
}

export function assertNoBoard(cfg: BoardwrightConfig, name: string): void {
  if (cfg.boards.some((b) => b.name === name)) {
    throw new Error(`board "${name}" already exists`);
  }
}

export function ok(msg: string): void {
  console.log(`\u001b[32m\u2713\u001b[0m ${msg}`);
}

export function note(msg: string): void {
  console.error(`\u001b[90m· ${msg}\u001b[0m`);
}
