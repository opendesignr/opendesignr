---
description: Verify boardwright end-to-end — CLI checks + live browser render via Chrome extension
---

Run the full verification chain for boardwright: CLI-level checks first, then live browser verification via the Chrome extension. Stop at the first failure and report what broke.

## Phase 1 — CLI checks

1. Run `npm run check` from the repo root. This is a composite that chains:
   - `npm run typecheck` (tsc --noEmit, strict mode)
   - `npm run test:unit` (vitest run)
   - `npm run build` (tsup → dist/cli.js)
   - `npm run test:smoke` (scripts/smoke-refactor.mjs — scaffolds a throwaway canvas, runs init, renders a board)

2. If `npm run check` fails, **stop here**. Do not start the dev server or open a browser. Identify which sub-step failed (typecheck / unit / build / smoke), read the error, and report with a concrete next step (e.g. "tsc error in src/server/dev-server.ts:42 — fix this first").

## Phase 2 — Live browser verification (Chrome extension)

Only run this if Phase 1 passed and the user has a canvas project (`boardwright.config.js` somewhere reachable). Skip otherwise.

3. Pick a canvas project to test against. Default order:
   - The user's most recently used canvas (ask if unclear)
   - `/Users/ahmetgul/Documents/github/boardwright/boardwright-canvas` if it exists
   - As a last resort, scaffold a throwaway with `node dist/cli.js init /tmp/bw-verify-$(date +%s)`

4. Start the dev server **in the background** from the canvas dir:
   ```bash
   cd <canvas-dir> && node /Users/ahmetgul/Documents/github/boardwright/dist/cli.js serve
   ```
   Use `run_in_background: true`. Capture the URL it prints (typically `http://localhost:9000` range).

5. Use the Chrome extension to open the overview URL and verify visually:
   - Page loads without a console error
   - At least one board iframe renders content (not blank, not "Failed to load")
   - The chat drawer toggles open/closed (if you changed anything in `chat-ui` or `chat.ts`)
   - If you touched `dev-server.ts` reload logic, edit a file in the canvas (e.g. tweak a token) and confirm the soft-reload fires without a full page reload

6. **Always kill the dev server before reporting**, even on failure:
   ```bash
   # Find and kill the background process
   ```

## Phase 3 — Report

Two lines max: pass/fail + the most important detail. If the browser caught something the CLI didn't, name the specific symptom (console error, blank iframe, broken reload) — that's the bug worth fixing.

## Why both phases

Boris's #1 tip: give Claude a way to verify its work. CLI checks catch type drift, regressions, and bundling issues. The browser catches what CLI cannot — runtime errors in the Babel-in-browser pipeline, broken JSX in user boards, SSE reload regressions, iframe layout breakage. Boardwright is a browser-only canvas at runtime; verifying without a real browser is a half-measure.

Don't substitute partial verifications (just `tsc`, just `build`) for the full chain. And don't skip Phase 2 just because Phase 1 is green — the smoke test scaffolds a canvas but doesn't open it in a real browser.
