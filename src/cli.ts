import { Command } from "commander";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { runInit } from "./commands/init.js";
import { runServe } from "./commands/serve.js";
import { runRender } from "./commands/render.js";
import { runMcp } from "./commands/mcp.js";
import { runAuth } from "./commands/auth.js";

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
  .description("Scaffold a new canvas project")
  .action(async (dir: string, opts: { force?: boolean }) => {
    await runInit({ dir, force: !!opts.force });
  });

program
  .command("serve")
  .option("-p, --port <port>", "Port to listen on", "8765")
  .option("--host <host>", "Host to bind", "localhost")
  .description("Start the dev server with live reload")
  .action(async (opts: { port: string; host: string }) => {
    await runServe({ port: Number(opts.port), host: opts.host });
  });

program
  .command("render")
  .option("-b, --board <name>", "Render only a specific board")
  .option("-o, --out <dir>", "Output directory")
  .option("-s, --scale <number>", "Device scale factor (1 or 2)", "1")
  .option("--port <port>", "Port to use for the transient server", "8765")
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
  .command("auth")
  .description("Store an Anthropic API key so the browser chat drawer can call Claude")
  .option("--key <sk-ant-...>", "Set the key non-interactively")
  .option("--show", "Show the currently-configured key (masked)")
  .option("--remove", "Remove the stored key")
  .action(async (opts: { key?: string; show?: boolean; remove?: boolean }) => {
    await runAuth(opts);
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
