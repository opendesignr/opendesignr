import { Command } from "commander";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { runInit } from "./commands/init.js";
import { runServe } from "./commands/serve.js";
import { runRender } from "./commands/render.js";
import { runMcp } from "./commands/mcp.js";
import { runAuth } from "./commands/auth.js";
import { runAdd } from "./commands/add.js";
import { runDuplicate } from "./commands/duplicate.js";
import { runRemove } from "./commands/remove.js";
import { runRename } from "./commands/rename.js";
import { runResize } from "./commands/resize.js";
import { runHandoff } from "./commands/handoff.js";
import { runImport } from "./commands/import.js";
import { runExportCommand } from "./commands/export.js";
import {
  runBreakpointAdd,
  runBreakpointList,
  runBreakpointRemove,
} from "./commands/breakpoint.js";
import {
  runSkillsInstall,
  runSkillsList,
  runSkillsCatalog,
} from "./commands/skills.js";
import {
  runDesignAdd,
  runDesignCatalog,
  runDesignList,
  runDesignNew,
  runDesignRemove,
} from "./commands/design.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(resolve(__dirname, "../package.json"), "utf-8"),
) as { version: string };

const program = new Command();

program
  .name("boardwright")
  .description(
    "Zero-build React canvas CLI for AI agents. Scaffold, live-edit, export PNG.",
  )
  .version(pkg.version);

program
  .command("init")
  .argument("[dir]", "Target directory (defaults to current)", ".")
  .option("--force", "Overwrite existing files")
  .option("--no-skills", "Skip installing curated UI/UX skills")
  .description("Scaffold a new canvas project")
  .action(async (dir: string, opts: { force?: boolean; skills?: boolean }) => {
    await runInit({
      dir,
      force: !!opts.force,
      skipSkills: opts.skills === false,
    });
  });

program
  .command("serve")
  .option("-p, --port <port>", "Port to listen on", "8765")
  .option("--host <host>", "Host to bind", "localhost")
  .option(
    "--provider <id>",
    "Chat backend: claude (Anthropic), codex (ChatGPT subscription), or nvidia (NVIDIA NIM / MiniMax M2)",
  )
  .description("Start the dev server with live reload")
  .action(
    async (opts: { port: string; host: string; provider?: string }) => {
      await runServe({
        port: Number(opts.port),
        host: opts.host,
        provider: opts.provider,
      });
    },
  );

program
  .command("render")
  .option("-b, --board <name>", "Render only a specific board")
  .option("-o, --out <dir>", "Output directory")
  .option("-s, --scale <number>", "Device scale factor (1 or 2)", "1")
  .option(
    "--port <port>",
    "Port for the transient server (0 = OS picks a free port)",
    "0",
  )
  .description("Capture board(s) to PNG via Playwright")
  .action(
    async (opts: {
      board?: string;
      out?: string;
      scale: string;
      port: string;
    }) => {
      await runRender({
        board: opts.board,
        out: opts.out,
        scale: Number(opts.scale),
        port: Number(opts.port),
      });
    },
  );

program
  .command("add")
  .argument("<name>", "Board name (kebab-case)")
  .option("-w, --width <n>", "Width in pixels (default 1200, or source width with --from)")
  .option("-h, --height <n>", "Height in pixels (default 630, or source height with --from)")
  .option("-f, --from <existing>", "Copy content from an existing board")
  .description("Create a new board (blank or from an existing one)")
  .action(
    async (
      name: string,
      opts: { width?: string; height?: string; from?: string },
    ) => {
      await runAdd({
        name,
        width: opts.width ? Number(opts.width) : undefined,
        height: opts.height ? Number(opts.height) : undefined,
        from: opts.from,
      });
    },
  );

program
  .command("duplicate")
  .argument("<src>", "Source board name")
  .argument("<dst>", "New board name")
  .option("-w, --width <n>", "Override width (default: source width)")
  .option("-h, --height <n>", "Override height (default: source height)")
  .description("Duplicate an existing board under a new name")
  .action(
    async (
      src: string,
      dst: string,
      opts: { width?: string; height?: string },
    ) => {
      await runDuplicate({
        src,
        dst,
        width: opts.width ? Number(opts.width) : undefined,
        height: opts.height ? Number(opts.height) : undefined,
      });
    },
  );

program
  .command("remove")
  .argument("<name>", "Board name")
  .description("Delete a board (config entry + jsx file)")
  .action(async (name: string) => {
    await runRemove({ name });
  });

program
  .command("rename")
  .argument("<old>", "Current board name")
  .argument("<new>", "New board name")
  .description("Rename a board (config + jsx filename + function name)")
  .action(async (oldName: string, newName: string) => {
    await runRename({ oldName, newName });
  });

