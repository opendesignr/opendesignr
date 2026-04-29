import { chromium, type Browser, type Page } from "playwright";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import type { BoardConfig } from "../config.js";
import { prepareRenderedPage, type MotionAt } from "./motion.js";
import { readEnv } from "../env-alias.js";

// Cloud parity seam: when running inside a per-tenant cloud Machine, the
// tenant image sets OPENDESIGNR_RENDER_UPLOAD_HOOK (legacy:
// BOARDWRIGHT_RENDER_UPLOAD_HOOK) to a script path. We invoke it with the
// rendered PNG path as argv[1], wait for exit, then continue. Local users
// never set this env var, so behavior is unchanged.
async function runUploadHook(file: string): Promise<void> {
  const hook = readEnv("OPENDESIGNR_RENDER_UPLOAD_HOOK", "BOARDWRIGHT_RENDER_UPLOAD_HOOK");
  if (!hook) return;
  await new Promise<void>((res, rej) => {
    const child = spawn(hook, [file], { stdio: "inherit" });
    child.once("error", rej);
    child.once("exit", (code) => {
      if (code === 0) res();
      else rej(new Error(`render upload hook exited ${code}`));
    });
  });
}

export interface CaptureOptions {
  serverUrl: string;
  board: BoardConfig;
  outDir: string;
  scale: number;
  motionAt?: MotionAt;
}

export interface CaptureResult {
  file: string;
  contentWidth: number;
  contentHeight: number;
  declaredWidth: number;
  declaredHeight: number;
}

export interface CatalogEntry {
  loc: string | null;
  tag: string;
  text: string;
  role: string | null;
  rect: { x: number; y: number; w: number; h: number };
  styles: {
    color: string;
    backgroundColor: string;
    fontSize: string;
    fontWeight: string;
  };
}

export interface CatalogOptions {
  serverUrl: string;
  board: BoardConfig;
}

export interface Capturer {
  capture: (opts: CaptureOptions) => Promise<CaptureResult>;
  catalog: (opts: CatalogOptions) => Promise<CatalogEntry[]>;
  close: () => Promise<void>;
}

export async function createCapturer(): Promise<Capturer> {
  const browser: Browser = await chromium.launch();

  async function capture(opts: CaptureOptions): Promise<CaptureResult> {
    const scale = Math.max(1, Math.floor(opts.scale));
    const context = await browser.newContext({
      viewport: { width: opts.board.width, height: opts.board.height },
      deviceScaleFactor: scale,
    });
    const page: Page = await context.newPage();
    const url = `${opts.serverUrl}/?board=${encodeURIComponent(opts.board.name)}&_render=1`;
    await page.goto(url, { waitUntil: "load", timeout: 30_000 });
    await prepareRenderedPage(page, { motionAt: opts.motionAt });

    const measured = await page.evaluate(() => {
      const root = document.getElementById("root");
      if (!root) return { cw: 0, ch: 0 };
      const rect = root.getBoundingClientRect();
      return {
        cw: Math.max(root.scrollWidth, Math.ceil(rect.width)),
        ch: Math.max(root.scrollHeight, Math.ceil(rect.height)),
      };
    });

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
    await runUploadHook(file);
    return {
      file,
      contentWidth: measured.cw,
      contentHeight: measured.ch,
      declaredWidth: opts.board.width,
      declaredHeight: opts.board.height,
    };
  }

  async function catalog(opts: CatalogOptions): Promise<CatalogEntry[]> {
    const context = await browser.newContext({
      viewport: { width: opts.board.width, height: opts.board.height },
      deviceScaleFactor: 1,
    });
    const page: Page = await context.newPage();
    const url = `${opts.serverUrl}/?board=${encodeURIComponent(opts.board.name)}&_render=1`;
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
    });
    await page.waitForTimeout(120);

    const entries = await page.evaluate(() => {
      const out: Array<{
        loc: string | null;
        tag: string;
        text: string;
        role: string | null;
        rect: { x: number; y: number; w: number; h: number };
        styles: {
          color: string;
          backgroundColor: string;
          fontSize: string;
          fontWeight: string;
        };
      }> = [];
      const nodes = document.querySelectorAll("[data-bw-loc], #root *");
      const seen = new Set<Element>();
      nodes.forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        // Skip wholly off-screen or hidden nodes.
        const cs = window.getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return;
        // Own text only (no descendant text) up to 200 chars, to keep
        // entries focused on the element itself.
        let ownText = "";
        el.childNodes.forEach((n) => {
          if (n.nodeType === 3) ownText += (n.textContent || "").trim() + " ";
        });
        ownText = ownText.trim().slice(0, 200);
        // If the element has no own text but is small-ish, also include
        // aggregated descendant text (helps identify cards/tiles).
        let allText = "";
        if (!ownText) {
          allText = (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200);
        }
        out.push({
          loc: el.getAttribute("data-bw-loc"),
          tag: el.tagName.toLowerCase(),
          text: ownText || allText,
          role: el.getAttribute("role"),
          rect: {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
          },
          styles: {
            color: cs.color,
            backgroundColor: cs.backgroundColor,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
          },
        });
      });
      return out;
    });

    await context.close();
    return entries;
  }

  async function close(): Promise<void> {
    await browser.close();
  }

  return { capture, catalog, close };
}
