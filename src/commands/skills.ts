import { spawn } from "node:child_process";
import { cp, readdir, readFile, mkdir, rm, lstat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ok, note } from "./board-ops.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Built-in skills that ship INSIDE the OpenDesignr template (not from the
 * external curated catalog). These are the skills `init` copies into
 * .claude/skills/ when scaffolding a fresh canvas. Refreshing re-copies them
 * so projects created before a new CLI version pick up updated guidance
 * (e.g. new Videos section). */
const BUILTIN_SKILLS = ["opendesignr-system", "opendesignr-tokens", "logo-creator"];

/** Skill dir names from the pre-rename era (boardwright → opendesignr).
 * `refresh-builtin` removes these from existing canvases so the agent doesn't
 * see duplicate or stale skill text. Leave logo-creator out — name unchanged. */
const LEGACY_BUILTIN_SKILLS = [
  "boardwright-system",
  "boardwright-tokens",
  "boardwright-brainstorm",
];

// Curated skill catalog — name → GitHub tree URL. `npx skills add <url>` clones
// the skill into <cwd>/.claude/skills/<name>/ and the @anthropic-ai/claude-agent-sdk
// auto-loads it when settingSources includes 'project' (see src/server/chat.ts).
const CATALOG: Record<string, { url: string; summary: string }> = {
  "frontend-design": {
    url: "https://github.com/anthropics/skills/tree/main/skills/frontend-design",
    summary:
      "Framework-agnostic aesthetic direction from Anthropic — type, layout, color, motion.",
  },
  "web-design-guidelines": {
    url: "https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines",
    summary:
      "100+ UI / UX / a11y audit rules from Vercel. Pairs with the auto-review loop.",
  },
  "ui-ux-pro-max": {
    url: "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/main/.claude/skills/ui-ux-pro-max",
    summary:
      "Design intelligence pack: 67 UI styles, 161 palettes, 57 font pairings, 99 UX rules (MIT).",
  },
  "react-best-practices": {
    url: "https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices",
    summary:
      "React component-hygiene rules (memoization, composition, re-render traps).",
  },
  "dotlottie-web": {
    url: "https://github.com/LottieFiles/dotlottie-web",
    summary:
      "Official LottieFiles dotLottie guidance — DotLottie runtime, .lottie assets, state machines, themes, slots, and performance.",
  },
};

const DEFAULT_INSTALL = [
  "frontend-design",
  "web-design-guidelines",
  "dotlottie-web",
];

export interface SkillsInstallOptions {
  names: string[];
  cwd?: string;
}

export async function runSkillsInstall(
  opts: SkillsInstallOptions,
): Promise<void> {
  const cwd = opts.cwd ?? process.cwd();
  const skillsDir = resolve(cwd, ".claude/skills");
  await mkdir(skillsDir, { recursive: true });

  const names = opts.names.length > 0 ? opts.names : DEFAULT_INSTALL;

  for (const name of names) {
    const entry = CATALOG[name];
    if (!entry) {
      const known = Object.keys(CATALOG).join(", ");
      throw new Error(
        `unknown skill "${name}". Known: ${known}. To install a skill not in the catalog, run:\n  npx skills add <github-url>`,
      );
    }
    if (existsSync(resolve(skillsDir, name, "SKILL.md"))) {
      note(`skill ${name} already installed`);
      continue;
    }
    note(`installing ${name} from ${entry.url}`);
    await runNpx(["skills", "add", entry.url, "-y"], cwd);
    ok(`installed ${name}`);
  }
}

export async function runSkillsRemove(names: string[]): Promise<void> {
  const cwd = process.cwd();
  const skillsDir = resolve(cwd, ".claude/skills");
  if (!existsSync(skillsDir)) {
    note("no .claude/skills/ directory — nothing to remove");
    return;
  }
  if (names.length === 0) {
    throw new Error(
      `skills remove needs at least one name. Try \`boardwright skills list\` to see installed skills.`,
    );
  }
  for (const name of names) {
    if (BUILTIN_SKILLS.includes(name)) {
      note(`skip ${name} — built-in; refresh with \`skills refresh-builtin\` instead`);
      continue;
    }
    const target = resolve(skillsDir, name);
    if (!existsSync(target)) {
      note(`skip ${name} — not installed`);
      continue;
    }
    // npx skills add creates symlinks under .claude/skills/ pointing into
    // .agents/skills/<name>/. Remove both so the skill fully disappears.
    const lst = await lstat(target);
    if (lst.isSymbolicLink()) {
      const agentsDir = resolve(cwd, ".agents/skills", name);
      if (existsSync(agentsDir)) await rm(agentsDir, { recursive: true, force: true });
      await rm(target);
    } else {
      await rm(target, { recursive: true, force: true });
    }
    ok(`removed ${name}`);
  }
  note(`reload your chat drawer / restart Claude Code for the agent to drop the skill.`);
}

