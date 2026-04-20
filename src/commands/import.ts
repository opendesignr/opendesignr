import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import {
  validateBoardName,
  boardEntryPath,
  readConfig,
  writeConfig,
  ok,
  note,
} from "./board-ops.js";
import type { BoardConfig } from "../config.js";
import { deriveSlug } from "../importer/slug.js";
import { scrapeUrl } from "../importer/scrape.js";
import { sanitizeTree } from "../importer/sanitize.js";
import {
  collectAssetRefsFromTree,
  downloadAssets,
  applyUrlMap,
} from "../importer/assets.js";
import { generateBoardJsx } from "../importer/codegen.js";
import type { ImportOptions, ImportResult } from "../importer/types.js";

function humanBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function validateUrl(url: string): URL {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`invalid URL: ${url}`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`only http/https URLs are supported (got ${u.protocol})`);
  }
  return u;
}

export async function runImport(opts: ImportOptions): Promise<ImportResult> {
  const cwd = opts.cwd ?? process.cwd();
  validateUrl(opts.url);

  const slug = opts.name ?? deriveSlug(opts.url);
  validateBoardName(slug);

  const cfg = await readConfig(cwd);
  const existingIdx = cfg.boards.findIndex((b) => b.name === slug);
  if (existingIdx !== -1 && !opts.force) {
    throw new Error(
      `board "${slug}" already exists — pass --force to overwrite, or --name <other> to rename`,
    );
  }

  const entryRel = boardEntryPath(slug);
  const entryAbs = resolve(cwd, entryRel);
  const boardAssetDir = resolve(cwd, "boards", "assets", slug);

  note(`launching browser...`);
  const { tree, browser, page } = await scrapeUrl({
    url: opts.url,
    width: opts.width,
    heightHint: opts.height,
    wait: opts.wait,
    waitMs: opts.waitMs,
    userAgent: opts.userAgent,
    maxNodes: opts.maxNodes,
    dismissPopups: opts.dismissPopups,
  });
  note(
    `scraped ${tree.stats.nodes} nodes (dropped ${tree.stats.dropped}, depth ${tree.stats.depth})`,
  );

  sanitizeTree(tree);

  let assetBytes = 0;
  let assetCount = 0;
  if (opts.assets) {
    const refs = collectAssetRefsFromTree(tree);
    if (refs.length > 0) {
      note(`downloading ${refs.length} assets...`);
      const request = page.context().request;
      const { urlMap, totalBytes, assets } = await downloadAssets(
        request,
        refs,
        boardAssetDir,
        slug,
        tree.warnings,
      );
      applyUrlMap(tree, urlMap);
      assetBytes = totalBytes;
      assetCount = assets.length;
    }
  } else {
    note(`--no-assets: skipping download (external URLs preserved)`);
  }

  await browser.close();

  const height = opts.height ?? tree.stats.scrollHeight ?? 900;

  const jsx = generateBoardJsx({
    slug,
    sourceUrl: opts.url,
    generatedAt: new Date().toISOString(),
    viewport: { width: opts.width, height },
    tree,
  });

  await mkdir(resolve(cwd, "boards"), { recursive: true });
  await writeFile(entryAbs, jsx, "utf-8");

  const entry: BoardConfig = {
    name: slug,
    entry: entryRel,
    width: opts.width,
    height,
  };
  if (existingIdx !== -1) {
    cfg.boards[existingIdx] = entry;
  } else {
    cfg.boards.push(entry);
  }
  await writeConfig(cwd, cfg);

  const warningSummary =
    tree.warnings.length > 0 ? ` (${tree.warnings.length} warnings)` : "";
  ok(
    `imported ${opts.url} → ${entryRel} (${opts.width}×${height}, ${assetCount} assets, ${humanBytes(assetBytes)})${warningSummary}`,
  );
  if (tree.warnings.length > 0 && tree.warnings.length <= 8) {
    for (const w of tree.warnings) note(w);
  } else if (tree.warnings.length > 8) {
    for (const w of tree.warnings.slice(0, 6)) note(w);
    note(`... and ${tree.warnings.length - 6} more`);
  }

  return {
    slug,
    entry: entryRel,
    width: opts.width,
    height,
    stats: tree.stats,
    assetCount,
    assetBytes,
    warnings: tree.warnings,
  };
}
