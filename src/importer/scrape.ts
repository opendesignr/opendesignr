import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { scrapeInPage } from "./scraper-client.js";
import type { ScrapedTree } from "./types.js";

export interface ScrapeOptions {
  url: string;
  width: number;
  heightHint?: number;
  wait?: string;
  waitMs: number;
  userAgent?: string;
  maxNodes: number;
  dismissPopups: boolean;
}

export interface ScrapeResult {
  tree: ScrapedTree;
  browser: Browser;
  context: BrowserContext;
  page: Page;
}

async function dismissOverlays(page: Page): Promise<string[]> {
  const actions: string[] = [];

  const clicked = await page.evaluate(() => {
    const TEXT_PATTERNS = [
      /^(accept|allow|agree|got it|okay|ok|continue|understood|close|dismiss|i understand|i agree|no thanks|decline|reject)$/i,
      /^(accept all|allow all|accept cookies|allow cookies|accept & close|agree & close|got it thanks)$/i,
      /^(kabul|kabul et|kabul ediyorum|tamam|anlad[ıi]m|kapat|reddet|izin ver|onayla|vazge[çc]|hay[ıi]r te[şs]ekk[üu]rler|devam)$/i,
      /^[x×✕✖]$/,
    ];
    const ARIA_PATTERNS = /^(close|dismiss|kapat|x|accept|agree|allow|got it|tamam|kabul)$/i;
    const isInteractive = (el: Element) =>
      el.tagName === "BUTTON" ||
      el.tagName === "A" ||
      (el.tagName === "INPUT" && (el as HTMLInputElement).type === "button") ||
      el.getAttribute("role") === "button";
    const candidates = Array.from(
      document.querySelectorAll("button, a, input[type=button], input[type=submit], [role=button]"),
    ) as HTMLElement[];
    const hits: string[] = [];
    for (const el of candidates) {
      if (!isInteractive(el)) continue;
      const text = ((el as HTMLElement).innerText || el.textContent || "").trim();
      const aria = (el.getAttribute("aria-label") || "").trim();
      const title = (el.getAttribute("title") || "").trim();
      let matched = false;
      if (text && text.length <= 40 && TEXT_PATTERNS.some((r) => r.test(text))) matched = true;
      else if (aria && ARIA_PATTERNS.test(aria)) matched = true;
      else if (title && ARIA_PATTERNS.test(title)) matched = true;
      if (!matched) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || cs.pointerEvents === "none") continue;
      try {
        el.click();
        hits.push(text || aria || title);
        if (hits.length >= 4) break;
      } catch {
        // ignore
      }
    }
    return hits;
  });

  for (const t of clicked) actions.push(`dismissed: clicked "${t}"`);
  if (clicked.length > 0) await page.waitForTimeout(650);

  const removed = await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const hits: string[] = [];
    const all = Array.from(document.body.querySelectorAll("*")) as HTMLElement[];
    for (const el of all) {
      if (!el.isConnected) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== "fixed" && cs.position !== "sticky") continue;
      const zRaw = cs.zIndex;
      const z = zRaw === "auto" ? 0 : parseInt(zRaw, 10);
      if (isNaN(z) || z < 100) continue;
      const rect = el.getBoundingClientRect();
      const coverage = (rect.width * rect.height) / (vw * vh);
      const spansWidth = rect.width >= vw * 0.6;
      const spansHeight = rect.height >= vh * 0.6;
      if (coverage < 0.25 && !(spansWidth && spansHeight)) continue;
      if (el === document.body || el === document.documentElement) continue;
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : "";
      const cls = el.className && typeof el.className === "string"
        ? `.${el.className.split(/\s+/).slice(0, 2).join(".")}`
        : "";
      el.remove();
      hits.push(`${tag}${id}${cls}`);
      if (hits.length >= 6) break;
    }
    const bodyCs = getComputedStyle(document.body);
    if (bodyCs.overflow === "hidden") document.body.style.overflow = "";
    if (bodyCs.position === "fixed") document.body.style.position = "";
    const htmlCs = getComputedStyle(document.documentElement);
    if (htmlCs.overflow === "hidden") document.documentElement.style.overflow = "";
    return hits;
  });

  for (const r of removed) actions.push(`removed overlay ${r}`);

  return actions;
}

async function preScroll(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const step = window.innerHeight;
    const total = document.documentElement.scrollHeight;
    for (let y = 0; y < total; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 150));
  });
}

async function fetchBlockedStylesheets(
  page: Page,
  urls: string[],
  warnings: string[],
): Promise<{ fontFaces: string[]; keyframes: string[] }> {
  const fontFaces: string[] = [];
  const keyframes: string[] = [];
  const request = page.context().request;
  const fontFaceRe = /@font-face\s*\{[^}]*\}/gi;
  const keyframesRe = /@(?:-webkit-)?keyframes\s+[a-zA-Z0-9_-]+\s*\{(?:[^{}]*\{[^}]*\}\s*)+\}/gi;
  for (const url of urls) {
    try {
      const res = await request.fetch(url, { timeout: 15_000 });
      if (!res.ok()) {
        warnings.push(`stylesheet ${res.status()} ${url}`);
        continue;
      }
      const text = await res.text();
      for (const match of text.matchAll(fontFaceRe)) {
        const rule = match[0].replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (_, raw: string) => {
          try {
            const abs = new URL(raw.trim(), url).toString();
            return `url("${abs}")`;
          } catch {
            return `url("${raw}")`;
          }
        });
        fontFaces.push(rule);
      }
      for (const match of text.matchAll(keyframesRe)) {
        keyframes.push(match[0]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`stylesheet fetch failed ${url}: ${msg}`);
    }
  }
  return { fontFaces, keyframes };
}

export async function scrapeUrl(opts: ScrapeOptions): Promise<ScrapeResult> {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: opts.width, height: opts.heightHint ?? 900 },
    userAgent: opts.userAgent,
    deviceScaleFactor: 1,
    javaScriptEnabled: true,
  });
  const page = await context.newPage();

  try {
    await page.goto(opts.url, { waitUntil: "networkidle", timeout: 45_000 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await browser.close();
    throw new Error(`navigation failed for ${opts.url}: ${msg}`);
  }

  if (opts.wait) {
    try {
      await page.waitForSelector(opts.wait, { timeout: 15_000 });
    } catch {
      // non-fatal
    }
  }
  if (opts.waitMs > 0) {
    await page.waitForTimeout(opts.waitMs);
  }

  let dismissActions: string[] = [];
  if (opts.dismissPopups) {
    dismissActions = await dismissOverlays(page);
    if (dismissActions.length > 0) {
      await page.waitForTimeout(300);
    }
  }

  await preScroll(page);

  const tree = await page.evaluate(scrapeInPage, {
    maxNodes: opts.maxNodes,
    baseUrl: opts.url,
  });

  if (tree.blockedStylesheets.length > 0) {
    const fetched = await fetchBlockedStylesheets(page, tree.blockedStylesheets, tree.warnings);
    tree.fontFaces.push(...fetched.fontFaces);
    tree.keyframes.push(...fetched.keyframes);
  }

  for (const a of dismissActions) tree.warnings.push(a);

  return { tree, browser, context, page };
}