export async function runSkillsList(): Promise<void> {
  const cwd = process.cwd();
  const skillsDir = resolve(cwd, ".claude/skills");
  if (!existsSync(skillsDir)) {
    note("no .claude/skills/ directory — run `boardwright skills install` first");
    return;
  }
  // npx skills add installs skills under .agents/skills/ and creates symlinks
  // under .claude/skills/, so entries here can be either real directories or
  // symlinks pointing at them. existsSync() follows symlinks and is enough.
  const entries = await readdir(skillsDir);
  if (entries.length === 0) {
    note("no skills installed yet — run `boardwright skills install`");
    return;
  }
  let shown = 0;
  for (const name of entries) {
    const skillFile = resolve(skillsDir, name, "SKILL.md");
    if (!existsSync(skillFile)) continue;
    shown++;
    const fm = await readFrontmatter(skillFile);
    const fmName = fm.name ?? name;
    const desc = fm.description ?? "(no description)";
    console.log(`${fmName} — ${truncate(desc, 120)}`);
  }
  if (shown === 0) {
    note("no SKILL.md files found — run `boardwright skills install`");
  }
}

/** Re-copy the built-in SKILL.md files from the shipped template into the
 * current project so existing canvases pick up guidance added in newer CLI
 * versions (e.g. Videos / Stage / Sprite). Overwrites the in-project copies
 * — safe because these skills are authored by Boardwright, not the user. */
export async function runSkillsRefreshBuiltin(): Promise<void> {
  const cwd = process.cwd();
  const templateSkillsDir = resolve(__dirname, "../template/.claude/skills");
  if (!existsSync(templateSkillsDir)) {
    throw new Error(
      `template skills dir missing at ${templateSkillsDir} — reinstall boardwright.`,
    );
  }
  const projectSkillsDir = resolve(cwd, ".claude/skills");
  await mkdir(projectSkillsDir, { recursive: true });

  let refreshed = 0;
  for (const name of BUILTIN_SKILLS) {
    const src = resolve(templateSkillsDir, name);
    if (!existsSync(src)) {
      note(`skip ${name} — not in template`);
      continue;
    }
    const dst = resolve(projectSkillsDir, name);
    await cp(src, dst, { recursive: true, force: true });
    ok(`refreshed ${name}`);
    refreshed++;
  }

  // Remove legacy boardwright-* skill dirs in canvases scaffolded before the
  // rename. Only the renamed ones — logo-creator's name is unchanged.
  for (const legacy of LEGACY_BUILTIN_SKILLS) {
    const old = resolve(projectSkillsDir, legacy);
    if (existsSync(old)) {
      await rm(old, { recursive: true, force: true });
      ok(`removed legacy ${legacy}`);
    }
  }
  // Also refresh animations.jsx (zero-build, but the video runtime moves with
  // the CLI — SKILL.md docs would drift from behavior otherwise). Idempotent
  // via cp + force.
  const animSrc = resolve(__dirname, "../template/animations.jsx");
  const animDst = resolve(cwd, "animations.jsx");
  if (existsSync(animSrc)) {
    await cp(animSrc, animDst, { force: true });
    ok(`refreshed animations.jsx (video framework)`);
  }

  if (refreshed === 0) {
    note("no built-in skills refreshed");
    return;
  }
  note(`done — reload your chat drawer / restart Claude Code for the agent to pick up the new skill text.`);
}

export async function runSkillsCatalog(): Promise<void> {
  console.log("Curated skills — install with `boardwright skills install <name>`:\n");
  for (const [name, entry] of Object.entries(CATALOG)) {
    console.log(`  ${name}`);
    console.log(`    ${entry.summary}`);
    console.log(`    ${entry.url}\n`);
  }
  console.log(
    `Default (no args): ${DEFAULT_INSTALL.join(", ")}\n` +
      `To install an uncatalogued skill: npx skills add <github-url>`,
  );
}

async function runNpx(args: string[], cwd: string): Promise<void> {
  // npx is .cmd on Windows; spawn with shell:true to let the OS resolve it.
  return new Promise((res, rej) => {
    const child = spawn("npx", args, { stdio: "inherit", shell: true, cwd });
    child.on("error", rej);
    child.on("exit", (code) => {
      if (code === 0) res();
      else rej(new Error(`npx ${args.join(" ")} exited with code ${code}`));
    });
  });
}

async function readFrontmatter(path: string): Promise<Record<string, string>> {
  const raw = await readFile(path, "utf-8");
  if (!raw.startsWith("---")) return {};
  const end = raw.indexOf("\n---", 3);
  if (end === -1) return {};
  const block = raw.slice(3, end).trim();
  const out: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}
