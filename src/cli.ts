// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Ahmet Gül

import { Command } from "commander";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { runInit } from "./commands/init.js";
import { runServe } from "./commands/serve.js";
import { runHome } from "./commands/home.js";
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
  runSkillsRefreshBuiltin,
  runSkillsRemove,
} from "./commands/skills.js";
import {
  runDesignAdd,
  runDesignCatalog,
  runDesignList,
  runDesignNew,
  runDesignRemove,
} from "./commands/design.js";
import {
  runVideoAdd,
  runVideoAddScene,
  runVideoExport,
  runVideoList,
  runVideoRemove,
  runVideoRemoveScene,
  runVideoRename,
} from "./commands/video.js";
import {
  runProjectsArchive,
  runProjectsCreate,
  runProjectsLink,
  runProjectsList,
  runProjectsOpen,
  runProjectsRename,
  runProjectsUnlink,
} from "./commands/projects.js";
import {
  runCloudLogin,
  runCloudLogout,
  runCloudPull,
  runCloudPush,
  runCloudStatus,
} from "./commands/cloud.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(resolve(__dirname, "../package.json"), "utf-8"),
) as { version: string };

const program = new Command();

program
  .name("opendesignr")
  .description(
    "Zero-build React canvas CLI for AI agents. Scaffold, live-edit, export PNG.",
  )
  .version(pkg.version);

program
  .command("init")
  .argument("[dir]", "Target directory (defaults to current)", ".")
  .option("--force", "Overwrite existing files")
  .option("--no-skills", "Skip installing curated UI/UX skills")
  .option("--no-register", "Do not add the scaffolded project to OpenDesignr Home")
  .description("Scaffold a new canvas project")
  .action(async (dir: string, opts: { force?: boolean; skills?: boolean; register?: boolean }) => {
    await runInit({
      dir,
      force: !!opts.force,
      skipSkills: opts.skills === false,
      register: opts.register !== false,
    });
  });

program
  .command("home")
  .option("-p, --port <port>", "Port to listen on", "8765")
  .option("--host <host>", "Host to bind", "localhost")
  .option(
    "--provider <id>",
    "Chat backend for opened projects: claude, codex, nvidia, or opencode",
  )
  .description("Start the local OpenDesignr Home dashboard")
  .action(async (opts: { port: string; host: string; provider?: string }) => {
    await runHome({
      port: Number(opts.port),
      host: opts.host,
      provider: opts.provider,
    });
  });