program
  .command("resize")
  .argument("<name>", "Board name")
  .argument("<size>", "New size, format WIDTHxHEIGHT (e.g. 1200x630)")
  .description("Resize a board (updates config only; jsx literals preserved)")
  .action(async (name: string, size: string) => {
    await runResize({ name, size });
  });

program
  .command("handoff")
  .argument("<name>", "Board name")
  .option("-o, --out <dir>", "Output directory root (default ./out/handoff)")
  .option("-s, --scale <number>", "Render scale factor (1 or 2)", "1")
  .option(
    "--port <port>",
    "Port for the transient server (0 = OS picks a free port)",
    "0",
  )
  .option("--target <desc>", "Short description of the target (e.g. 'SwiftUI Home screen')")
  .description("Package a board as a Claude Code handoff bundle (jsx + tokens + png + prompt)")
  .action(
    async (
      name: string,
      opts: { out?: string; scale: string; port: string; target?: string },
    ) => {
      await runHandoff({
        board: name,
        out: opts.out,
        scale: Number(opts.scale),
        port: Number(opts.port),
        target: opts.target,
      });
    },
  );

program
  .command("export")
  .argument(
    "[board]",
    "Board name to export (omit if project has exactly one board, or use --all-boards)",
  )
  .option(
    "-f, --format <fmt...>",
    "One or more of: zip | agent | html | react | figma | vite | next | png | jpeg | pdf | all (comma-separated or repeated)",
    ["zip"],
  )
  .option("-o, --out <dir>", "Output root directory (default ./out/export)")
  .option("-s, --scale <number>", "Render scale factor (1 or 2) for embedded previews", "1")
  .option(
    "--port <port>",
    "Port for the transient dev server (0 = OS picks a free port)",
    "0",
  )
  .option("--all-boards", "Export every board in the project")
  .option(
    "--target <desc>",
    "Free-text hint propagated into the agent bundle's EXPORT.md",
  )
  .option(
    "--react-style <style>",
    "Clean-React emitter style: css-modules | tailwind | styled | inline",
    "css-modules",
  )
  .option(
    "--figma-mode <mode>",
    "Figma emitter mode: plugin-json | svg-fallback",
    "plugin-json",
  )
  .option(
    "--responsive <mode>",
    "Responsive wrapper: off (default, pixel-perfect) | scale (transform:scale wrapper — shrinks proportionally) | breakpoints (emits @media queries from per-breakpoint IR captures; requires boardwright.config.js breakpoints — see `boardwright breakpoint add`). Currently applies to html (vite/next get breakpoints emit in a follow-up).",
    "off",
  )
  .option("--open", "On macOS, open the output directory when done")
  .description(
    "Export board(s) to ZIP, AI-agent bundle, HTML+CSS, clean React, Figma, Vite/Next starter, or raster PNG/JPEG/PDF",
  )
  .action(
    async (
      board: string | undefined,
      opts: {
        format: string[];
        out?: string;
        scale: string;
        port: string;
        allBoards?: boolean;
        target?: string;
        reactStyle?: string;
        figmaMode?: string;
        responsive?: string;
        open?: boolean;
      },
    ) => {
      await runExportCommand({
        board,
        allBoards: opts.allBoards,
        formats: opts.format,
        out: opts.out,
        scale: Number(opts.scale),
        port: Number(opts.port),
        target: opts.target,
        reactStyle: opts.reactStyle,
        figmaMode: opts.figmaMode,
        responsive: opts.responsive,
        open: opts.open,
      });
    },
  );

program
  .command("import")
  .argument("<url>", "Live URL to capture")
  .option("--name <slug>", "Board slug override (default: derived from URL)")
  .option("-w, --width <n>", "Viewport width", "1440")
  .option("-h, --height <n>", "Override height (default: full page scrollHeight)")
  .option("--wait <selector>", "CSS selector to wait for before scraping")
  .option("--wait-ms <ms>", "Extra delay after load", "2000")
  .option("--user-agent <ua>", "Override User-Agent header")
  .option("--force", "Overwrite existing board")
  .option("--no-assets", "Skip asset download (leave remote URLs)")
  .option("--no-dismiss-popups", "Keep cookie banners / modals instead of auto-dismissing")
  .option("--max-nodes <n>", "Hard cap on captured DOM nodes", "15000")
  .description(
    "Scrape a live URL into boards/imported-<slug>.jsx (pixel-perfect, editable)",
  )
  .action(
    async (
      url: string,
      opts: {
        name?: string;
        width: string;
        height?: string;
        wait?: string;
        waitMs: string;
        userAgent?: string;
        force?: boolean;
        assets?: boolean;
        dismissPopups?: boolean;
        maxNodes: string;
      },
    ) => {
      await runImport({
        url,
        name: opts.name,
        width: Number(opts.width),
        height: opts.height ? Number(opts.height) : undefined,
        wait: opts.wait,
        waitMs: Number(opts.waitMs),
        userAgent: opts.userAgent,
        force: !!opts.force,
        assets: opts.assets !== false,
        dismissPopups: opts.dismissPopups !== false,
        maxNodes: Number(opts.maxNodes),
      });
    },
  );

