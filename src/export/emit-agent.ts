import { createWriteStream, existsSync, statSync } from "node:fs";
import { writeFile, rename } from "node:fs/promises";
import { resolve, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import archiver from "archiver";
import { createCapturer } from "../render/capture.js";
import type { BoardIR } from "./ir.js";
import type { ExportArtifact, EmitterContext } from "./pipeline.js";

/**
 * Emit an "AI agent bundle" — a ZIP a third-party Claude Code / Cursor /
 * Windsurf session can pick up to resume work. Contains:
 *
 *   EXPORT.md                                    — prompt + context
 *   render.png                                   — pixel-true render
 *   ir.json                                      — full BoardIR
 *   boards/, components/, tokens/, tokens.js,
 *   opendesignr.config.js (or boardwright.config.js for legacy canvases),
 *   design-systems/                              — raw canvas snapshot
 *   .claude/skills/opendesignr-export-consumer/SKILL.md
 *                                                — resume-in-any-target skill
 */
export async function emitAgent(ctx: EmitterContext): Promise<ExportArtifact[]> {
  const { cwd, board, outDir, ir, serverUrl, target } = ctx;

  // Render the board to PNG for a pixel-true visual reference.
  const capturer = await createCapturer();
  let pngFile: string;
  try {
    const result = await capturer.capture({
      serverUrl,
      board,
      outDir,
      scale: ir.meta.scale,
    });
    pngFile = result.file;
  } finally {
    await capturer.close();
  }
  const renderPng = resolve(outDir, "render.png");
  if (pngFile !== renderPng) {
    await rename(pngFile, renderPng);
  }

  const zipPath = resolve(outDir, `${board.name}-agent-bundle.zip`);
  const archive = archiver("zip", { zlib: { level: 9 } });
  const output = createWriteStream(zipPath);
  const done = new Promise<void>((resolveP, rejectP) => {
    output.on("close", () => resolveP());
    output.on("error", rejectP);
    archive.on("error", rejectP);
  });
  archive.pipe(output);
  const date = new Date(ir.meta.generatedAt);

  const addFile = (absSrc: string, archivePath: string): void => {
    if (!existsSync(absSrc)) return;
    if (!statSync(absSrc).isFile()) return;
    archive.file(absSrc, { name: archivePath, date });
  };
  const addDir = (absSrc: string, archivePath: string): void => {
    if (!existsSync(absSrc)) return;
    archive.directory(absSrc, archivePath, (entry) => {
      entry.date = date;
      return entry;
    });
  };
  const addBuffer = (content: string, archivePath: string): void => {
    archive.append(content, { name: archivePath, date });
  };

  // EXPORT.md — context + prompt template.
  addBuffer(buildExportMd(ir, { target }), "EXPORT.md");

  // Full BoardIR.
  addBuffer(JSON.stringify(ir, null, 2), "ir.json");

  // Pixel-true render.
  addFile(renderPng, "render.png");

  // Raw canvas snapshot (same shape as project ZIP). Ship whichever config
  // filename the canvas uses — new canvases have opendesignr.config.js, legacy
  // canvases have boardwright.config.js.
  addFile(resolve(cwd, "opendesignr.config.js"), "opendesignr.config.js");
  addFile(resolve(cwd, "boardwright.config.js"), "boardwright.config.js");
  addFile(resolve(cwd, "tokens.js"), "tokens.js");
  addFile(resolve(cwd, "canvas.html"), "canvas.html");
  addDir(resolve(cwd, "boards"), "boards");
  addDir(resolve(cwd, "components"), "components");
  addDir(resolve(cwd, "tokens"), "tokens");
  addDir(resolve(cwd, "design-systems"), "design-systems");

  // Consumer skill — ships alongside so the receiving agent auto-loads it via
  // `settingSources: ["project"]` (Claude Agent SDK) or equivalent.
  const consumerSkill = locateConsumerSkill(cwd);
  if (consumerSkill) {
    addFile(
      consumerSkill,
      ".claude/skills/opendesignr-export-consumer/SKILL.md",
    );
  } else {
    // Template not found on disk (rare in dev); inline a minimal fallback so
    // exports always ship a skill.
    addBuffer(
      FALLBACK_CONSUMER_SKILL,
      ".claude/skills/opendesignr-export-consumer/SKILL.md",
    );
  }

  await archive.finalize();
  await done;

  // Also drop EXPORT.md + render.png + ir.json uncompressed alongside the zip
  // so a human can glance at the bundle without unzipping.
  await writeFile(resolve(outDir, "EXPORT.md"), buildExportMd(ir, { target }), "utf-8");

  const bytes = statSync(zipPath).size;
  return [
    {
      format: "agent",
      path: zipPath,
      bytes,
      summary: `agent bundle (${formatBytes(bytes)}), paired EXPORT.md + render.png in ${relative(cwd, outDir)}/`,
    },
  ];
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function buildExportMd(
  ir: BoardIR,
  opts: { target?: string },
): string {
  const { meta, tokens, components, designSystems, componentInstances } = ir;
  const targetLine = opts.target
    ? opts.target
    : "(describe your target — e.g. 'recreate in Next.js + Tailwind', 'port to SwiftUI', 'resume in boardwright')";

  const tokenSummary = tokens.flatMap
    ? "Tokens are in `tokens/tokens.json` (source of truth) and `tokens.js` (flattened `window.TOKENS`). Always map values through these."
    : "This project does not ship tokens — match values directly from `ir.json` or `render.png`.";

  const componentList = Object.keys(components).length > 0
    ? Object.keys(components).map((f) => `- \`components/${f}\``).join("\n")
    : "_(none — board uses raw HTML/JSX)_";

  const instanceSummary = componentInstances.length > 0
    ? [...new Set(componentInstances.map((i) => i.name))]
        .map((n) => `\`${n}\``)
        .join(", ")
    : "_(no component calls detected)_";

  const dsList = designSystems.length > 0
    ? designSystems.map((d) => `- \`design-systems/${d.slug}/DESIGN.md\``).join("\n")
    : "_(no design system docs)_";

  return `# Boardwright Export: ${meta.name}

**Size:** ${meta.width}×${meta.height}
**Generated:** ${meta.generatedAt}
**Target:** ${targetLine}

## What's in this bundle

- \`render.png\` — pixel-true visual (treat as ground truth).
- \`ir.json\` — structured intermediate representation. Every visible element's
  computed styles, rect, tag, and children — parsed so you don't have to
  execute any JSX to understand the design.
- \`boards/${meta.name === meta.sourceEntry.split("/").pop()?.replace(/\.jsx$/, "") ? meta.sourceEntry.split("/").pop() : `${meta.name}.jsx`}\` — original board source. Uses \`window.*\` primitives + \`window.TOKENS\`; do **not** ship this as runtime code.
- \`components/\` — reusable primitives the board consumes. Source of truth
  for how \`Box\`, \`Text\`, etc. are implemented.
- \`tokens/tokens.json\` + \`tokens.js\` — design tokens.
- \`opendesignr.config.js\` (or legacy \`boardwright.config.js\`) — board metadata
  (dimensions, entry path).
- \`canvas.html\` — the zero-build runtime. You can literally open this in a
  browser after extracting to see the canvas live.
- \`.claude/skills/opendesignr-export-consumer/SKILL.md\` — an auto-loading
  skill that teaches a Claude-family agent how to consume this bundle.

## Tokens

${tokenSummary}

## Components used in this board

${instanceSummary}

### Primitive implementations

${componentList}

## Design systems

${dsList}

## Prompt template

Paste this into Claude Code / Cursor / Windsurf after extracting the bundle:

\`\`\`
I have an OpenDesignr export in this directory. The visual target is
@render.png. The structured design data is in @ir.json. The original JSX
source is in @boards/ and primitives in @components/.

Your job: ${opts.target ?? "<describe what you want — port to X, recreate in Y, resume in Z>"}

Rules:
1. Read the \`opendesignr-export-consumer\` skill first (auto-loaded from
   .claude/skills/).
2. Treat \`render.png\` as ground truth for pixels, but derive structure and
   semantics from \`ir.json\`.
3. If the target is a real framework (not OpenDesignr), unwrap window.*
   primitives to imports, and map each \`T.color.*\` / \`T.space[*]\` to the
   target's design-system token equivalents.
4. Do not introduce opendesignr as a runtime dep — this is a design spec.
\`\`\`

## Resuming this board in a new OpenDesignr project

\`\`\`sh
mkdir resumed-canvas && cd resumed-canvas
npx opendesignr init .
# Overwrite the scaffold with the bundle contents:
cp -r ../boards ../components ../tokens ../opendesignr.config.js .
cp ../tokens.js ../canvas.html . 2>/dev/null || true
npm install
npx opendesignr serve
\`\`\`
`;
}

function locateConsumerSkill(_cwd: string): string | null {
  // The skill ships in the published package under template/.claude/skills/
  // and is also scaffolded into each canvas by `opendesignr init`. Try the
  // canvas path first (agent might have customized it), then fall back to the
  // opendesignr package template. Also fall back to the legacy boardwright-*
  // location for canvases scaffolded before the rename.
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(_cwd, ".claude/skills/opendesignr-export-consumer/SKILL.md"),
    resolve(_cwd, ".claude/skills/boardwright-export-consumer/SKILL.md"),
    resolve(__dirname, "../../template/.claude/skills/opendesignr-export-consumer/SKILL.md"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

const FALLBACK_CONSUMER_SKILL = `---
name: opendesignr-export-consumer
description: Resume or port an OpenDesignr export. Invoke when you see an OpenDesignr export bundle (EXPORT.md + ir.json + render.png + boards/) and the user asks to continue, port, or recreate it in any framework.
---

# Consuming an OpenDesignr Export

You are looking at an OpenDesignr export bundle. Read EXPORT.md first for full
context, then:

1. **Visual target**: render.png is pixel-ground-truth.
2. **Structure**: ir.json has every element's tag, attrs, computed styles, and
   rect. Prefer this over parsing the JSX in boards/.
3. **Tokens**: tokens/tokens.json is the canonical design system. Map each
   token key to the target framework's equivalent; never hardcode.
4. **Primitives**: components/*.jsx defines Box, Text, etc. When porting,
   unwrap each call to a native component in the target framework.
5. **Resuming in Boardwright**: if the user wants to continue editing, run
   \`npx boardwright init\` in a fresh dir and copy the bundle files in.

Do not introduce boardwright as a runtime dependency — this bundle is a spec.
`;
