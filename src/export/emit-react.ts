import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import type { EmitterContext, ExportArtifact } from "./pipeline.js";
import {
  rewriteBoardSource,
  rewriteComponentFiles,
} from "./transform/unwindow.js";
import {
  buildFlatReactTailwind,
  buildFlatReactCssModules,
} from "./flat-react.js";
import { buildStageReactComponent } from "./responsive.js";

/**
 * Emit a clean React package from the BoardIR.
 *
 * Phase-1 support: `inline` style (the default). The board's inline
 * `style={{...}}` usage is preserved verbatim; only `window.*` plumbing is
 * rewritten to ES imports.
 *
 * Other `--react-style` modes (css-modules, tailwind, styled) are accepted
 * but currently degrade to `inline` with a note in README.md. This keeps
 * the CLI surface stable while the dedicated style-extractors land in a
 * follow-up.
 */
export async function emitReact(ctx: EmitterContext): Promise<ExportArtifact[]> {
  const { outDir, ir, reactStyle, responsive } = ctx;
  const reactDir = resolve(outDir, "react");
  const componentsDir = resolve(reactDir, "components");
  await mkdir(componentsDir, { recursive: true });
  const responsiveScale = responsive === "scale";

  // Board
  const boardFunctionName = toPascalCase(ir.meta.name);
  const board = rewriteBoardSource(ir.source.jsxRaw, {
    functionName: boardFunctionName,
    componentsImport: "./components/index.js",
    tokensImport: "./tokens.js",
  });
  await writeFile(
    resolve(reactDir, `${boardFunctionName}.tsx`),
    board.source,
    "utf-8",
  );

  // Components
  const { files, exportedNames } = rewriteComponentFiles(ir.components, {
    tokensImport: "../tokens.js",
  });
  for (const [name, src] of Object.entries(files)) {
    await writeFile(resolve(componentsDir, name), src, "utf-8");
  }

  // Components barrel
  const barrel = exportedNames
    .map((n) => `export { ${n} } from "./${guessFileForName(n, files)}";`)
    .join("\n") + (exportedNames.length ? "\n" : "");
  await writeFile(resolve(componentsDir, "index.ts"), barrel, "utf-8");

  // Tokens
  const tokensTs = ir.tokens.flatMap
    ? `export const TOKENS = ${JSON.stringify(ir.tokens.flatMap, null, 2)} as const;\n`
    : `export const TOKENS = {} as const;\n`;
  // Prefer deriving from the original tokens.js so non-JSON values (rare)
  // survive; fall back to the flat map we already have.
  try {
    // No-op: we don't have access to tokens.js text here. Use the map.
  } catch { /* ignore */ }
  await writeFile(resolve(reactDir, "tokens.ts"), tokensTs, "utf-8");

  // Optional flat variants derived from IR.dom (not source JSX).
  // These lose the component structure but give users Tailwind / CSS-modules
  // output without touching the inline files.
  const flatFiles: string[] = [];
  if (reactStyle === "tailwind") {
    const flat = buildFlatReactTailwind(ir.dom, `${boardFunctionName}Flat`, ir.tokens.flatMap);
    await writeFile(resolve(reactDir, `${boardFunctionName}.flat.tsx`), flat.tsx, "utf-8");
    await writeFile(resolve(reactDir, "tailwind.config.js"), flat.tailwindConfig, "utf-8");
    await writeFile(resolve(reactDir, "postcss.config.js"), flat.postcssConfig, "utf-8");
    await writeFile(resolve(reactDir, "index.css"), flat.indexCss, "utf-8");
    flatFiles.push(
      `${boardFunctionName}.flat.tsx`,
      "tailwind.config.js",
      "postcss.config.js",
      "index.css",
    );
  } else if (reactStyle === "css-modules") {
    const flat = buildFlatReactCssModules(ir.dom, `${boardFunctionName}Flat`);
    await writeFile(resolve(reactDir, `${boardFunctionName}Flat.tsx`), flat.tsx, "utf-8");
    await writeFile(resolve(reactDir, `${boardFunctionName}Flat.module.css`), flat.css, "utf-8");
    flatFiles.push(`${boardFunctionName}Flat.tsx`, `${boardFunctionName}Flat.module.css`);
  }

  // Opt-in scale-to-fit wrapper. Unlike the Vite/Next emitters which wrap the
  // App/page automatically, here we just drop the component alongside the
  // board — users compose it into their own host project.
  if (responsiveScale) {
    await writeFile(
      resolve(reactDir, "BoardwrightStage.tsx"),
      buildStageReactComponent("vite"),
      "utf-8",
    );
  }

  // README
  const readme = buildReadme({
    boardFunctionName,
    reactStyle: reactStyle ?? "inline",
    flatFiles,
    responsiveScale,
    boardWidth: ir.meta.width,
    boardHeight: ir.meta.height,
  });
  await writeFile(resolve(reactDir, "README.md"), readme, "utf-8");

  const styleSummary = reactStyle === "tailwind" || reactStyle === "css-modules"
    ? `inline + ${reactStyle} flat variant`
    : "inline";
  return [
    {
      format: "react",
      path: reactDir,
      summary: `clean React (${exportedNames.length} primitive(s), style: ${styleSummary})`,
    },
  ];
}

