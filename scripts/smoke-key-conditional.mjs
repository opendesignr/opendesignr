// Phase E v2 smoke: per-key conditional style for .map-rendered instances.
//
// Scenario mirrors the user's ig-principles.jsx board — 4 cards rendered
// from one <div key={p.n}>. Click card "01", save a rotate, verify:
//   (a) source now contains an inline ...((p.n) === "01" ? {...} : {}) spread
//   (b) in the live DOM, only card 01 has the new transform
//   (c) cards 02/03/04 still carry the base transform

import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { resolve, join } from "node:path";
import { chromium } from "playwright";

const CLI = resolve("dist/cli.js");
const BOARD_CONTENT = `// Key-conditional override smoke board.
const { Box, Text } = window;
const T = window.TOKENS;

const PRINCIPLES = [
  { n: "01", t: "Code is the canvas",  d: "JSX is the design file.", accent: true },
  { n: "02", t: "The loop is visual",  d: "Edit. Render. Read. Refine." },
  { n: "03", t: "Tokens are law",      d: "One JSON binds every pixel." },
  { n: "04", t: "Handoff is free",     d: "JSX ports to SwiftUI." },
];

function SmokePrinciples() {
  return (
    <Box width={800} height={600} bg="#111">
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, padding: 20,
      }}>
        {PRINCIPLES.map((p) => (
          <div key={p.n} style={{
            padding: 20, borderRadius: 12,
            background: p.accent ? "#0af" : "#222",
            color: "#fff",
            transform: "rotate(0deg)",
          }}>
            <div>{p.n}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{p.t}</div>
            <Text size={12} color="#ccc">{p.d}</Text>
          </div>
        ))}
      </div>
    </Box>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<SmokePrinciples />);
`;

async function waitForServer(port, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(`http://localhost:${port}/`); if (r.ok) return true; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function main() {
  const cwd = process.env.TDIR;
  if (!cwd) throw new Error("TDIR env required");

  const boardPath = join(cwd, "boards/principles.jsx");
  await fs.writeFile(boardPath, BOARD_CONTENT, "utf8");
  // Register board in config — scaffold's config may not list "principles".
  const configPath = join(cwd, "opendesignr.config.js");
  const configRaw = await fs.readFile(configPath, "utf8");
  if (!configRaw.includes("principles")) {
    const patched = configRaw.replace(/boards\s*:\s*\[/, 'boards: [\n    { name: "principles", entry: "boards/principles.jsx", width: 800, height: 600 },');
    await fs.writeFile(configPath, patched, "utf8");
  }

  const port = 9474;
  const server = spawn(process.execPath, [CLI, "serve", "--port", String(port)], {
    cwd, env: { ...process.env, OPENDESIGNR_NO_SKILLS: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write("[srv] " + d));

  try {
    if (!(await waitForServer(port))) throw new Error("server did not start");

    // Open the board in Playwright first so we can read the repeated
    // <div key={p.n}> loc and its children's fiber keys before patching.
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error("[pageerror]", e.message));
    await page.goto(`http://localhost:${port}/?board=principles`);
    await page.waitForFunction(() => document.getElementById("root")?.children?.length > 0, { timeout: 10000 });

    const discover = await page.evaluate(() => {
      const stamped = Array.from(document.querySelectorAll("[data-bw-loc]"));
      const counts = new Map();
      for (const el of stamped) {
        const l = el.getAttribute("data-bw-loc");
        counts.set(l, (counts.get(l) || 0) + 1);
      }
      const repeated = [...counts.entries()].filter(([, n]) => n >= 2);
      // Find a repeated loc whose elements each carry a React fiber.key.
      // We'll return the loc and the list of keys per element in DOM order.
      if (repeated.length === 0) return { error: "no repeated locs" };
      // Prefer the longest/deepest loc that's repeated
      repeated.sort((a, b) => b[1] - a[1]);
      const [loc] = repeated[0];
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
      const keys = targets.map((t, i) => ({ idx: i, key: getKey(t), transform: getComputedStyle(t).transform }));
      return { loc, count: targets.length, keys };
    });
    console.log("DISCOVER", JSON.stringify(discover, null, 2));
    if (discover.error) throw new Error(discover.error);

    const keyFor01 = (discover.keys.find((e) => e.key === "01") || {}).key;
    if (!keyFor01) throw new Error("no element with fiber.key='01' found");

    // Baseline transforms before patch.
    const baselineTransforms = discover.keys.map((e) => e.transform);
    console.log("BASELINE_TRANSFORMS", baselineTransforms);

    // Apply patch with instanceKey = "01".
    const resp = await fetch(`http://localhost:${port}/__opendesignr/patch-style`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        board: "principles",
        patches: [{
          hint: { loc: discover.loc, text: null },
          styles: { transform: "rotate(-25deg)" },
          instanceKey: "01",
        }],
      }),
    });
    const body = await resp.json();
    console.log("PATCH_RESPONSE", body);
    if (!body.ok) throw new Error("patch failed: " + JSON.stringify(body));

    // Verify source.
    const src = await fs.readFile(boardPath, "utf8");
    const hasConditional = /\.\.\.\(\s*\(?\s*p\.n\s*\)?\s*===\s*"01"\s*\?/.test(src);
    if (!hasConditional) {
      console.error("SRC AFTER PATCH:\n" + src);
      throw new Error("source does not contain the expected conditional spread");
    }
    console.log("✓ source contains conditional spread for key='01'");

    // Wait for soft reload to apply then re-measure transforms.
    await page.waitForTimeout(600);
    const afterTransforms = await page.evaluate((loc) => {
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
    console.log("AFTER_TRANSFORMS", afterTransforms);

    const tfByKey = Object.fromEntries(afterTransforms.map((e) => [e.key, e.transform]));
    const t01 = tfByKey["01"];
    const t02 = tfByKey["02"];
    const t03 = tfByKey["03"];
    const t04 = tfByKey["04"];
    if (!t01 || !t02) throw new Error("could not read post-patch transforms");

    // The rotated card's matrix is NOT identity.
    const identityLike = /^matrix\(\s*1\s*,\s*0\s*,\s*0\s*,\s*1/;
    if (identityLike.test(t01)) throw new Error("card 01 transform did not change, got: " + t01);
    if (!identityLike.test(t02) || !identityLike.test(t03) || !identityLike.test(t04)) {
      throw new Error("a non-01 card also changed: 02=" + t02 + " 03=" + t03 + " 04=" + t04);
    }
    console.log("✓ card 01 rotated; 02/03/04 stayed on identity transform");
    console.log("PASS: per-key conditional style isolated the override");

    await browser.close();
  } finally {
    server.kill("SIGTERM");
  }
}

main().catch((e) => { console.error("✗ FAIL:", e); process.exit(1); });
