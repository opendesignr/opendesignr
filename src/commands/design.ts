import { spawn } from "node:child_process";
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, relative } from "node:path";
import { ok, note } from "./board-ops.js";
import { DESIGN_CATALOG } from "./design-catalog.js";

const DESIGN_DIR = "design-systems";

const NAME_RE = /^[a-z0-9][a-z0-9.\-]*$/;

function validateName(name: string): void {
  if (!NAME_RE.test(name)) {
    throw new Error(
      `invalid name "${name}" — use lowercase letters, digits, dots, or dashes (e.g. "my-brand", "linear.app")`,
    );
  }
}

function findCatalog(slug: string): { slug: string; description: string } | null {
  return DESIGN_CATALOG.find((e) => e.slug === slug) ?? null;
}

export async function runDesignCatalog(): Promise<void> {
  console.log(
    `Curated DESIGN.md templates (${DESIGN_CATALOG.length}) — add one with \`boardwright ds add <slug>\`:\n`,
  );
  const pad = DESIGN_CATALOG.reduce((n, e) => Math.max(n, e.slug.length), 0);
  for (const e of DESIGN_CATALOG) {
    console.log(`  ${e.slug.padEnd(pad)}  ${e.description}`);
  }
  console.log(
    `\nSource: https://github.com/VoltAgent/awesome-design-md\n` +
      `Fetched on demand via \`npx -y getdesign@latest add <slug>\`.`,
  );
}

export interface DesignAddOptions {
  slug: string;
  force?: boolean;
  cwd?: string;
}

export async function runDesignAdd(opts: DesignAddOptions): Promise<void> {
  const cwd = opts.cwd ?? process.cwd();
  validateName(opts.slug);
  if (!findCatalog(opts.slug)) {
    const sample = DESIGN_CATALOG.slice(0, 6)
      .map((e) => e.slug)
      .join(", ");
    throw new Error(
      `"${opts.slug}" is not in the curated catalog. Try one of: ${sample}, ... (run \`boardwright ds catalog\` for the full list).`,
    );
  }

  const targetDir = resolve(cwd, DESIGN_DIR, opts.slug);
  const targetFile = resolve(targetDir, "DESIGN.md");
  if (existsSync(targetFile) && !opts.force) {
    throw new Error(
      `${relative(cwd, targetFile)} already exists — pass --force to overwrite.`,
    );
  }

  await mkdir(targetDir, { recursive: true });
  note(`fetching ${opts.slug} from getdesign@latest`);

  const args = [
    "-y",
    "getdesign@latest",
    "add",
    opts.slug,
    "--out",
    targetFile,
  ];
  if (opts.force) args.push("--force");
  await runNpx(args, cwd);

  if (!existsSync(targetFile)) {
    throw new Error(
      `getdesign exited without writing ${relative(cwd, targetFile)}. Check the output above.`,
    );
  }
  ok(`saved ${relative(cwd, targetFile)}`);
}

export interface DesignNewOptions {
  name: string;
  force?: boolean;
  cwd?: string;
}

export async function runDesignNew(opts: DesignNewOptions): Promise<void> {
  const cwd = opts.cwd ?? process.cwd();
  validateName(opts.name);

  const targetDir = resolve(cwd, DESIGN_DIR, opts.name);
  const targetFile = resolve(targetDir, "DESIGN.md");
  if (existsSync(targetFile) && !opts.force) {
    throw new Error(
      `${relative(cwd, targetFile)} already exists — pass --force to overwrite.`,
    );
  }

  await mkdir(targetDir, { recursive: true });
  await writeFile(targetFile, blankDesignTemplate(opts.name), "utf-8");
  ok(`scaffolded ${relative(cwd, targetFile)}`);
  note(
    `fill in the palette, type, and components — then point the chat drawer at it.`,
  );
}

export async function runDesignList(cwd?: string): Promise<void> {
  const root = cwd ?? process.cwd();
  const dsRoot = resolve(root, DESIGN_DIR);
  if (!existsSync(dsRoot)) {
    note(`no ./${DESIGN_DIR}/ directory — run \`boardwright ds add <slug>\` or \`boardwright ds new <name>\``);
    return;
  }
  const entries = await readdir(dsRoot);
  let shown = 0;
  for (const name of entries.sort()) {
    const dir = resolve(dsRoot, name);
    const s = await stat(dir);
    if (!s.isDirectory()) continue;
    const file = resolve(dir, "DESIGN.md");
    if (!existsSync(file)) continue;
    const headline = await firstHeadline(file);
    const curated = findCatalog(name);
    const tag = curated ? " (curated)" : " (custom)";
    console.log(`  ${name}${tag}  — ${headline}`);
    shown++;
  }
  if (shown === 0) {
    note(`no DESIGN.md files found under ./${DESIGN_DIR}/`);
  }
}

