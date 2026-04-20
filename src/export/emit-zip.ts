import { createWriteStream, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import archiver from "archiver";
import type { ExportArtifact } from "./pipeline.js";
import type { EmitterContext } from "./pipeline.js";

/**
 * Emit a project ZIP — a resumable snapshot of the Boardwright canvas.
 *
 * Contents: boards/, components/, tokens/, tokens.js, boardwright.config.js,
 * boards/assets/, design-systems/, package.json, canvas.html.
 *
 * Reopening: extract into any directory and run `boardwright serve` inside it.
 * No Boardwright-internal plumbing ships with the ZIP — just the user's canvas.
 */
export async function emitZip(ctx: EmitterContext): Promise<ExportArtifact[]> {
  const { cwd, board, outDir, ir } = ctx;
  const zipPath = resolve(outDir, `${board.name}-project.zip`);

  const archive = archiver("zip", { zlib: { level: 9 } });
  const output = createWriteStream(zipPath);
  const done = new Promise<void>((resolveP, rejectP) => {
    output.on("close", () => resolveP());
    output.on("error", rejectP);
    archive.on("error", rejectP);
  });
  archive.pipe(output);

  // Deterministic mtime across reruns so diffing works.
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

  // Root-level files.
  addFile(resolve(cwd, "boardwright.config.js"), "boardwright.config.js");
  addFile(resolve(cwd, "tokens.js"), "tokens.js");
  addFile(resolve(cwd, "canvas.html"), "canvas.html");
  addFile(resolve(cwd, "package.json"), "package.json");
  addFile(resolve(cwd, "README.md"), "README.md");

  // Directories.
  addDir(resolve(cwd, "boards"), "boards");
  addDir(resolve(cwd, "components"), "components");
  addDir(resolve(cwd, "tokens"), "tokens");
  addDir(resolve(cwd, "design-systems"), "design-systems");

  await archive.finalize();
  await done;

  const bytes = statSync(zipPath).size;
  return [
    {
      format: "zip",
      path: zipPath,
      bytes,
      summary: `project snapshot (${formatBytes(bytes)})`,
    },
  ];
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
