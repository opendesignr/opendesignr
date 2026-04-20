import { resolve } from "node:path";
import { mkdir, writeFile, cp } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import type { EmitterContext, ExportArtifact } from "./pipeline.js";
import {
  rewriteBoardSource,
  rewriteComponentFiles,
} from "./transform/unwindow.js";
import { buildStageReactComponent } from "./responsive.js";
import { extractBoardBodyBg } from "./ir.js";

/**
 * Emit a full Vite + React starter. Unlike `emit-react` which produces loose
 * files, this one emits a runnable project: `pnpm install && pnpm dev` opens
 * the board in a browser.
 *
 * Layout:
 *   vite/
 *     package.json
 *     tsconfig.json
 *     vite.config.ts
 *     index.html
 *     src/
 *       main.tsx
 *       App.tsx
 *       boards/<Board>.tsx
 *       components/{index.ts, primitives.tsx, …}
 *       tokens.ts
 *       styles.css
 *     public/boards/assets/   (copied from canvas if present)
 *     README.md
 */
export async function emitVite(ctx: EmitterContext): Promise<ExportArtifact[]> {
  const { cwd, outDir, ir, board, responsive } = ctx;
  const root = resolve(outDir, "vite");
  const srcDir = resolve(root, "src");
  const compsDir = resolve(srcDir, "components");
  const boardsDir = resolve(srcDir, "boards");
  await mkdir(compsDir, { recursive: true });
  await mkdir(boardsDir, { recursive: true });

  const boardName = toPascalCase(board.name);
  const responsiveScale = responsive === "scale";

  // Board — lives under src/boards/
  const rewritten = rewriteBoardSource(ir.source.jsxRaw, {
    functionName: boardName,
    componentsImport: "../components/index.js",
    tokensImport: "../tokens.js",
  });
  await writeFile(resolve(boardsDir, `${boardName}.tsx`), rewritten.source, "utf-8");

  // Components — shared between boards
  const { files, exportedNames } = rewriteComponentFiles(ir.components, {
    tokensImport: "../tokens.js",
  });
  for (const [name, src] of Object.entries(files)) {
    await writeFile(resolve(compsDir, name), src, "utf-8");
  }
  const barrel = exportedNames.length > 0
    ? exportedNames.map((n) => `export { ${n} } from "./${guessFileForName(n, files)}";`).join("\n") + "\n"
    : "export {};\n";
  await writeFile(resolve(compsDir, "index.ts"), barrel, "utf-8");

  // Tokens
  const tokensTs = `export const TOKENS = ${JSON.stringify(ir.tokens.flatMap ?? {}, null, 2)} as const;\n`;
  await writeFile(resolve(srcDir, "tokens.ts"), tokensTs, "utf-8");

  // Static assets
  const assetsSrc = resolve(cwd, "boards/assets");
  if (existsSync(assetsSrc) && statSync(assetsSrc).isDirectory()) {
    const publicAssetsDst = resolve(root, "public/boards/assets");
    await mkdir(resolve(root, "public/boards"), { recursive: true });
    await cp(assetsSrc, publicAssetsDst, { recursive: true });
  }

  // Project files
  await writeFile(
    resolve(root, "package.json"),
    JSON.stringify(viteManifest(board.name), null, 2) + "\n",
    "utf-8",
  );
  await writeFile(resolve(root, "tsconfig.json"), VITE_TSCONFIG, "utf-8");
  await writeFile(resolve(root, "tsconfig.node.json"), VITE_TSCONFIG_NODE, "utf-8");
  await writeFile(resolve(root, "vite.config.ts"), VITE_CONFIG, "utf-8");
  await writeFile(resolve(root, "index.html"), viteIndexHtml(board.name), "utf-8");
  await writeFile(resolve(srcDir, "main.tsx"), VITE_MAIN_TSX, "utf-8");
  await writeFile(
    resolve(srcDir, "App.tsx"),
    viteAppTsx(boardName, board.width, board.height, responsiveScale),
    "utf-8",
  );
  if (responsiveScale) {
    await writeFile(
      resolve(srcDir, "BoardwrightStage.tsx"),
      buildStageReactComponent("vite"),
      "utf-8",
    );
  }
  const bodyBg = extractBoardBodyBg(ir);
  await writeFile(resolve(srcDir, "styles.css"), buildViteStylesCss(bodyBg), "utf-8");
  await writeFile(resolve(root, "README.md"), viteReadme(board.name, boardName, responsiveScale), "utf-8");
  await writeFile(resolve(root, ".gitignore"), VITE_GITIGNORE, "utf-8");

  return [
    {
      format: "vite",
      path: root,
      summary: `Vite + React starter (runnable — \`pnpm install && pnpm dev\`)${responsiveScale ? ", scale-to-fit wrapper" : ""}`,
    },
  ];
}

