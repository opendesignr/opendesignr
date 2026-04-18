import { chromium, type Browser, type Page } from "playwright";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { BoardConfig } from "../config.js";

export interface CaptureOptions {
  serverUrl: string;
  board: BoardConfig;
  outDir: string;
  scale: number;
}

export interface Capturer {
  capture: (opts: CaptureOptions) => Promise<string>;
  close: () => Promise<void>;
}

export async function createCapturer(): Promise<Capturer> {
  const browser: Browser = await chromium.launch();

  async function capture(opts: CaptureOptions): Promise<string> {
    const scale = Math.max(1, Math.floor(opts.scale));
    const context = await browser.newContext({
      viewport: { width: opts.board.width, height: opts.board.height },
      deviceScaleFactor: scale,
    });
    const page: Page = await context.newPage();
    const url = `${opts.serverUrl}/?board=${encodeURIComponent(opts.board.name)}&_render=1`;
    await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    // Babel-standalone is async; wait for React to mount into #root.
    await page.waitForFunction(
      () => {
        const root = document.getElementById("root");
        return !!root && root.childElementCount > 0;
      },
      null,
      { timeout: 30_000 },
    );
    // Reset auto-fit scale so screenshot captures native pixel dimensions.
    await page.evaluate(() => {
      const root = document.getElementById("root");
      if (root) root.style.transform = "none";
      document.body.style.padding = "0";
      document.body.style.background = "#ffffff";
      const hud = document.getElementById("boardwright-hud");
      if (hud) hud.style.display = "none";
    });
    await page.waitForTimeout(150);

    await mkdir(opts.outDir, { recursive: true });
    const suffix = scale > 1 ? `@${scale}x` : "";
    const file = resolve(opts.outDir, `${opts.board.name}${suffix}.png`);
    await page.screenshot({
      path: file,
      type: "png",
      clip: {
        x: 0,
        y: 0,
        width: opts.board.width,
        height: opts.board.height,
      },
    });
    await context.close();
    return file;
  }

  async function close(): Promise<void> {
    await browser.close();
  }

  return { capture, close };
}
