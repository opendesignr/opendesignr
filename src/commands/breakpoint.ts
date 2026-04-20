import type { BreakpointConfig } from "../config.js";
import {
  findBoardOrThrow,
  readConfig,
  writeConfig,
  ok,
} from "./board-ops.js";

const LABEL_RE = /^[a-z][a-z0-9-]*$/;

interface AddOpts {
  board: string;
  label: string;
  width: number;
  height?: number;
}

export async function runBreakpointAdd(opts: AddOpts): Promise<void> {
  if (!LABEL_RE.test(opts.label)) {
    throw new Error(
      `invalid breakpoint label "${opts.label}" — must be lowercase kebab-case`,
    );
  }
  if (opts.label === "base") {
    throw new Error(`"base" is a reserved breakpoint label`);
  }
  if (!Number.isFinite(opts.width) || opts.width <= 0) {
    throw new Error(`width must be a positive number`);
  }
  if (opts.height !== undefined && (!Number.isFinite(opts.height) || opts.height <= 0)) {
    throw new Error(`height must be a positive number`);
  }

  const cwd = process.cwd();
  const cfg = await readConfig(cwd);
  const board = findBoardOrThrow(cfg, opts.board);
  const list: BreakpointConfig[] = [...(board.breakpoints ?? [])];
  if (list.some((bp) => bp.label === opts.label)) {
    throw new Error(
      `board "${opts.board}" already has a breakpoint "${opts.label}"`,
    );
  }
  if (opts.width >= board.width) {
    throw new Error(
      `breakpoint width (${opts.width}) must be less than the board's base width (${board.width})`,
    );
  }
  list.push({ label: opts.label, width: opts.width, height: opts.height });
  // Sort biggest-first so the export pipeline picks deterministic cascade order.
  list.sort((a, b) => b.width - a.width);
  board.breakpoints = list;
  await writeConfig(cwd, cfg);
  ok(
    `added breakpoint "${opts.label}" (${opts.width}${opts.height ? `×${opts.height}` : ""}) to board "${opts.board}"`,
  );
}

interface RemoveOpts {
  board: string;
  label: string;
}

export async function runBreakpointRemove(opts: RemoveOpts): Promise<void> {
  const cwd = process.cwd();
  const cfg = await readConfig(cwd);
  const board = findBoardOrThrow(cfg, opts.board);
  const list = board.breakpoints ?? [];
  const next = list.filter((bp) => bp.label !== opts.label);
  if (next.length === list.length) {
    throw new Error(
      `board "${opts.board}" has no breakpoint "${opts.label}"`,
    );
  }
  if (next.length === 0) {
    delete board.breakpoints;
  } else {
    board.breakpoints = next;
  }
  await writeConfig(cwd, cfg);
  ok(`removed breakpoint "${opts.label}" from board "${opts.board}"`);
}

interface ListOpts {
  board?: string;
}

export async function runBreakpointList(opts: ListOpts): Promise<void> {
  const cwd = process.cwd();
  const cfg = await readConfig(cwd);
  const boards = opts.board
    ? [findBoardOrThrow(cfg, opts.board)]
    : cfg.boards;
  for (const b of boards) {
    const bps = b.breakpoints ?? [];
    if (bps.length === 0) {
      console.log(`\u001b[36m${b.name}\u001b[0m (${b.width}×${b.height}) — no breakpoints`);
      continue;
    }
    console.log(`\u001b[36m${b.name}\u001b[0m (${b.width}×${b.height}):`);
    console.log(`  base: ${b.width}×${b.height}`);
    for (const bp of bps) {
      const hh = bp.height ?? b.height;
      console.log(`  ${bp.label}: ${bp.width}×${hh}`);
    }
  }
}
