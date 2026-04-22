import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import type { EmitterContext, ExportArtifact } from "./pipeline.js";
import { prepareRenderedPage, seekBoardMotion } from "../render/motion.js";

/** The minimum info the motion export pipeline needs about *what* it's
 * rendering — board or video, doesn't matter. */
export interface MotionSource {
  /** Stable, filesystem-safe name used for frame dir + output filenames. */
  name: string;
  width: number;
  height: number;
  /** URL path to open (with the _render=1 flag). e.g. "/?board=foo&_render=1"
   *  or "/?video=bar&_render=1". */
  urlPath: string;
}

export interface EmitMotionOpts {
  source: MotionSource;
  serverUrl: string;
  outDir: string;
  format: "frames" | "gif" | "mp4";
  fps?: number;
  /** If provided, overrides whatever __bwMotion.duration() reports. */
  durationMs?: number;
}

export async function emitMotion(
  ctx: EmitterContext,
  format: "frames" | "gif" | "mp4",
): Promise<ExportArtifact[]> {
  const { board } = ctx;
  return emitMotionFromSource({
    source: {
      name: board.name,
      width: board.width,
      height: board.height,
      urlPath: `/?board=${encodeURIComponent(board.name)}&_render=1`,
    },
    serverUrl: ctx.serverUrl,
    outDir: ctx.outDir,
    format,
    fps: ctx.motionFps,
    durationMs: ctx.motionDuration,
  });
}

export async function emitMotionFromSource(opts: EmitMotionOpts): Promise<ExportArtifact[]> {
  const { source, serverUrl, outDir, format } = opts;
  const fps = clampInt(opts.fps ?? 30, 1, 60);
  const dir = resolve(outDir, format);
  await mkdir(dir, { recursive: true });

  const frameDir = format === "frames"
    ? resolve(dir, source.name)
    : resolve(dir, `${source.name}.frames`);
  await rm(frameDir, { recursive: true, force: true });
  await mkdir(frameDir, { recursive: true });

  const verbose = process.env.BW_EXPORT_VERBOSE === "1";
  const log = (msg: string) => { if (verbose) console.error(`[emit-motion] ${msg}`); };

  log(`launching chromium`);
  const browser = await chromium.launch();
  let durationMs = opts.durationMs;
  try {
    log(`new context ${source.width}x${source.height}`);
    const context = await browser.newContext({
      viewport: { width: source.width, height: source.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const url = serverUrl + source.urlPath;
    log(`goto ${url}`);
    // Surface page-level errors so a broken scene script doesn't hang
    // waitForFunction for 30s with no diagnostic.
    page.on("pageerror", (e) => console.error(`[emit-motion] pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") {
        console.error(`[emit-motion] console.${m.type()}: ${m.text()}`);
      }
    });
    await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    log(`goto complete, preparing page`);
    await prepareRenderedPage(page, { motionAt: "start" });
    log(`page prepared`);

    if (!durationMs) {
      durationMs = await page.evaluate(() => {
        const bw = (window as unknown as { __bwMotion?: { duration?: () => number } }).__bwMotion;
        return bw && typeof bw.duration === "function" ? bw.duration() : 1000;
      });
    }
    durationMs = clampInt(durationMs, 1, 600_000);

    const frameCount = Math.max(1, Math.floor((durationMs / 1000) * fps) + 1);
    const t0 = Date.now();
    for (let i = 0; i < frameCount; i++) {
      const t = Math.min(durationMs, Math.round((i * 1000) / fps));
      try {
        await seekBoardMotion(page, t);
        await page.waitForTimeout(20);
        await page.screenshot({
          path: resolve(frameDir, `frame-${String(i).padStart(4, "0")}.png`),
          type: "png",
          clip: { x: 0, y: 0, width: source.width, height: source.height },
          fullPage: false,
          omitBackground: false,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new Error(`frame ${i}/${frameCount - 1} (t=${t}ms) failed: ${msg}`);
      }
      if (verbose && (i % 10 === 0 || i === frameCount - 1)) {
        const elapsed = Date.now() - t0;
        console.error(`[emit-motion] frame ${i}/${frameCount - 1} t=${t}ms elapsed=${elapsed}ms`);
      }
    }
    await context.close();
  } finally {
    await browser.close();
  }

  if (format === "frames") {
    return [{
      format,
      path: frameDir,
      summary: `${Math.floor((durationMs ?? 1000) / 1000 * fps) + 1} PNG frames at ${fps}fps`,
    }];
  }

  const ext = format === "gif" ? "gif" : "mp4";
  const file = resolve(dir, `${source.name}.${ext}`);
  await runFfmpeg(buildFfmpegArgs({
    format,
    framePattern: resolve(frameDir, "frame-%04d.png"),
    outFile: file,
    fps,
  }));
  const st = statSync(file);
  return [{
    format,
    path: file,
    bytes: st.size,
    summary: `${format.toUpperCase()} ${source.width}x${source.height} at ${fps}fps (${formatBytes(st.size)})`,
  }];
}

function buildFfmpegArgs(opts: {
  format: "gif" | "mp4";
  framePattern: string;
  outFile: string;
  fps: number;
}): string[] {
  if (opts.format === "gif") {
    return [
      "-y",
      "-framerate", String(opts.fps),
      "-i", opts.framePattern,
      "-vf", "split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
      opts.outFile,
    ];
  }
  return [
    "-y",
    "-framerate", String(opts.fps),
    "-i", opts.framePattern,
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    opts.outFile,
  ];
}

async function runFfmpeg(args: string[]): Promise<void> {
  await new Promise<void>((resolvePromise, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    child.on("error", (err) => {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        reject(new Error("ffmpeg is required for gif/mp4 export. Install ffmpeg or export frames instead."));
        return;
      }
      reject(err);
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolvePromise();
        return;
      }
      reject(new Error(`ffmpeg failed with exit code ${code ?? "unknown"}:\n${stderr.trim()}`));
    });
  });
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
  return `${(n / 1024 / 1024).toFixed(2)}MB`;
}
