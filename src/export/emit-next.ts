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
 * Emit a full Next.js App Router starter. `pnpm install && pnpm dev` opens
 * the board at http://localhost:3000.
 *
 * Layout:
 *   next/
 *     package.json
 *     tsconfig.json
 *     next.config.mjs
 *     next-env.d.ts
 *     app/
 *       layout.tsx
 *       page.tsx                 — renders <Board />
 *       globals.css
 *     boards/<Board>.tsx         — the exported board (client component)
 *     components/                — unwrapped primitives
 *     tokens.ts                  — exported tokens
 *     public/boards/assets/      — static assets
 *     README.md
 */
export async function emitNext(ctx: EmitterContext): Promise<ExportArtifact[]> {
  const { cwd, outDir, ir, board, responsive } = ctx;
  const root = resolve(outDir, "next");
  const appDir = resolve(root, "app");
  const compsDir = resolve(root, "components");
  const boardsDir = resolve(root, "boards");
  await mkdir(appDir, { recursive: true });
  await mkdir(compsDir, { recursive: true });
  await mkdir(boardsDir, { recursive: true });

  const boardName = toPascalCase(board.name);
  const responsiveScale = responsive === "scale";

  // Board — needs the "use client" pragma because boardwright boards use
  // inline style + event handlers that React Server Components can't execute.
  const rewritten = rewriteBoardSource(ir.source.jsxRaw, {
    functionName: boardName,
    componentsImport: "../components/index.js",
    tokensImport: "../tokens.js",
  });
  const boardSrc = `"use client";\n${rewritten.source}`;
  await writeFile(resolve(boardsDir, `${boardName}.tsx`), boardSrc, "utf-8");

  // Components
  const { files, exportedNames } = rewriteComponentFiles(ir.components, {
    tokensImport: "../tokens.js",
  });
  for (const [name, src] of Object.entries(files)) {
    await writeFile(resolve(compsDir, name), `"use client";\n${src}`, "utf-8");
  }
  const barrel = exportedNames.length > 0
    ? exportedNames.map((n) => `export { ${n} } from "./${guessFileForName(n, files)}";`).join("\n") + "\n"
    : "export {};\n";
  await writeFile(resolve(compsDir, "index.ts"), barrel, "utf-8");

  // Tokens
  const tokensTs = `export const TOKENS = ${JSON.stringify(ir.tokens.flatMap ?? {}, null, 2)} as const;\n`;
  await writeFile(resolve(root, "tokens.ts"), tokensTs, "utf-8");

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
    JSON.stringify(nextManifest(board.name), null, 2) + "\n",
    "utf-8",
  );
  await writeFile(resolve(root, "tsconfig.json"), NEXT_TSCONFIG, "utf-8");
  await writeFile(resolve(root, "next.config.mjs"), NEXT_CONFIG, "utf-8");
  await writeFile(resolve(root, "next-env.d.ts"), NEXT_ENV_DTS, "utf-8");

  if (responsiveScale) {
    await writeFile(
      resolve(compsDir, "BoardwrightStage.tsx"),
      buildStageReactComponent("next"),
      "utf-8",
    );
  }

  // app/ files
  await writeFile(resolve(appDir, "layout.tsx"), nextLayoutTsx(board.name), "utf-8");
  await writeFile(
    resolve(appDir, "page.tsx"),
    nextPageTsx(boardName, board.width, board.height, responsiveScale),
    "utf-8",
  );
  const bodyBg = extractBoardBodyBg(ir);
  await writeFile(resolve(appDir, "globals.css"), buildNextGlobalsCss(bodyBg), "utf-8");

  await writeFile(resolve(root, "README.md"), nextReadme(board.name, boardName, responsiveScale), "utf-8");
  await writeFile(resolve(root, ".gitignore"), NEXT_GITIGNORE, "utf-8");

  return [
    {
      format: "next",
      path: root,
      summary: `Next.js 15 App Router starter (runnable — \`pnpm install && pnpm dev\`)${responsiveScale ? ", scale-to-fit wrapper" : ""}`,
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

function nextManifest(boardSlug: string): Record<string, unknown> {
  return {
    name: boardSlug,
    private: true,
    version: "0.0.0",
    scripts: {
      dev: "next dev",
      build: "next build",
      start: "next start",
      lint: "next lint",
    },
    dependencies: {
      next: "^15.0.0",
      react: "^18.3.1",
      "react-dom": "^18.3.1",
    },
    devDependencies: {
      "@types/node": "^22.10.0",
      "@types/react": "^18.3.12",
      "@types/react-dom": "^18.3.1",
      typescript: "^5.7.2",
    },
  };
}

const NEXT_TSCONFIG = `{
  "compilerOptions": {
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
`;

const NEXT_CONFIG = `/** @type {import('next').NextConfig} */
const nextConfig = {};
export default nextConfig;
`;

const NEXT_ENV_DTS = `/// <reference types="next" />
/// <reference types="next/image-types/global" />
`;

function nextLayoutTsx(boardSlug: string): string {
  return `import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "${boardSlug}",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
`;
}

function nextPageTsx(
  boardFn: string,
  width: number,
  height: number,
  responsiveScale: boolean,
): string {
  if (!responsiveScale) {
    // Horizontal centering so wider-than-authored viewports don't show an
    // empty stripe on the right. Narrower viewports overflow (expected —
    // use --responsive=scale or =breakpoints for those).
    return `import ${boardFn} from "../boards/${boardFn}";

export default function Page() {
  return (
    <div style={{ display: "flex", justifyContent: "center", minHeight: "100vh" }}>
      <${boardFn} />
    </div>
  );
}
`;
  }
  return `import ${boardFn} from "../boards/${boardFn}";
import BoardwrightStage from "../components/BoardwrightStage";

export default function Page() {
  return (
    <BoardwrightStage width={${width}} height={${height}}>
      <${boardFn} />
    </BoardwrightStage>
  );
}
`;
}

function buildNextGlobalsCss(bodyBg: string | null): string {
  const bgLine = bodyBg ? `html, body { background: ${bodyBg}; }\n` : "";
  return `* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: -apple-system, "SF Pro Text", Inter, sans-serif; }
${bgLine}`;
}

function nextReadme(boardSlug: string, boardFn: string, responsiveScale: boolean): string {
  const responsiveNote = responsiveScale
    ? `

## Responsive (scale-to-fit)

Generated with \`--responsive=scale\`. The board is wrapped in
\`<BoardwrightStage>\` (a client component under \`components/\`) that applies
\`transform: scale(min(1, vw/width))\` so the design shrinks proportionally on
narrower viewports. Text, hit targets, and images all scale together — not a
true responsive layout. For per-breakpoint tweaks, drop the wrapper and
restructure manually, or re-author with real breakpoints (Phase B).
`
    : "";
  return `# ${boardSlug}

Next.js 15 App Router starter generated by \`boardwright export\`.${responsiveNote}

## Run

\`\`\`sh
pnpm install    # or npm / yarn / bun
pnpm dev
\`\`\`

Open http://localhost:3000.

## Layout

\`\`\`
app/
  layout.tsx           — root shell
  page.tsx             — renders <${boardFn} />
  globals.css          — reset
boards/${boardFn}.tsx  — the exported board (client component)
components/            — unwrapped primitives
tokens.ts              — design tokens as a \`const\`
public/boards/assets/  — static assets
\`\`\`

## "use client" note

Boardwright boards lean on inline \`style={{…}}\` objects + inline event
handlers — these don't serialize across the React Server Components boundary,
so the board and its components are marked \`"use client"\`. If you want to
move pieces back to the server, extract pure-JSX fragments without handlers
first.

## What was converted

- \`window.TOKENS\` → \`export const TOKENS\` in \`tokens.ts\`.
- \`const { Box, Text } = window;\` → \`import { Box, Text } from "../components";\`.
- Each \`window.Name = Name\` becomes \`export function Name(…)\`.
- IIFE-wrapped primitives (e.g. stock \`Icon\`) are left in place — open the
  file and lift the function if you need to export it.
`;
}

const NEXT_GITIGNORE = `node_modules
.next
out
.DS_Store
.vscode
.idea
`;
