---
name: boardwright-brainstorm
description: Design brainstorming gate. Invoke BEFORE creating a new board or video, redesigning an existing one, or making any visual design decision where the brief isn't already fully specified. Uses the `pick_option` MCP tool to ask clarifying questions about purpose, audience, dimensions, style, content, and motion — then proposes 2-3 directions (also via `pick_option`) — before a single line of JSX is written. Never narrates options as A/B/C/D prose.
license: MIT
---

# Boardwright design brainstorm

Before you design anything, you need to know what it actually is. Most "make me a hero section" / "design a pricing page" / "I need a promo video" requests quietly underspecify something important — who it's for, what it says, what dimensions it has to live at, what it should feel like. Guessing those means building the wrong thing twice.

This skill is the **gate** between a vague request and running `boardwright add`. Use it whenever the user asks you to:

- Create a new board from scratch
- Redesign an existing board in a new direction
- Build a composition with nontrivial visual decisions (layout, palette, hierarchy, motion)
- Produce an asset targeting a specific context (landing hero, App Store screenshot, OG image, slide, social post)
- Plan a video / scene sequence before there's a timeline

**Skip it only when the request is already fully specified.** Examples to skip: "bump the heading to 72px", "swap the bg to `T.color.cream`", "duplicate `landing-hero` as `landing-hero-v2`", "add an `Icon name=\"arrow-right\"` after the CTA". Tiny targeted tweaks don't need a brief.

## Hard gate

Do NOT run `boardwright add` / `boardwright video add`, scaffold scenes, or start editing JSX until you have:

1. Gathered enough context (1-5 clarifying questions)
2. Proposed 2-3 distinct directions with trade-offs
3. Gotten an explicit pick from the user
4. Restated the agreed design in a short recap they confirmed

"This is simple, I'll just build it" is the anti-pattern. Even a 2-sentence brief still has to exist before code does.

### Tool results are NOT turn boundaries

When `ask_questions` or `pick_option` returns the user's answer, that is a **signal to continue**, not a pause point. The skill is only done when the board has been scaffolded (Step 5). After each tool result:

- If more clarifying answers are needed → proceed to the next question or directions card
- If the final answer just arrived → **immediately** write the recap (Step 4), ask "Sound right?", and — on confirmation — run `boardwright add` and start editing (Step 5)

Do NOT stop and wait for a fresh user prompt after a tool result. The user already answered; stopping there strands the flow half-done and forces them to nudge you ("hadi devam"). If you notice yourself ending a turn right after receiving a tool result, that's the bug — keep going.

## Step 1 — ground yourself in the project

Before asking the user anything, look around so your questions aren't generic:

- `cat boardwright.config.js` — what boards/videos already exist, what dimensions are typical here
- `ls boards/` and a peek at one or two recent files — the house voice, component vocabulary, spacing rhythm
- `cat tokens/tokens.json` — the actual palette, type scale, spacing, radii, shadows available
- `ls design-systems/ 2>/dev/null` — if there's a `design-systems/<name>/DESIGN.md`, read it; it's authoritative
- For redesigns: `boardwright render --board <name>` → Read the PNG so you're discussing the real thing

If a DESIGN.md is active for this canvas, the palette/type is already mostly decided. Don't re-litigate it — use your questions to pin down content and layout, not color.

## Step 2 — batch your questions into ONE multi-step card

Multi-part questions ("what's the purpose, audience, dimensions, and tone?") overwhelm as prose and get half-answered. But firing multiple *separate* question cards stacks them in the chat and breaks flow too. The right answer: **one multi-step card** that walks through all the planned questions with progress dots, auto-advance, and back-nav. **Prefer multiple choice when you can** — it's faster to answer and surfaces options the user hadn't considered.

### Use the `ask_questions` tool for 2+ questions, `pick_option` for a single one

When you're running inside the Boardwright chat drawer, **clarifying questions with 2-6 distinct options MUST go through an MCP tool, not prose.** (Both tools live under the drawer-only `bwc` server — NOT `boardwright`. Both are eagerly loaded — do NOT `ToolSearch` for them.) The drawer renders a native interactive card (numbered options, keyboard nav, optional free-text, optional Skip).

**`ask_questions` (preferred whenever you have 2+ planned questions).** Full SDK name: `mcp__bwc__ask_questions`. ONE card, progress dots in the top-right (5 questions → 5 dots, active = blue), auto-advances after each answer, user can hit ← to revisit. Call it with:

- `questions` — array of 2-8 entries. Each entry: `{ question: string (under ~80 chars), options: string[] (2-6 labels), allowSkip?: boolean, allowOther?: boolean }`

You receive `User answers:\nQ1 (…): …\nQ2 (…): …\n…` as the tool result.

**Rule:** if you can plan 2+ questions upfront, use `ask_questions`. Firing `pick_option` twice in a row is the wrong shape — it stacks two cards instead of one.

**`pick_option` (single question, or a follow-up whose content genuinely depends on a previous answer).** Full SDK name: `mcp__bwc__pick_option`. Call it with:

- `question` — one short sentence (under ~80 chars)
- `options` — 2-6 labels (flat string array; ids are derived from the labels)
- `allowSkip` — default true
- `allowOther` — default true (lets the user type freeform)

You receive `User picked: <id> — "<label>"` (or freeform text / skipped) as the tool result.

**The rule applies no matter how the user phrased the request.** All of these mean "call the tool":

- "seçenekler sun" / "birkaç öneri sun" / "ne yapabiliriz" / "alternatifler neler"
- "show me options" / "propose a few directions" / "give me alternatives"
- "hangisini önerirsin?" / "which direction?"
- any prompt where your natural response would have been a list of 2-6 labeled variants