function buildReadme(args: {
  boardFunctionName: string;
  reactStyle: string;
  flatFiles: string[];
  responsiveScale: boolean;
  boardWidth: number;
  boardHeight: number;
}): string {
  const { boardFunctionName, reactStyle, flatFiles, responsiveScale, boardWidth, boardHeight } = args;
  const styleLabel = reactStyle === "inline"
    ? "inline"
    : reactStyle === "tailwind"
      ? "inline + Tailwind flat variant"
      : reactStyle === "css-modules"
        ? "inline + CSS modules flat variant"
        : `${reactStyle} (falls back to inline in this release)`;

  const flatSection = flatFiles.length === 0 ? "" : `

## Flat variant

A second, flat-structure version of the board is emitted alongside the
structured inline output:

\`\`\`
${flatFiles.map((f) => `${f}`).join("\n")}
\`\`\`

The flat variant is derived from the rendered DOM — not from the source JSX —
so it loses the \`<Box>\` / \`<Text>\` / etc. component structure but gives you
clean ${reactStyle === "tailwind" ? "Tailwind utility classes (arbitrary values) plus a \`tailwind.config.js\` mapping the project's tokens" : "CSS module classes deduplicated per unique style set"}. Pick whichever matches your target codebase — you can
also mix (keep the structured one, cherry-pick styles from the flat one).`;

  const stageFileLine = responsiveScale
    ? `BoardwrightStage.tsx          — responsive scale-to-fit wrapper (opt-in)\n`
    : "";
  const stageUsage = responsiveScale
    ? `

### Responsive (scale-to-fit)

This export includes \`BoardwrightStage\` — wrap the board in it to get the
same proportional shrink that the Vite/Next exports use. The board was
authored at **${boardWidth}×${boardHeight}**; the wrapper takes those as
props.

\`\`\`tsx
import ${boardFunctionName} from "./${boardFunctionName}";
import BoardwrightStage from "./BoardwrightStage";

export default function Page() {
  return (
    <BoardwrightStage width={${boardWidth}} height={${boardHeight}}>
      <${boardFunctionName} />
    </BoardwrightStage>
  );
}
\`\`\`

The wrapper uses \`useState\`/\`useEffect\`; in a Next.js App Router project
mark the parent page with \`"use client"\` (or move the wrapper into its own
client component).`
    : "";
  return `# ${boardFunctionName}

Generated by \`boardwright export\` from a Boardwright canvas.

Style mode: **${styleLabel}**

## Structure

\`\`\`
${boardFunctionName}.tsx      — default-exported React component (inline styles)
${stageFileLine}tokens.ts                     — design tokens (was window.TOKENS)
components/
  index.ts                    — barrel
  primitives.tsx              — Box, Card, Text, etc.
\`\`\`
${flatSection}

## Usage

\`\`\`tsx
import ${boardFunctionName} from "./${boardFunctionName}";

export default function Page() {
  return <${boardFunctionName} />;
}
\`\`\`${stageUsage}

## Caveats

- Requires React 18+. Types: \`@types/react\` for TSX.
- Tokens are typed as a \`const\` — access via \`T.color.brand\`, etc.
- IIFE-wrapped primitives (e.g. the stock \`Icon\`) do not export cleanly; open
  the file and lift the function to module scope if you need it.
`;
}

function guessFileForName(name: string, files: Record<string, string>): string {
  // Exported name might be in any file; find it by searching the source.
  for (const [fname, src] of Object.entries(files)) {
    const re = new RegExp(`export\\s+function\\s+${escape(name)}\\b`);
    if (re.test(src)) return fname.replace(/\.tsx$/, ".js");
  }
  // Fallback to primitives.js (the canonical location in the template).
  return "primitives.js";
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toPascalCase(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join("") || "Board";
}
