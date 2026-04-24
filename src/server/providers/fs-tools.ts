import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, relative } from "node:path";

import type { ChatCompletionFunctionTool } from "openai/resources/chat/completions";

import { buildBoardwrightHttpTools, type BwToolExec } from "./bw-tools-http.js";
import { isReviewableEdit, resolveInCwd } from "./shared.js";
import type { HistoryStore } from "../history/store.js";

export interface ToolCtx {
  cwd: string;
  serverUrl: string;
  readOnly: boolean;
  editedFiles: Set<string>;
  signal: AbortSignal;
  history?: HistoryStore;
}

export interface ToolExec {
  spec: ChatCompletionFunctionTool;
  exec: (args: Record<string, unknown>, ctx: ToolCtx) => Promise<string>;
}

export function tool(
  name: string,
  description: string,
  schema: Record<string, unknown>,
  exec: (args: Record<string, unknown>, ctx: ToolCtx) => Promise<string>,
): ToolExec {
  return {
    spec: {
      type: "function",
      function: { name, description, parameters: schema },
    },
    exec,
  };
}

export function buildFsTools(): ToolExec[] {
  return [
    tool(
      "Read",
      "Read a file from disk. Paths are resolved against the project cwd.",
      {
        type: "object",
        properties: {
          file_path: { type: "string" },
          offset: { type: "integer", description: "1-indexed line to start at" },
          limit: { type: "integer", description: "Maximum lines to return" },
        },
        required: ["file_path"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const fp = String(args.file_path);
        const abs = resolveInCwd(ctx.cwd, fp);
        const raw = await readFile(abs, "utf-8");
        const offset = typeof args.offset === "number" ? args.offset : 0;
        const limit = typeof args.limit === "number" ? args.limit : 0;
        if (!offset && !limit) return raw;
        const lines = raw.split("\n");
        const start = Math.max(0, offset ? offset - 1 : 0);
        const end = limit ? start + limit : lines.length;
        return lines.slice(start, end).join("\n");
      },
    ),
    tool(
      "Write",
      "Create or overwrite a file. Refuses in read-only mode.",
      {
        type: "object",
        properties: {
          file_path: { type: "string" },
          content: { type: "string" },
        },
        required: ["file_path", "content"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        if (ctx.readOnly) return "ERROR: read-only mode; Write is disabled.";
        const fp = String(args.file_path);
        const content = String(args.content ?? "");
        const abs = resolveInCwd(ctx.cwd, fp);
        await mkdir(dirname(abs), { recursive: true });
        if (ctx.history) await ctx.history.snapshotBeforeWrite({ abs, source: "agent-write" });
        await writeFile(abs, content, "utf-8");
        if (ctx.history) await ctx.history.pruneFile(relative(ctx.cwd, abs));
        if (isReviewableEdit(abs)) ctx.editedFiles.add(abs);
        return `wrote ${content.length} chars to ${abs}`;
      },
    ),
    tool(
      "Edit",
      "Replace a unique substring in a file. Fails if old_string isn't found or appears more than once (unless replace_all is true). Refuses in read-only mode.",
      {
        type: "object",
        properties: {
          file_path: { type: "string" },
          old_string: { type: "string" },
          new_string: { type: "string" },
          replace_all: { type: "boolean" },
        },
        required: ["file_path", "old_string", "new_string"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        if (ctx.readOnly) return "ERROR: read-only mode; Edit is disabled.";
        const fp = String(args.file_path);
        const oldStr = String(args.old_string ?? "");
        const newStr = String(args.new_string ?? "");
        const replaceAll = !!args.replace_all;
        const abs = resolveInCwd(ctx.cwd, fp);
        const raw = await readFile(abs, "utf-8");
        if (!raw.includes(oldStr)) {
          return `ERROR: old_string not found in ${abs}`;
        }
        let out: string;
        if (replaceAll) {
          out = raw.split(oldStr).join(newStr);
        } else {
          const first = raw.indexOf(oldStr);
          const next = raw.indexOf(oldStr, first + oldStr.length);
          if (next !== -1) {
            return `ERROR: old_string matches ${raw.split(oldStr).length - 1} times; pass replace_all:true or give more context.`;
          }
          out = raw.slice(0, first) + newStr + raw.slice(first + oldStr.length);
        }
        if (ctx.history) await ctx.history.snapshotBeforeWrite({ abs, source: "agent-edit" });
        await writeFile(abs, out, "utf-8");
        if (ctx.history) await ctx.history.pruneFile(relative(ctx.cwd, abs));
        if (isReviewableEdit(abs)) ctx.editedFiles.add(abs);
        return `edited ${abs}`;
      },
    ),
    tool(
      "Bash",
      "Run a shell command via /bin/sh. Output is stdout+stderr (cap: 200KB). Non-zero exit codes are reported.",
      {
        type: "object",
        properties: {
          command: { type: "string" },
          timeout_ms: { type: "integer" },
        },
        required: ["command"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const command = String(args.command);
        const tmo = Math.min(
          Math.max(typeof args.timeout_ms === "number" ? args.timeout_ms : 120_000, 1000),
          600_000,
        );
        return await new Promise<string>((res) => {
          const child = spawn("/bin/sh", ["-c", command], {
            cwd: ctx.cwd,
            env: process.env,
          });
          let out = "";
          let capped = false;
          const grab = (chunk: Buffer) => {
            if (capped) return;
            if (out.length + chunk.length > 200_000) {
              out += chunk.subarray(0, 200_000 - out.length).toString("utf-8");
              out += "\n…(truncated)";
              capped = true;
              return;
            }
            out += chunk.toString("utf-8");
          };
          child.stdout.on("data", grab);
          child.stderr.on("data", grab);
          const killTimer = setTimeout(() => child.kill("SIGKILL"), tmo);
          const onAbort = () => child.kill("SIGKILL");
          ctx.signal.addEventListener("abort", onAbort, { once: true });
          child.on("close", (code) => {
            clearTimeout(killTimer);
            ctx.signal.removeEventListener("abort", onAbort);
            const prefix = code === 0 ? "" : `exit_code=${code ?? "?"}\n`;
            res(prefix + out);
          });
          child.on("error", (err) => {
            clearTimeout(killTimer);
            ctx.signal.removeEventListener("abort", onAbort);
            res(`ERROR: ${err.message}`);
          });
        });
      },
    ),
    tool(
      "Glob",
      "List files matching a glob pattern (up to 500 paths). Uses bash globstar.",
      {
        type: "object",
        properties: {
          pattern: { type: "string" },
          path: { type: "string" },
        },
        required: ["pattern"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const pattern = String(args.pattern);
        const dir = args.path ? resolveInCwd(ctx.cwd, String(args.path)) : ctx.cwd;
        const safe = pattern.replace(/'/g, "'\\''");
        const cmd = `shopt -s globstar nullglob 2>/dev/null; printf '%s\\n' ${safe} 2>/dev/null | head -500`;
        return await new Promise<string>((res) => {
          const child = spawn("/bin/bash", ["-O", "globstar", "-c", cmd], {
            cwd: dir,
            env: process.env,
          });
          let out = "";
          child.stdout.on("data", (c: Buffer) => (out += c.toString("utf-8")));
          child.on("close", () => res(out.trim() || "(no matches)"));
          child.on("error", (err) => res(`ERROR: ${err.message}`));
        });
      },
    ),
    tool(
      "Grep",
      "Search file contents with ripgrep (rg). Returns matching lines (capped at 500).",
      {
        type: "object",
        properties: {
          pattern: { type: "string" },
          path: { type: "string" },
          glob: { type: "string" },
          case_insensitive: { type: "boolean" },
        },
        required: ["pattern"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const pattern = String(args.pattern);
        const target = args.path ? resolveInCwd(ctx.cwd, String(args.path)) : ctx.cwd;
        const rgArgs = ["--no-heading", "-n", "--color", "never"];
        if (args.case_insensitive) rgArgs.push("-i");
        if (args.glob) rgArgs.push("--glob", String(args.glob));
        rgArgs.push("--max-count", "100", "--max-filesize", "2M");
        rgArgs.push("-e", pattern, target);
        return await new Promise<string>((res) => {
          const child = spawn("rg", rgArgs, {
            cwd: ctx.cwd,
            env: process.env,
          });
          let out = "";
          const grab = (c: Buffer) => {
            if (out.length > 120_000) return;
            out += c.toString("utf-8");
          };
          child.stdout.on("data", grab);
          child.stderr.on("data", grab);
          child.on("close", (code) => {
            if (code === 1 && !out) res("(no matches)");
            else if (out) res(out.split("\n").slice(0, 500).join("\n"));
            else res(`rg exited with ${code ?? "?"}`);
          });
          child.on("error", (err) => {
            res(`ERROR: ${err.message} (ripgrep not on PATH? install with \`brew install ripgrep\`)`);
          });
        });
      },
    ),
  ];
}

export function adaptBwTools(): ToolExec[] {
  return buildBoardwrightHttpTools().map((bw: BwToolExec): ToolExec => ({
    spec: bw.spec,
    exec: async (args, ctx) =>
      bw.exec(args, { serverUrl: ctx.serverUrl, signal: ctx.signal }),
  }));
}
