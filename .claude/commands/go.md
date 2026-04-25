---
description: Verify, simplify, and prepare a PR for the current changes
---

The "ship it" composite. Run after finishing a change to take it through verification → cleanup → PR.

## Steps

1. **Verify** — run `/verify` (it'll execute `npm run check`). If it fails, stop here and report. Do not proceed to simplify or PR until verification is green.

2. **Simplify** — invoke the `/simplify` skill on the changed code. This reviews the diff for reuse, quality, and CLAUDE.md compliance. Apply its suggestions, then re-run `/verify` to make sure nothing broke.

3. **PR prep** — once green and simplified:
   - Run `git status` and `git diff` to see what's changed
   - Look at recent commits with `git log --oneline -10` to match the repo's commit message style
   - Draft a commit message focusing on *why* (1-2 sentences)
   - **Stop and ask the user before committing or pushing.** Never auto-commit, never auto-push.

4. **After user approval**: create the commit with a HEREDOC message including the `Co-Authored-By: Claude` trailer, then optionally push and `gh pr create` if the user confirms.

## Guardrails

- If `/verify` fails twice in a row on the same step, stop and ask the user — don't keep trying random fixes.
- Never use `--no-verify` to skip pre-commit hooks. If a hook fails, fix the underlying issue.
- Don't `git add -A` — stage specific files by name to avoid committing secrets or large binaries.
