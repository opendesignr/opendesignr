// Introspect React fibers on the real ig-principles board so we understand
// exactly where the key prop lives in the fiber tree. We'll walk the whole
// .return chain of a known card div and print key/type/props at each step.

import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { chromium } from "playwright";

const CLI = resolve("dist/cli.js");
const CWD = "/Volumes/T7/github/opendesignr-canvas";

async function waitForServer(port, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(`http://localhost:${port}/`); if (r.ok) return true; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

const port = 9476;
const server = spawn(process.execPath, [CLI, "serve", "--port", String(port)], {
  cwd: CWD, env: { ...process.env, OPENDESIGNR_NO_SKILLS: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stderr.on("data", (d) => process.stderr.write("[srv] " + d));

try {
  if (!(await waitForServer(port))) throw new Error("server did not start");
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("[pageerror]", e.message));
  await page.goto(`http://localhost:${port}/?board=ig-principles`);
  await page.waitForFunction(() => document.getElementById("root")?.children?.length > 0, { timeout: 12000 });

  const result = await page.evaluate(() => {
    // Find a card div: stamped with boards/ig-principles.jsx:51:10 (the map child)
    const cards = Array.from(document.querySelectorAll('[data-bw-loc="boards/ig-principles.jsx:51:10"]'));
    if (cards.length === 0) return { error: "no cards found at 51:10" };
    const results = [];
    for (const card of cards) {
      let fiberKey = null;
      for (const k of Object.keys(card)) {
        if (k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")) {
          fiberKey = k; break;
        }
      }
      if (!fiberKey) { results.push({ error: "no fiber key on DOM" }); continue; }
      let fiber = card[fiberKey];
      const chain = [];
      let steps = 0;
      while (fiber && steps < 20) {
        steps++;
        const props = fiber.memoizedProps || fiber.pendingProps || {};
        chain.push({
          step: steps,
          key: fiber.key,
          typeOf: typeof fiber.type,
          typeName: typeof fiber.type === "function"
            ? (fiber.type.name || "anon")
            : String(fiber.type).slice(0, 30),
          stamp: props["data-bw-loc"] || null,
          hasKey: props.key !== undefined,
        });
        fiber = fiber.return;
      }
      results.push({ dom_tag: card.tagName, chain });
    }
    return { results };
  });
  console.log(JSON.stringify(result, null, 2));

  await browser.close();
} finally {
  server.kill("SIGTERM");
}