function guessFileForName(name: string, files: Record<string, string>): string {
  for (const [fname, src] of Object.entries(files)) {
    const re = new RegExp(`export\\s+function\\s+${escapeRe(name)}\\b`);
    if (re.test(src)) return fname.replace(/\.tsx$/, ".js");
  }
  return "primitives.js";
}
function escapeRe(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function toPascalCase(slug: string): string {
  return slug.split(/[-_\s]+/).filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join("") || "Board";
}

function viteManifest(boardSlug: string): Record<string, unknown> {
  return {
    name: boardSlug,
    private: true,
    version: "0.0.0",
    type: "module",
    scripts: {
      dev: "vite",
      build: "tsc -b && vite build",
      preview: "vite preview",
    },
    dependencies: {
      react: "^18.3.1",
      "react-dom": "^18.3.1",
    },
    devDependencies: {
      "@types/react": "^18.3.12",
      "@types/react-dom": "^18.3.1",
      "@vitejs/plugin-react": "^4.3.3",
      typescript: "^5.7.2",
      vite: "^5.4.11",
    },
  };
}

const VITE_TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "allowImportingTsExtensions": true
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
`;

const VITE_TSCONFIG_NODE = `{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "allowSyntheticDefaultImports": true
  },
  "include": ["vite.config.ts"]
}
`;

const VITE_CONFIG = `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
});
`;

function viteIndexHtml(name: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(name)}</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
}

const VITE_MAIN_TSX = `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.js";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
`;

function viteAppTsx(
  boardFn: string,
  width: number,
  height: number,
  responsiveScale: boolean,
): string {
  if (!responsiveScale) {
    // Center the board horizontally so wider-than-authored viewports don't
    // show an empty stripe on the right. Narrower viewports overflow to the
    // right (expected — use --responsive=scale or =breakpoints for those).
    return `import ${boardFn} from "./boards/${boardFn}.js";

export default function App() {
  return (
    <div style={{ display: "flex", justifyContent: "center", minHeight: "100vh" }}>
      <${boardFn} />
    </div>
  );
}
`;
  }
  return `import ${boardFn} from "./boards/${boardFn}.js";
import BoardwrightStage from "./BoardwrightStage.js";

export default function App() {
  return (
    <BoardwrightStage width={${width}} height={${height}}>
      <${boardFn} />
    </BoardwrightStage>
  );
}
`;
}

function buildViteStylesCss(bodyBg: string | null): string {
  const bgLine = bodyBg ? `html, body { background: ${bodyBg}; }\n` : "";
  return `:root { color-scheme: light; }
* { box-sizing: border-box; }
html, body, #root { margin: 0; padding: 0; }
body { font-family: -apple-system, "SF Pro Text", Inter, sans-serif; }
${bgLine}`;
}

function viteReadme(boardSlug: string, boardFn: string, responsiveScale: boolean): string {
  const responsiveSection = responsiveScale
    ? `

## Responsive (scale-to-fit)

This export was generated with \`--responsive=scale\`. The board is wrapped
in \`<BoardwrightStage>\` which applies \`transform: scale(min(1, vw/width))\`
so the whole ${""}design shrinks proportionally on narrower viewports. **Text, hit
targets, and images all scale together** — this is a visual-shrink, not a true
responsive layout. For per-breakpoint tweaks, re-author with actual breakpoints
(Phase B) or drop \`BoardwrightStage\` from \`App.tsx\` and restructure manually.
`
    : "";
  const stageLine = responsiveScale
    ? `  BoardwrightStage.tsx   — responsive scale-to-fit wrapper
  `
    : "  ";
  return `# ${boardSlug}

Vite + React starter generated by \`boardwright export\`.

## Run

\`\`\`sh
pnpm install    # or npm / yarn / bun
pnpm dev
\`\`\`

Open http://localhost:5173.

## Layout

\`\`\`
src/
  main.tsx               — entry point, mounts <App />
  App.tsx                — renders <${boardFn} />
${stageLine}boards/${boardFn}.tsx  — the exported board
  components/            — primitives (Box, Text, Card, Stack, Button, …)
  tokens.ts              — design tokens as a \`const\`
  styles.css             — globals reset
public/boards/assets/    — static assets referenced by the board
\`\`\`${responsiveSection}

## What was converted

- Boardwright's zero-build \`window.*\` plumbing is unwrapped to real imports.
- \`window.TOKENS\` becomes \`export const TOKENS\` in \`src/tokens.ts\`.
- Each primitive becomes an \`export function\` in \`src/components/\`.
- The board itself is a default-exported React component.

Note: IIFE-wrapped primitives (e.g. the stock \`Icon\`) do not export cleanly
via this automatic path — open the file and lift the function to module
scope if you need it.
`;
}

const VITE_GITIGNORE = `node_modules
dist
.DS_Store
.vscode
.idea
`;

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
