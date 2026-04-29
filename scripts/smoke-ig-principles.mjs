// Run against the USER's actual board, ig-principles.jsx. Mirrors their
// real scenario: 4 cards rendered from <div key={p.n}>. Test that a
// full end-to-end save with instanceKey="01" leaves cards 02/03/04
// untouched. No synthetic source — use their file as-is.

import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { resolve, join } from "node:path";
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

const port = 9475;
const boardPath = join(CWD, "boards/ig-principles.jsx");
const backup = await fs.readFile(boardPath, "utf8");

const server = spawn(process.execPath, [CLI, "serve", "--port", String(port)], {
  cwd: CWD,
  env: { ...process.env, OPENDESIGNR_NO_SKILLS: "1" },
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

  // Install chat-ui.js into the iframe context? No — we're on the canvas page
  // directly, chat-ui.js is loaded automatically. Read fiber keys + repeated
  // loc on the 4 cards.
  // Pick the card outer div (the one with <div key={p.n}>) — in
  // ig-principles.jsx that's loc 51:10. This mirrors what the user
  // would get by clicking directly on a card in tweak mode.
  const discover = await page.evaluate(() => {
    const loc = "boards/ig-principles.jsx:51:10";
    const targets = Array.from(document.querySelectorAll(`[data-bw-loc="${loc}"]`));
    if (targets.length === 0) return { error: "no card divs at " + loc };
    function getKey(el) {
      for (const k of Object.keys(el)) {
        if (k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")) {
          const fib = el[k];
          if (fib && fib.key != null) return String(fib.key);
          return null;
        }
      }
      return null;
    }
    const keys = targets.map((t, i) => ({ idx: i, key: getKey(t), transform: getComputedStyle(t).transform }));
    return { loc, count: targets.length, keys };
  });
  console.log("DISCOVER", JSON.stringify(discover, null, 2));
  if (discover.error) throw new Error(discover.error);

  // Patch with instanceKey="01".
  const resp = await fetch(`http://localhost:${port}/__opendesignr/patch-style`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      board: "ig-principles",
      patches: [{
        hint: { loc: discover.loc, text: null },
        styles: { transform: "rotate(-45deg)" },
        instanceKey: "01",
      }],
    }),
  });
  const body = await resp.json();
  console.log("PATCH", body);
  if (!body.ok) throw new Error("patch failed: " + JSON.stringify(body));

  // Show the patched source line.
  const src = await fs.readFile(boardPath, "utf8");
  const lineIdx = src.split("\n").findIndex((l) => /bw:ov|=== "01"|\(\(p\.n\) === /.test(l));
  console.log("patched line:", lineIdx + 1, src.split("\n")[lineIdx]?.slice(0, 200));

  // Wait for soft reload.
  await page.waitForTimeout(800);
  const after = await page.evaluate((loc) => {
    const targets = Array.from(document.querySelectorAll(`[data-bw-loc="${loc}"]`));
    function getKey(el) {
      for (const k of Object.keys(el)) {
        if (k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")) {
          const fib = el[k];
          if (fib && fib.key != null) return String(fib.key);
          return null;
        }
      }
      return null;
    }
    return targets.map((t) => ({ key: getKey(t), transform: getComputedStyle(t).transform }));
  }, discover.loc);
  console.log("AFTER_TRANSFORMS", after);

  // Correct assertion: "isolated" means card 01's transform differs
  // from baseline AND cards 02/03/04 stayed equal to their baseline.
  const baselineByKey = Object.fromEntries(discover.keys.map((e) => [e.key, e.transform]));
  const afterByKey = Object.fromEntries(after.map((e) => [e.key, e.transform]));
  const card01Changed = afterByKey["01"] !== baselineByKey["01"];
  const othersStayed = ["02", "03", "04"].every((k) => afterByKey[k] === baselineByKey[k]);
  console.log("TEST card 01 changed:", card01Changed, baselineByKey["01"], "→", afterByKey["01"]);
  console.log("TEST cards 02/03/04 stayed on baseline:", othersStayed);
  if (card01Changed && othersStayed) console.log("✓ PASS — per-key isolation works on ig-principles.jsx");
  else { console.log("✗ FAIL — isolation did NOT work on real board"); process.exitCode = 1; }

  await browser.close();
} finally {
  // Restore the board so we don't leave an override in the user's canvas.
  await fs.writeFile(boardPath, backup, "utf8");
  server.kill("SIGTERM");
}
