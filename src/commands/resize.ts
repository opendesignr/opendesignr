import {
  readConfig,
  writeConfig,
  findBoardOrThrow,
  ok,
  note,
} from "./board-ops.js";

export interface ResizeOptions {
  name: string;
  size: string;
}

export async function runResize(opts: ResizeOptions): Promise<void> {
  const cwd = process.cwd();
  const m = opts.size.match(/^(\d+)x(\d+)$/);
  if (!m) {
    throw new Error(
      `invalid size "${opts.size}" — expected format like 1200x630`,
    );
  }
  const w = Number(m[1]);
  const h = Number(m[2]);
  const cfg = await readConfig(cwd);
  const board = findBoardOrThrow(cfg, opts.name);
  board.width = w;
  board.height = h;
  await writeConfig(cwd, cfg);
  note("board jsx içindeki size literals korundu, gerekirse edit edin.");
  ok(`resized "${opts.name}" to ${w}×${h}`);
}
