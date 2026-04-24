import { loadConfig, findBoard } from "../config.js";
import { startDevServer } from "../server/dev-server.js";
import { createCapturer } from "../render/capture.js";
import { parseMotionAt, type MotionAt } from "../render/motion.js";
import { resolve } from "node:path";

export interface RenderOptions {
  board?: string;
  out?: string;
  scale: number;
  port: number;
  motionAt?: string | MotionAt;
}

export async function runRender(opts: RenderOptions): Promise<void> {
  const cwd = process.cwd();
  const cfg = await loadConfig(cwd);

  const outDir = resolve(
    cwd,
    opts.out ?? cfg.render?.out ?? "./out",
  );

  const boards = opts.board
    ? [findBoard(cfg, opts.board)].filter(
        (b): b is NonNullable<typeof b> => Boolean(b),
      )
    : cfg.boards;

  if (boards.length === 0) {
    throw new Error(
      opts.board
        ? `Board '${opts.board}' not found in boardwright.config.js`
        : "No boards configured",
    );
  }

  const server = await startDevServer({
    cwd,
    port: opts.port,
    host: "localhost",
  });
  console.log(`\u001b[36m\u25b6\u001b[0m Transient server: ${server.url}`);

  console.log(`\u001b[36m\u25b6\u001b[0m Launching chromium...`);
  const capturer = await createCapturer();

  try {
    for (const board of boards) {
      const t0 = Date.now();
      const { file, contentHeight, contentWidth, declaredHeight, declaredWidth } = await capturer.capture({
        serverUrl: server.url,
        board,
        outDir,
        scale: opts.scale,
        motionAt: parseMotionAt(opts.motionAt),
      });
      const ms = Date.now() - t0;
      const overflowY = Math.max(0, contentHeight - declaredHeight);
      const overflowX = Math.max(0, contentWidth - declaredWidth);
      const overflowNote =
        overflowY > 0 || overflowX > 0
          ? `  \u001b[33m\u26a0 overflow +${overflowX}\u00d7+${overflowY}px \u2014 screenshot clipped\u001b[0m`
          : "";
      console.log(
        `\u001b[32m\u2713\u001b[0m ${board.name} \u2192 ${file} (${ms}ms)${overflowNote}`,
      );
    }
  } finally {
    await capturer.close();
    await server.close();
  }

  console.log(`\n\u001b[32mDone.\u001b[0m Output: ${outDir}`);
}
