import { resolve } from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import {
  validateBoardName,
  boardEntryPath,
  blankBoardTemplate,
  readConfig,
  writeConfig,
  assertNoBoard,
  findBoardOrThrow,
  rewriteFunctionName,
  toPascalCase,
  ok,
} from "./board-ops.js";

export interface AddOptions {
  name: string;
  width?: number;
  height?: number;
  from?: string;
  cwd?: string;
}

const DEFAULT_W = 1200;
const DEFAULT_H = 630;

export async function runAdd(opts: AddOptions): Promise<void> {
  const cwd = opts.cwd ?? process.cwd();
  validateBoardName(opts.name);
  const cfg = await readConfig(cwd);
  assertNoBoard(cfg, opts.name);

  let width = opts.width ?? DEFAULT_W;
  let height = opts.height ?? DEFAULT_H;
  let jsx: string;

  if (opts.from) {
    const src = findBoardOrThrow(cfg, opts.from);
    const srcPath = resolve(cwd, src.entry);
    if (!existsSync(srcPath)) {
      throw new Error(`source board jsx "${src.entry}" not found on disk`);
    }
    const content = await readFile(srcPath, "utf-8");
    const { updated } = rewriteFunctionName(
      content,
      toPascalCase(src.name),
      toPascalCase(opts.name),
    );
    jsx = updated;
    if (opts.width === undefined) width = src.width;
    if (opts.height === undefined) height = src.height;
  } else {
    jsx = blankBoardTemplate(opts.name, width, height);
  }

  const entryRel = boardEntryPath(opts.name);
  const entryAbs = resolve(cwd, entryRel);
  await mkdir(resolve(cwd, "boards"), { recursive: true });
  if (existsSync(entryAbs)) {
    throw new Error(`file ${entryRel} already exists on disk`);
  }
  await writeFile(entryAbs, jsx, "utf-8");
  cfg.boards.push({ name: opts.name, entry: entryRel, width, height });
  await writeConfig(cwd, cfg);
  ok(`added board "${opts.name}" (${width}×${height}) → ${entryRel}`);
}
