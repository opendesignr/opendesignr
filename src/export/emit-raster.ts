import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import type { EmitterContext, ExportArtifact } from "./pipeline.js";

/**
 * Raster emitters: PNG, JPEG, PDF. Each launches Playwright, navigates to
 * the board's `_render=1` URL, waits for React to mount, then takes a
 * screenshot (PNG/JPEG via `page.screenshot`) or a print export (PDF via
 * `page.pdf`).
 *
 * The dev server is already running (pipeline passes `serverUrl`), so we
 * just point at it and trigger a capture — no need to re-serve the project.
 *
 * Note: this is duplicated logic from `src/render/capture.ts`. That helper
 * only does PNG at a fixed path layout for the `render` command; we re-open
 * a browser here to keep the export pipeline decoupled. If startup becomes a
 * bottleneck, promote a shared `withRenderedPage(serverUrl, board, fn)`
 * helper that both call sites use.
 */
export async function emitRaster(
  ctx: EmitterContext,
  format: "png" | "jpeg" | "pdf",
): Promise<ExportArtifact[]> {
  const { outDir, board, serverUrl, ir } = ctx;
  const dir = resolve(outDir, format);
  await mkdir(dir, { recursive: true });

  const scale = Math.max(1, Math.floor(ir.meta.scale ?? 1));
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: board.width, height: board.height },
      deviceScaleFactor: format === "pdf" ? 1 : scale,
    });
    const page = await context.newPage();
    const url = `${serverUrl}/?board=${encodeURIComponent(board.name)}&_render=1`;
    await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    await page.waitForFunction(
      () => {
        const root = document.getElementById("root");
        return !!root && root.childElementCount > 0;
      },
      null,
      { timeout: 30_000 },
    );
    await page.evaluate(() => {
      const root = document.getElementById("root");
      if (root) root.style.transform = "none";
      document.body.style.padding = "0";
      document.body.style.background = "#ffffff";
      const hud = document.getElementById("boardwright-hud");
      if (hud) hud.style.display = "none";
    });
    await page.waitForTimeout(200);

    const suffix = format !== "pdf" && scale > 1 ? `@${scale}x` : "";
    const ext = format === "jpeg" ? "jpg" : format;
    const file = resolve(dir, `${board.name}${suffix}.${ext}`);

    if (format === "pdf") {
      // page.pdf defaults to print media; force screen so the board's
      // on-screen styles (dark themes, hover-less states) ship as captured.
      await page.emulateMedia({ media: "screen" });
      await page.pdf({
        path: file,
        width: `${board.width}px`,
        height: `${board.height}px`,
        printBackground: true,
        margin: { top: "0", right: "0", bottom: "0", left: "0" },
        preferCSSPageSize: false,
      });
    } else {
      await page.screenshot({
        path: file,
        type: format,
        ...(format === "jpeg" ? { quality: 92 } : {}),
        clip: { x: 0, y: 0, width: board.width, height: board.height },
        fullPage: false,
        omitBackground: false,
      });
    }

    const st = statSync(file);
    return [
      {
        format,
        path: file,
        bytes: st.size,
        summary: `${format.toUpperCase()} ${board.width}×${board.height}${suffix ? ` ${suffix}` : ""} (${formatBytes(st.size)})`,
      },
    ];
  } finally {
    await browser.close();
  }
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
  return `${(n / 1024 / 1024).toFixed(2)}MB`;
}