program
  .command("serve")
  .option("-p, --port <port>", "Port to listen on", "8765")
  .option("--host <host>", "Host to bind", "localhost")
  .option(
    "--provider <id>",
    "Chat backend: claude (Anthropic), codex (ChatGPT subscription), nvidia (NVIDIA NIM / MiniMax M2), or opencode (OpenCode Go)",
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

const projects = program
  .command("projects")
  .alias("project")
  .description("Manage projects shown in OpenDesignr Home");

projects
  .command("list")
  .alias("ls")
  .description("List registered OpenDesignr projects")
  .action(async () => {
    await runProjectsList();
  });

projects
  .command("create")
  .argument("<name>", "Project name")
  .option("--no-skills", "Skip installing curated UI/UX skills")
  .description("Create a managed project under ~/OpenDesignr (legacy: ~/Boardwright)")
  .action(async (name: string, opts: { skills?: boolean }) => {
    await runProjectsCreate({
      name,
      skipSkills: opts.skills === false,
    });
  });

projects
  .command("link")
  .argument("<path>", "Existing OpenDesignr project path")
  .description("Register an existing canvas folder without moving it")
  .action(async (path: string) => {
    await runProjectsLink(path);
  });

projects
  .command("unlink")
  .argument("<id>", "Project id or slug")
  .description("Remove a project from OpenDesignr Home without deleting files")
  .action(async (id: string) => {
    await runProjectsUnlink(id);
  });

projects
  .command("archive")
  .argument("<id>", "Project id or slug")
  .description("Hide a project from the default Home list")
  .action(async (id: string) => {
    await runProjectsArchive(id, true);
  });

projects
  .command("restore")
  .argument("<id>", "Project id or slug")
  .description("Restore an archived project")
  .action(async (id: string) => {
    await runProjectsArchive(id, false);
  });

projects
  .command("rename")
  .argument("<id>", "Project id or slug")
  .argument("<name>", "New project name")
  .description("Rename a project in OpenDesignr Home")
  .action(async (id: string, name: string) => {
    await runProjectsRename(id, name);
  });

projects
  .command("open")
  .argument("<id>", "Project id or slug")
  .option("-p, --port <port>", "Port to listen on", "8765")
  .option("--host <host>", "Host to bind", "localhost")
  .option(
    "--provider <id>",
    "Chat backend: claude, codex, nvidia, or opencode",
  )
  .description("Serve a registered project")
  .action(async (id: string, opts: { port: string; host: string; provider?: string }) => {
    await runProjectsOpen({
      id,
      port: Number(opts.port),
      host: opts.host,
      provider: opts.provider,
    });
  });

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
  .option("--motion-at <time>", "Motion seek point for PNG capture: start | end | milliseconds", "end")
  .description("Capture board(s) to PNG via Playwright")
  .action(
    async (opts: {
      board?: string;
      out?: string;
      scale: string;
      port: string;
      motionAt?: string;
    }) => {
      await runRender({
        board: opts.board,
        out: opts.out,
        scale: Number(opts.scale),
        port: Number(opts.port),
        motionAt: opts.motionAt,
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
    "One or more of: zip | agent | html | react | figma | vite | next | png | jpeg | pdf | frames | gif | mp4 | all (comma-separated or repeated)",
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
    "Responsive wrapper: off (default, pixel-perfect) | scale (transform:scale wrapper — shrinks proportionally) | breakpoints (emits @media queries from per-breakpoint IR captures; requires opendesignr.config.js breakpoints — see `opendesignr breakpoint add`). Currently applies to html (vite/next get breakpoints emit in a follow-up).",
    "off",
  )
  .option("--motion-at <time>", "Motion seek point for static exports: start | end | milliseconds", "end")
  .option("--motion-duration <ms>", "Animated export duration in milliseconds (default reads board motion or 1000)")
  .option("--motion-fps <n>", "Animated export frame rate, 1-60", "30")
  .option("--open", "On macOS, open the output directory when done")
  .description(
    "Export board(s) to ZIP, AI-agent bundle, HTML+CSS, clean React, Figma, Vite/Next starter, raster PNG/JPEG/PDF, or motion frames/GIF/MP4",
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
        motionAt?: string;
        motionDuration?: string;
        motionFps?: string;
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
        motionAt: opts.motionAt,
        motionDuration: opts.motionDuration,
        motionFps: opts.motionFps,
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
    "Authenticate the chat drawer (Anthropic key for Claude, `codex login` OAuth for Codex, NVIDIA API key for NIM/MiniMax, or OpenCode Go API key)",
  )
  .option(
    "--provider <id>",
    "claude (default), codex (ChatGPT subscription via `codex login`), nvidia (NVIDIA NIM API key), or opencode (OpenCode Go API key)",
    "claude",
  )
  .option("--key <token>", "Set the provider key non-interactively (claude: sk-ant-… / nvidia: nvapi-… / opencode: any)")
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
  .command("remove")
  .argument("<names...>", "Skill names to remove from ./.claude/skills/")
  .description("Uninstall curated skills to slim down the agent's baseline context")
  .action(async (names: string[]) => {
    await runSkillsRemove(names);
  });

skills
  .command("catalog")
  .description("Show the curated skill catalog")
  .action(async () => {
    await runSkillsCatalog();
  });

skills
  .command("refresh-builtin")
  .alias("refresh")
  .description(
    "Re-copy opendesignr-authored skills (opendesignr-system, opendesignr-tokens, logo-creator) and animations.jsx from the shipped template into this project. Removes legacy boardwright-* skill dirs scaffolded before the rename. Run after upgrading the opendesignr CLI to pick up new guidance.",
  )
  .action(async () => {
    await runSkillsRefreshBuiltin();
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

const video = program
  .command("video")
  .alias("v")
  .description(
    "Manage video compositions — Stage + scenes rendered via the existing motion export pipeline (frames/gif/mp4)",
  );

video
  .command("add")
  .argument("<name>", "Video name (kebab-case)")
  .option("-w, --width <n>", "Width in pixels (default 1920)")
  .option("-h, --height <n>", "Height in pixels (default 1080)")
  .option("-d, --duration <n>", "Duration in seconds (default 8)")
  .option("--fps <n>", "Target frame rate for export (default 30)")
  .description("Scaffold a new video composition (Stage + empty scenes dir)")
  .action(async (name: string, opts: { width?: string; height?: string; duration?: string; fps?: string }) => {
    await runVideoAdd({
      name,
      width: opts.width !== undefined ? Number(opts.width) : undefined,
      height: opts.height !== undefined ? Number(opts.height) : undefined,
      duration: opts.duration !== undefined ? Number(opts.duration) : undefined,
      fps: opts.fps !== undefined ? Number(opts.fps) : undefined,
    });
  });

video
  .command("remove")
  .alias("rm")
  .argument("<name>", "Video name")
  .description("Delete a video (entry + scenes dir + config entry)")
  .action(async (name: string) => {
    await runVideoRemove({ name });
  });

video
  .command("rename")
  .argument("<old>", "Current video name")
  .argument("<new>", "New video name")
  .description("Rename a video (entry filename, function, scenes dir, config)")
  .action(async (oldName: string, newName: string) => {
    await runVideoRename({ oldName, newName });
  });

video
  .command("add-scene")
  .argument("<video>", "Video name")
  .argument("<scene>", "Scene name (kebab-case)")
  .option("--start <n>", "Scene start time in seconds (default 0)")
  .option("--end <n>", "Scene end time in seconds (default start+3)")
  .option("--from-board <board>", "Wrap an existing board as the scene content")
  .description("Add a new scene to a video (writes file + patches <Stage> entry)")
  .action(async (
    videoName: string,
    sceneName: string,
    opts: { start?: string; end?: string; fromBoard?: string },
  ) => {
    await runVideoAddScene({
      video: videoName,
      scene: sceneName,
      start: opts.start !== undefined ? Number(opts.start) : undefined,
      end: opts.end !== undefined ? Number(opts.end) : undefined,
      fromBoard: opts.fromBoard,
    });
  });

video
  .command("remove-scene")
  .alias("rm-scene")
  .argument("<video>", "Video name")
  .argument("<scene>", "Scene name")
  .description("Remove a scene from a video (deletes file + unpatches entry)")
  .action(async (videoName: string, sceneName: string) => {
    await runVideoRemoveScene({ video: videoName, scene: sceneName });
  });

video
  .command("list")
  .alias("ls")
  .description("List video compositions and their scenes")
  .action(async () => {
    await runVideoList();
  });

video
  .command("export")
  .argument("<name>", "Video name")
  .option(
    "-f, --format <fmt>",
    "Output format: frames | gif | mp4 (default mp4)",
    "mp4",
  )
  .option("-o, --out <dir>", "Output root directory (default ./out/export)")
  .option(
    "--port <port>",
    "Port for the transient dev server (0 = OS picks a free port)",
    "0",
  )
  .option("--fps <n>", "Frame rate override (1-60, defaults to config fps or 30)")
  .description("Export a video composition to frames/GIF/MP4 via the motion pipeline")
  .action(async (name: string, opts: { format: string; out?: string; port: string; fps?: string }) => {
    const fmt = opts.format as "frames" | "gif" | "mp4";
    if (fmt !== "frames" && fmt !== "gif" && fmt !== "mp4") {
      throw new Error(`invalid --format "${opts.format}" (expected: frames, gif, or mp4)`);
    }
    await runVideoExport({
      name,
      format: fmt,
      out: opts.out,
      port: Number(opts.port),
      fps: opts.fps !== undefined ? Number(opts.fps) : undefined,
    });
  });

const cloud = program
  .command("cloud")
  .description("Sync canvas projects with OpenDesignr Cloud (login, pull, push)");

cloud
  .command("login")
  .requiredOption("--token <pat>", "Personal access token (bwc_…) — issue from cloud dashboard")
  .option("--url <baseUrl>", "Control-plane base URL (default: production)")
  .description("Save a cloud PAT to ~/.opendesignr/cloud.json (mode 0600; falls back to legacy ~/.boardwright/cloud.json if present)")
  .action(async (opts: { token: string; url?: string }) => {
    await runCloudLogin({ token: opts.token, url: opts.url });
  });

cloud
  .command("logout")
  .description("Remove the saved cloud token")
  .action(async () => {
    await runCloudLogout();
  });

cloud
  .command("status")
  .description("Show cloud login state and last sync info")
  .action(async () => {
    await runCloudStatus();
  });

cloud
  .command("pull")
  .option("--slug <slug>", "Project slug (default: first project on the cloud)")
  .option("--force", "Overwrite existing local cloud-<slug>/ directory")
  .description("Download a cloud project archive into ~/OpenDesignr/cloud-<slug>/")
  .action(async (opts: { slug?: string; force?: boolean }) => {
    await runCloudPull({ slug: opts.slug, force: !!opts.force });
  });

cloud
  .command("push")
  .option("--slug <slug>", "Project slug (default: inferred from cwd cloud-<slug>/)")
  .description("Upload the local project archive to the cloud (server applies via rsync)")
  .action(async (opts: { slug?: string }) => {
    await runCloudPush({ slug: opts.slug });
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
  console.error(`\u001b[31mopendesignr: ${msg}\u001b[0m`);
  process.exit(1);
});
