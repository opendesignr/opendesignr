import type { Page } from "playwright";

export type MotionAt = "start" | "end" | number;

export function parseMotionAt(value: unknown): MotionAt | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (value === "start" || value === "end") return value;
  const n = typeof value === "number" ? value : Number(value);
  if (Number.isFinite(n) && n >= 0) return Math.floor(n);
  throw new Error(`invalid motion time "${String(value)}". Valid: start, end, or milliseconds >= 0.`);
}

export function normalizeMotionAt(value: MotionAt | undefined): MotionAt {
  return value ?? "end";
}

export async function prepareRenderedPage(
  page: Page,
  opts: { motionAt?: MotionAt; background?: string },
): Promise<void> {
  const verbose = process.env.BW_EXPORT_VERBOSE === "1";
  const log = (msg: string) => { if (verbose) console.error(`[prepare] ${msg}`); };
  log("waitForFunction #root has children");
  try {
    await page.waitForFunction(
      () => {
        const root = document.getElementById("root");
        return !!root && root.childElementCount > 0;
      },
      null,
      { timeout: 30_000 },
    );
  } catch (err) {
    const html = await page.content().catch(() => "<unavailable>");
    const bodyText = await page.evaluate(() => document.body?.innerText?.slice(0, 500) ?? "").catch(() => "");
    throw new Error(
      `#root did not mount within 30s. body text: ${bodyText.slice(0, 300)} | html head: ${html.slice(0, 600)}`,
    );
  }
  log("#root mounted; normalizing styles");
  await page.evaluate((background) => {
    const root = document.getElementById("root");
    if (root) root.style.transform = "none";
    document.body.style.padding = "0";
    document.body.style.background = background ?? "#ffffff";
    const hud = document.getElementById("opendesignr-hud");
    if (hud) hud.style.display = "none";
  }, opts.background ?? "#ffffff");
  log("waitForBoardMotion (__bwMotion.ready)");
  await waitForBoardMotion(page);
  log(`seekBoardMotion at=${String(normalizeMotionAt(opts.motionAt))}`);
  await seekBoardMotion(page, normalizeMotionAt(opts.motionAt));
  log("settle 120ms");
  await page.waitForTimeout(120);
  log("prepare complete");
}

export async function waitForBoardMotion(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const bw = (window as unknown as {
      __bwMotion?: { ready?: () => Promise<unknown> };
    }).__bwMotion;
    if (bw && typeof bw.ready === "function") {
      await bw.ready();
    }
  });
}

export async function seekBoardMotion(page: Page, motionAt: MotionAt): Promise<void> {
  await page.evaluate(async (at) => {
    const bw = (window as unknown as {
      __bwMotion?: { seek?: (time: "start" | "end" | number) => Promise<unknown> | unknown };
    }).__bwMotion;
    if (bw && typeof bw.seek === "function") {
      await bw.seek(at as "start" | "end" | number);
    }
  }, motionAt);
}