export interface DesignRemoveOptions {
  name: string;
  cwd?: string;
}

export async function runDesignRemove(opts: DesignRemoveOptions): Promise<void> {
  const cwd = opts.cwd ?? process.cwd();
  validateName(opts.name);
  const targetDir = resolve(cwd, DESIGN_DIR, opts.name);
  if (!existsSync(targetDir)) {
    throw new Error(`no design system at ./${DESIGN_DIR}/${opts.name}`);
  }
  await rm(targetDir, { recursive: true, force: true });
  ok(`removed ./${DESIGN_DIR}/${opts.name}`);
}

async function firstHeadline(path: string): Promise<string> {
  const raw = await readFile(path, "utf-8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) {
      return trimmed.replace(/^#+\s*/, "").slice(0, 120);
    }
    if (trimmed.length > 0) return trimmed.slice(0, 120);
  }
  return "(empty)";
}

async function runNpx(args: string[], cwd: string): Promise<void> {
  return new Promise((res, rej) => {
    const child = spawn("npx", args, { stdio: "inherit", shell: true, cwd });
    child.on("error", rej);
    child.on("exit", (code) => {
      if (code === 0) res();
      else rej(new Error(`npx ${args.join(" ")} exited with code ${code}`));
    });
  });
}

function blankDesignTemplate(name: string): string {
  const title = name
    .split(/[.\-_]/)
    .filter(Boolean)
    .map((s) => s[0]!.toUpperCase() + s.slice(1))
    .join(" ");
  return `# ${title} — DESIGN.md

Follow the [Stitch DESIGN.md format](https://stitch.withgoogle.com/docs/design-md/format/).
Fill in the sections below, then tell the chat drawer:
"Use design-systems/${name}/DESIGN.md as the authoritative style guide."

## 1. Visual Theme & Atmosphere

Describe the mood, density, and design philosophy in 2–3 sentences.

## 2. Color Palette & Roles

- **Brand / Primary** (\`#RRGGBB\`) — one-line role description.
- **Ink / Text Primary** (\`#RRGGBB\`) —
- **Surface / Background** (\`#RRGGBB\`) —
- **Muted / Secondary** (\`#RRGGBB\`) —
- **Accent** (\`#RRGGBB\`) —
- **Success** (\`#RRGGBB\`) —
- **Warning** (\`#RRGGBB\`) —
- **Danger** (\`#RRGGBB\`) —

## 3. Typography Rules

- **Family:** \`"Your Font", system-ui, sans-serif\`
- **Display:** 48–72px, weight 600, letter-spacing -0.02em
- **Heading:** 24–32px, weight 600
- **Body:** 16px, weight 400, line-height 1.5
- **Caption:** 12–14px, weight 500

## 4. Component Stylings

- **Buttons:** radius, padding, hover / active / disabled states.
- **Cards:** background, border, shadow, radius.
- **Inputs:** border, focus ring, placeholder color.
- **Navigation:** layout, item spacing, active indicator.

## 5. Layout Principles

- **Spacing scale:** 4, 8, 12, 16, 24, 32, 48, 64px.
- **Grid / container:** max-width, gutters.
- **Whitespace philosophy:** (generous / tight / editorial / dense).

## 6. Depth & Elevation

- **Shadow sm:** \`0 2px 8px rgba(0,0,0,0.06)\`
- **Shadow md:** \`0 8px 24px rgba(0,0,0,0.10)\`
- **Shadow lg:** \`0 16px 36px rgba(0,0,0,0.14)\`

## 7. Do's and Don'ts

- Do: …
- Don't: …

## 8. Responsive Behavior

- Mobile: …
- Tablet: …
- Desktop: …

## 9. Agent Prompt Guide

Copy these hex values when asked to generate UI in this style:
- Surface: \`#…\` · Ink: \`#…\` · Brand: \`#…\` · Accent: \`#…\`
`;
}
