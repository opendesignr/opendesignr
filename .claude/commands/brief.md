---
description: Turn a rough task description into a Goal / Constraints / Acceptance Criteria brief before starting work
argument-hint: <rough task description>
---

The user gave you a task at varying levels of detail in `$ARGUMENTS`. Your job here is **not to start coding** — it is to draft a proper brief first, get the user's approval, and then proceed.

This is the Boris Cherny / Cat Wu pattern for Opus 4.7: the model performs best when treated as a delegate, not a pair-programmer. A brief upfront avoids 80% of the back-and-forth corrections.

## Steps

1. **Read the rough request** — `$ARGUMENTS`. If it's empty, ask the user what they want to do.

2. **Investigate the codebase enough to draft realistic constraints.** Don't fly blind — spend 30-60 seconds searching for relevant files. Look for:
   - The file(s) the change probably touches
   - Any nearby CLAUDE.md guidance
   - Load-bearing constraints in the codebase (e.g. opendesignr's "no Babel server-side", "zero-build canvas", "stdout is sacred for MCP")
   - Existing similar patterns the change should match

   Use Grep / Glob / Read aggressively. This investigation cost pays back 10x in the implementation phase.

3. **Draft the brief** in this exact structure. Output it as a markdown block:

   ```markdown
   ## Brief

   **Goal:** <one sentence — what success looks like in plain language>

   **Constraints:**
   - <hard constraint 1 — usually a "don't touch X" or "must use Y">
   - <constraint 2>
   - <constraint 3>

   **Acceptance criteria:**
   - <verifiable check 1 — automated where possible>
   - <verifiable check 2>
   - <verifiable check 3>
   ```

   Rules for each section:
   - **Goal** — one sentence, no jargon, observable from outside. Bad: "refactor the parser." Good: "the parser handles JSX with nested fragments without throwing."
   - **Constraints** — what *not* to do, what *must* be preserved. Pull these from CLAUDE.md and the codebase patterns. Don't invent constraints — only include real ones.
   - **Acceptance criteria** — how you'll know it's done. At least one should be runnable (`npm run check`, a specific test, a visual check via Chrome extension). Avoid vague criteria like "works correctly."

4. **Ask the user to review the brief.** Show the brief, then ask:
   > "Bu brief doğru mu? Eklenecek/çıkarılacak bir şey var mı? `onayla` dersen plan mode'a geçip implementation planını çıkaracağım."

5. **Wait for user approval.** Do not start coding. If they push back, revise the brief and ask again.

6. **After brief approval — enter plan mode.** Call `EnterPlanMode`. Then, treating the brief as a contract, draft the implementation plan:
   - Which files you'll touch and in what order
   - Specific functions/sections to add or change
   - Which acceptance criterion each step satisfies
   - Any open questions that the brief didn't answer

   The plan describes **HOW**; the brief describes **WHAT** and **DONE-WHEN**. Don't repeat the brief — reference it.

7. **Present the plan via `ExitPlanMode`.** This is the second gate. The user reviews the plan and approves it (or sends you back to revise).

8. **After plan approval**, implement using the brief as your contract:
   - Don't drift outside the constraints
   - When you finish, verify against each acceptance criterion explicitly — name each one and report pass/fail
   - If you discover a constraint is wrong mid-way, stop and tell the user before continuing

## Two gates, two questions

| Gate | Artifact | Question |
|---|---|---|
| 1 | Brief | "NE yapacağız ve BİTTİ neye derecek?" |
| 2 | Plan | "NASIL yapacağız?" |

Skipping the brief gate means starting with HOW before WHAT is settled. Skipping the plan gate means letting the model freelance the approach.

## What this is NOT

- Not a TODO list — keep it ≤3 items per section, otherwise the task is too big and should be split
- Not for trivial tasks ("rename this var", "fix this typo") — for those, just do it. `/brief` is for tasks that take more than ~15 minutes.
- Not redundant with plan mode — the brief is the contract, plan mode produces the plan against it. They compose; they don't replace.

## Example output (for reference)

User says: `/brief chat drawer açılınca sayfa kayıyor, fix et`

You investigate, then output:

```markdown
## Brief

**Goal:** Chat drawer açıldığında ana canvas yatay olarak kaymıyor — drawer overlay olarak gelir, layout'u itmez.

**Constraints:**
- Sadece `src/server/chat-ui/shell.ts` ve onun importları
- Drawer kapalı durumdaki mevcut layout korunacak
- CSS-only çözüm — yeni JS layout math yok

**Acceptance criteria:**
- Drawer açık/kapalı geçişlerinde board iframe'leri 0px kayıyor (Chrome extension ile DOM ölç)
- Drawer trigger'a 5 kez hızlı basınca animasyon glitch yok
- `npm run typecheck` geçiyor
```

> Bu brief doğru mu? Eklenecek/çıkarılacak bir şey var mı? `onayla` dersen başlıyorum.
