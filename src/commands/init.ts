import { cp, mkdir, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runSkillsInstall } from "./skills.js";
import { registerWorkspaceProject } from "../workspace.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

export interface InitOptions {
  dir: string;
  force: boolean;
  skipSkills: boolean;
  register: boolean;
}

export async function runInit(opts: InitOptions): Promise<void> {
  const target = resolve(process.cwd(), opts.dir);
  await scaffoldCanvasProject({
    target,
    force: opts.force,
    skipSkills: opts.skipSkills,
  });

  if (opts.register) {
    try {
      await registerWorkspaceProject({ path: target, kind: "linked" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `\u001b[33m!\u001b[0m Could not register project in Boardwright home.\n  Reason: ${msg}`,
      );
    }
  }

  console.log("");
  console.log("Next steps:");
  console.log(`  cd ${opts.dir === "." ? "." : opts.dir}`);
  console.log("  boardwright serve");
  console.log("");
  console.log("Then open http://localhost:8765");
}

export async function scaffoldCanvasProject(opts: {
  target: string;
  force: boolean;
  skipSkills: boolean;
}): Promise<void> {
  const target = resolve(opts.target);
  const templateDir = resolve(__dirname, "../template");

  if (!existsSync(templateDir)) {
    throw new Error(
      `Template directory missing at ${templateDir}. Reinstall boardwright.`,
    );
  }

  if (existsSync(target)) {
    const stats = await stat(target);
    if (!stats.isDirectory()) {
      throw new Error(`Target ${target} exists and is not a directory`);
    }
    const entries = await readdir(target);
    const nonHidden = entries.filter((e) => !e.startsWith("."));
    if (nonHidden.length > 0 && !opts.force) {
      throw new Error(
        `Target directory ${target} is not empty. Use --force to overwrite.`,
      );
    }
  } else {
    await mkdir(target, { recursive: true });
  }

  await cp(templateDir, target, { recursive: true, force: opts.force });

  console.log(`\u001b[32m\u2713\u001b[0m Scaffolded canvas at ${target}`);

  if (!opts.skipSkills) {
    console.log("");
    console.log(
      "\u001b[36m\u25b6\u001b[0m Installing curated UI/UX skills (use --no-skills to skip)...",
    );
    try {
      await runSkillsInstall({ names: [], cwd: target });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `\u001b[33m!\u001b[0m Skill install failed — canvas is ready anyway.\n  Reason: ${msg}\n  Retry later with: boardwright skills install`,
      );
    }
  }
}
