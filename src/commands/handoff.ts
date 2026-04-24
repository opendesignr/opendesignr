import { resolve, relative } from "node:path";
import { cp, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { loadConfig, findBoard, type BoardConfig } from "../config.js";
import { startDevServer } from "../server/dev-server.js";
import { createCapturer } from "../render/capture.js";

export interface HandoffOptions {
  board: string;
  out?: string;
  scale: number;
  port: number;
  target?: string;
}

export async function runHandoff(opts: HandoffOptions): Promise<void> {
  const cwd = process.cwd();
  const cfg = await loadConfig(cwd);
  const board = findBoard(cfg, opts.board);
  if (!board) {
    throw new Error(`board "${opts.board}" not found`);
  }

  const outRoot = resolve(cwd, opts.out ?? "./out/handoff");
  const bundleDir = resolve(outRoot, opts.board);
  await mkdir(bundleDir, { recursive: true });

  const entryAbs = resolve(cwd, board.entry);
  if (!existsSync(entryAbs)) {
    throw new Error(`board entry ${board.entry} not found on disk`);
  }
  const boardSrc = await readFile(entryAbs, "utf-8");
  const boardDst = resolve(bundleDir, "board.jsx");
  await writeFile(boardDst, boardSrc, "utf-8");

  const tokensSrc = resolve(cwd, "tokens.js");
  const copiedTokens = existsSync(tokensSrc);
  if (copiedTokens) {
    await cp(tokensSrc, resolve(bundleDir, "tokens.js"));
  }

  const componentsSrc = resolve(cwd, "components");
  const copiedComponents = existsSync(componentsSrc);
  if (copiedComponents) {
    await cp(componentsSrc, resolve(bundleDir, "components"), {
      recursive: true,
    });
  }

  const server = await startDevServer({
    cwd,
    port: opts.port,
    host: "localhost",
  });
  console.log(`\u001b[36m\u25b6\u001b[0m Transient server: ${server.url}`);
  console.log(`\u001b[36m\u25b6\u001b[0m Launching chromium...`);
  const capturer = await createCapturer();
  let pngFile: string;
  try {
    const result = await capturer.capture({
      serverUrl: server.url,
      board,
      outDir: bundleDir,
      scale: opts.scale,
    });
    pngFile = result.file;
  } finally {
    await capturer.close();
    await server.close();
  }
  const renamedPng = resolve(bundleDir, "render.png");
  if (pngFile !== renamedPng) {
    await rename(pngFile, renamedPng);
  }

  const md = buildBundleMd({
    board,
    target: opts.target,
    hasTokens: copiedTokens,
    hasComponents: copiedComponents,
    bundleRel: relative(cwd, bundleDir),
  });
  await writeFile(resolve(bundleDir, "bundle.md"), md, "utf-8");

  console.log(
    `\u001b[32m\u2713\u001b[0m handoff bundle ready at ${relative(cwd, bundleDir)}/`,
  );
}

function buildBundleMd(args: {
  board: BoardConfig;
  target?: string;
  hasTokens: boolean;
  hasComponents: boolean;
  bundleRel: string;
}): string {
  const { board, target, hasTokens, hasComponents, bundleRel } = args;
  const targetLine = target
    ? target
    : "production component (describe the target file/framework when prompting)";
  const fileList = ["- `board.jsx` — JSX source (uses `window.*` primitives + `window.TOKENS`)."];
  if (hasTokens) {
    fileList.push("- `tokens.js` — design tokens snapshot (colors, type, spacing).");
  }
  if (hasComponents) {
    fileList.push("- `components/` — shared JSX primitives the board depends on.");
  }
  fileList.push("- `render.png` — target visual (pixel-true render).");

  const prompt = [
    "Port the design in @" + bundleRel + "/board.jsx to <TARGET_FILE>.",
    "Match the visual in @" + bundleRel + "/render.png exactly.",
    hasTokens
      ? "Use the values in @" + bundleRel + "/tokens.js as the source of truth for colors, typography, and spacing — map each `T.color.*` / `T.space[*]` / `T.font.*` reference to the equivalent token in the target codebase."
      : "Map any hardcoded values to the target codebase's design tokens if they exist.",
    hasComponents
      ? "The board uses primitives exposed on `window.*` (see `components/`). Translate each to the target framework's native component (e.g. SwiftUI `VStack`/`Text`, Tailwind `div`, etc.)."
      : "Translate any `window.*` primitives to the target framework's native components.",
    "Do not introduce boardwright as a runtime dependency — this bundle is a spec, not code to import.",
  ].join("\n");

  return `# Handoff: ${board.name}

**Size:** ${board.width}×${board.height}
**Target:** ${targetLine}

## Preview

![render](./render.png)

## Files

${fileList.join("\n")}

## Prompt template

Paste this into Claude Code after opening the target project:

\`\`\`
${prompt}
\`\`\`
`;
}
