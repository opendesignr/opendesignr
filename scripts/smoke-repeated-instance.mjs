// Diagnostic: load ig-principles against the new build and verify
// that DOM nodes stamped with the .map()'d card div share a loc,
// so repeatedInstanceCount > 1 would kick in the banner/guard.

import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { chromium } from "playwright";

const CLI = resolve("dist/cli.js");
const CWD = "/Volumes/T7/github/boardwright-canvas";

async function waitForServer(port, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(`http://localhost:${port}/`); if (r.ok) return true; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

const port = 9473;
const server = spawn(process.execPath, [CLI, "serve", "--port", String(port)], {
  cwd: CWD,
  env: { ...process.env, BOARDWRIGHT_NO_SKILLS: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stderr.on("data", (d) => process.stderr.write("[srv] " + d));

try {
  if (!(await waitForServer(port))) throw new Error("server did not start");
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("[pageerror]", e.message));

  await page.goto(`http://localhost:${port}/?board=ig-principles`);
  await page.waitForFunction(() => document.getElementById("root")?.children?.length > 0, { timeout: 10000 });

  const diag = await page.evaluate(() => {
    // Tally locs stamped onto DOM elements, find which are shared.
    const all = Array.from(document.querySelectorAll("[data-bw-loc]"));
    const counts = new Map();
    for (const el of all) {
      const l = el.getAttribute("data-bw-loc");
      counts.set(l, (counts.get(l) || 0) + 1);
    }
    const repeated = [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
    return { total: all.length, repeated: repeated.slice(0, 10) };
  });
  console.log("DIAG", JSON.stringify(diag, null, 2));

  const cardCount = (diag.repeated.find(([l]) => /ig-principles\.jsx:51:/.test(l)) || [])[1] || 0;
  console.log("CARD_DIV_DOM_COUNT", cardCount);

  if (cardCount < 2) {
    console.log("⚠ Could not detect repeated instance at the expected card line; the board may have been edited or the DOM tree changed.");
  } else {
    console.log("✓ Detected " + cardCount + " DOM nodes sharing the card loc → repeatedInstance guard would fire.");
  }

  await browser.close();
} finally {
  server.kill("SIGTERM");
}
