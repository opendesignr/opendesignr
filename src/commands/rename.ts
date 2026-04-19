import { resolve } from "node:path";
import { rename as fsRename, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import {
  validateBoardName,
  readConfig,
  writeConfig,
  findBoardOrThrow,
  assertNoBoard,
  boardEntryPath,
  rewriteFunctionName,
  toPascalCase,
  ok,
  note,
} from "./board-ops.js";

export interface RenameOptions {
  oldName: string;
  newName: string;
}

export async function runRename(opts: RenameOptions): Promise<void> {
  const cwd = process.cwd();
  validateBoardName(opts.newName);
  const cfg = await readConfig(cwd);
  const board = findBoardOrThrow(cfg, opts.oldName);
  assertNoBoard(cfg, opts.newName);

  const oldRel = board.entry;
  const newRel = boardEntryPath(opts.newName);
  const oldAbs = resolve(cwd, oldRel);
  const newAbs = resolve(cwd, newRel);

  if (existsSync(oldAbs)) {
    if (existsSync(newAbs)) {
      throw new Error(`file ${newRel} already exists on disk`);
    }
    await fsRename(oldAbs, newAbs);
    const src = await readFile(newAbs, "utf-8");
    const { updated, changed } = rewriteFunctionName(
      src,
      toPascalCase(opts.oldName),
      toPascalCase(opts.newName),
    );
    if (changed) {
      await writeFile(newAbs, updated, "utf-8");
    } else {
      note(`function name not auto-updated in ${newRel} (no match found)`);
    }
  } else {
    note(`source file ${oldRel} not found on disk, only config updated`);
  }

  board.name = opts.newName;
  board.entry = newRel;
  await writeConfig(cwd, cfg);
  ok(`renamed "${opts.oldName}" → "${opts.newName}"`);
}
