import { resolve } from "node:path";
import { rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import {
  readConfig,
  writeConfig,
  findBoardOrThrow,
  ok,
} from "./board-ops.js";

export async function runRemove(opts: { name: string }): Promise<void> {
  const cwd = process.cwd();
  const cfg = await readConfig(cwd);
  const board = findBoardOrThrow(cfg, opts.name);
  cfg.boards = cfg.boards.filter((b) => b.name !== opts.name);
  await writeConfig(cwd, cfg);
  const jsxPath = resolve(cwd, board.entry);
  if (existsSync(jsxPath)) {
    await rm(jsxPath);
  }
  ok(`removed board "${opts.name}"`);
}