const breakpoint = program
  .command("breakpoint")
  .alias("bp")
  .description("Manage responsive breakpoints on a board (for --responsive=breakpoints export)");

breakpoint
  .command("add")
  .argument("<board>", "Board name")
  .argument("<label>", "Breakpoint label (kebab-case, e.g. md, sm)")
  .argument("<width>", "Viewport width in pixels")
  .argument("[height]", "Optional height in pixels (defaults to board's base height)")
  .description("Add a responsive breakpoint to a board")
  .action(async (board: string, label: string, width: string, height?: string) => {
    await runBreakpointAdd({
      board,
      label,
      width: Number(width),
      height: height !== undefined ? Number(height) : undefined,
    });
  });

breakpoint
  .command("remove")
  .alias("rm")
  .argument("<board>", "Board name")
  .argument("<label>", "Breakpoint label")
  .description("Remove a breakpoint from a board")
  .action(async (board: string, label: string) => {
    await runBreakpointRemove({ board, label });
  });

breakpoint
  .command("list")
  .alias("ls")
  .argument("[board]", "Board name (defaults to all boards)")
  .description("List breakpoints declared on a board")
  .action(async (board?: string) => {
    await runBreakpointList({ board });
  });

program
  .command("auth")
  .description(
    "Authenticate the chat drawer (Anthropic key for Claude, `codex login` OAuth for Codex, or NVIDIA API key for NIM/MiniMax)",
  )
  .option(
    "--provider <id>",
    "claude (default), codex (ChatGPT subscription via `codex login`), or nvidia (NVIDIA NIM API key)",
    "claude",
  )
  .option("--key <token>", "Set the provider key non-interactively (claude: sk-ant-… / nvidia: nvapi-…)")
  .option("--show", "Show the currently-configured credentials (masked)")
  .option("--remove", "Remove stored credentials for the selected provider")
  .action(
    async (opts: {
      key?: string;
      show?: boolean;
      remove?: boolean;
      provider?: string;
    }) => {
      await runAuth(opts);
    },
  );

const skills = program
  .command("skills")
  .description("Manage agent skills that steer the chat drawer");

skills
  .command("install")
  .argument("[names...]", "Skill names to install (defaults to curated set)")
  .description("Install curated UI/UX skills into ./.claude/skills/ via npx")
  .action(async (names: string[]) => {
    await runSkillsInstall({ names });
  });

skills
  .command("list")
  .description("List skills installed under ./.claude/skills/")
  .action(async () => {
    await runSkillsList();
  });

skills
  .command("catalog")
  .description("Show the curated skill catalog")
  .action(async () => {
    await runSkillsCatalog();
  });

const design = program
  .command("design-system")
  .alias("ds")
  .description(
    "Manage DESIGN.md files under ./design-systems/ (import curated or scaffold custom)",
  );

design
  .command("catalog")
  .description("List the curated DESIGN.md templates from awesome-design-md")
  .action(async () => {
    await runDesignCatalog();
  });

design
  .command("add")
  .argument("<slug>", "Catalog slug (e.g. linear.app, stripe, notion)")
  .option("--force", "Overwrite an existing DESIGN.md")
  .description("Import a curated DESIGN.md into ./design-systems/<slug>/")
  .action(async (slug: string, opts: { force?: boolean }) => {
    await runDesignAdd({ slug, force: !!opts.force });
  });

design
  .command("new")
  .argument("<name>", "Custom design system name (kebab-case or dotted)")
  .option("--force", "Overwrite an existing DESIGN.md")
  .description(
    "Scaffold a blank DESIGN.md at ./design-systems/<name>/DESIGN.md",
  )
  .action(async (name: string, opts: { force?: boolean }) => {
    await runDesignNew({ name, force: !!opts.force });
  });

design
  .command("list")
  .description("List DESIGN.md files installed under ./design-systems/")
  .action(async () => {
    await runDesignList();
  });

design
  .command("remove")
  .argument("<name>", "Design system directory to delete")
  .description("Delete ./design-systems/<name>/")
  .action(async (name: string) => {
    await runDesignRemove({ name });
  });

program
  .command("mcp")
  .option("--cwd <dir>", "Project directory (defaults to current)")
  .description("Start an MCP server on stdio for AI agents (Claude Code etc.)")
  .action(async (opts: { cwd?: string }) => {
    await runMcp({ cwd: opts.cwd });
  });

program.parseAsync(process.argv).catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`\u001b[31mboardwright: ${msg}\u001b[0m`);
  process.exit(1);
});