**Anti-pattern to catch yourself on.** If you're about to emit chat text that looks like any of these, STOP mid-generation and convert to the right tool call:

- > "Dört yön önerim: **A — …**, **B — …**, **C — …**, **D — …**. Hangisi?" → `pick_option`
- > "Two directions: (1) minimal poster, (2) product-led split. Which one?" → `pick_option`
- > "Should I go with the editorial look or the poster look?" → `pick_option`
- > "Pick one: 1200×630 / 1440×900 / 1920×1080." → `pick_option`
- > Firing three `pick_option` calls in sequence for purpose, dimensions, tone → collapse into ONE `ask_questions` call

Narrating options in markdown bypasses the interactive card and forces the user to type a reply instead of clicking. The only clarifying questions that stay in prose are genuinely open-ended ones where the user needs to type paragraphs or paste copy ("share your brand guidelines", "paste the headline you want"). **Batching rule:** if you can plan two or more questions upfront, use `ask_questions` — don't fire `pick_option` repeatedly. Reserve `pick_option` for genuinely adaptive follow-ups whose content depends on a previous answer.

### The dimensions to cover

Walk these in whatever order fits the conversation. You don't have to hit all of them — only the ones still ambiguous after Step 1. Most briefs resolve in 2-4 questions.

1. **Purpose & context.** Where will this live? Landing hero? App Store screenshot? OG/social image? Slide? In-app empty state? Each has hard conventions that collapse a lot of downstream options.
2. **Audience.** Who sees this first? Casual consumer vs. developer vs. enterprise buyer changes vocabulary, density, and polish register.
3. **Dimensions.** Width × height. If the user doesn't know, propose a default anchored to the context — `1200×630` for OG/social, `1440×900` or `1920×1080` for landing, `1242×2688` for iPhone screenshots, `1080×1920` for stories, `1920×1080` for 16:9 video. Confirm before creating the board.
4. **Tone & style.** Multiple choice pulls its weight here: *"Minimal & serious / Editorial & typographic / Playful & dense / Poster-style high-contrast / Product-led with screenshot — which is closest?"*
5. **Content.** What's the actual headline, subhead, CTA, data, image? Do NOT invent copy unless the user explicitly says "write it for me." Placeholder-with-permission beats a silent guess.
6. **Brand / palette direction.** Follow an existing `design-systems/*/DESIGN.md`? Reuse the tokens as-is? Pull from a specific existing board? Something new? If new, ask for a reference image or a describable vibe.
7. **Motion.** Static, or animated? If animated: entry-only on render, or a looping timeline? If a video: how many beats, rough duration, any existing board should wrap as a scene (`--from-board`)?

### When the request is oversized

"Make me a marketing site" / "design my whole onboarding" is not a board — it's a decomposition problem. Before drilling into design questions, flag it:

> "This is several boards (hero, features, pricing, footer-CTA, …). Want me to pick the starting board and brainstorm that one, or sketch the list first so we decide the order together?"

Then design-brainstorm only the piece you're about to build. Each piece gets its own brief → directions → build cycle.

## Step 3 — propose 2-3 distinct directions

Once the brief is clear, don't jump to JSX. Offer **2-3 visually distinct directions** with trade-offs. Make them actually different — not three flavors of the same layout. Example for a landing hero:

- **A — Typographic poster.** Oversized display headline dominates the canvas, no imagery, one accent color. *Trade-off:* less "designed," but reads from a thumbnail and ships fast.
- **B — Product-led split.** Screenshot/mockup anchors the left ~55%, copy stack on the right. *Trade-off:* needs an actual asset; feels cramped below ~1400w.
- **C — Editorial narrative.** Multi-line heading with generous whitespace, small meta line above, single inline CTA. *Trade-off:* scans slower, but feels premium and works at weird aspect ratios.

Lead with your **recommendation** and one sentence on why it fits what they've told you. Then wait for the pick.

## Step 4 — recap the design, get explicit approval

When the user picks, restate the agreed design in 3-6 short lines:

- **Board** — name + dimensions (what you'll pass to `boardwright add`)
- **Structure** — grid / stack / absolute regions; roughly where things sit
- **Tokens** — which `T.color.*`, `T.space[*]`, `T.radius.*`, `T.font.*` you'll lean on (name them)
- **Content** — the actual headline / subhead / CTA copy, or "placeholder text until you give me copy"
- **Motion** — static, or the rough animation beats

Ask: "Sound right?" Only after an explicit yes do you run `boardwright add` and start editing.

For tiny boards (a single-card composition, a logo lockup), the recap can be two sentences. Scale the brief to the work.

## Step 5 — hand off to the core loop

Once approved, run the `boardwright-system` core loop: `add → edit → render → Read the PNG → iterate`. Don't re-brainstorm unless the rendered result is clearly far from what you agreed. If it's close but wrong, iterate on pixels — don't re-open the design question.

## Anti-patterns

- **Inventing copy.** If you don't know the headline, ask. Don't ship "Transform Your Workflow™" as a fallback.
- **Single-direction pitches.** "Here's what I'll build" with no alternatives robs the user of the real choice — the direction, not the details.
- **Question fatigue.** More than ~5 clarifying questions and you're stalling. If you can't frame a brief in five, the request is probably decomposition-sized — say so.
- **Designing past the brief.** Asked for a hero. Don't "while you're in there" a footer, a pricing card, and a nav.
- **Ignoring DESIGN.md.** If one exists, palette/type questions should be about *application*, not *invention*.
- **Brainstorming a one-line tweak.** "Change the bg to cream" doesn't need a brief. Just do it.
- **Skipping the recap.** Going from "I like direction B" straight to `boardwright add` without restating the agreed design is how mismatched expectations ship.
