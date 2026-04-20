import { spawnSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const CODEX_DIR = resolve(homedir(), ".codex");
export const CODEX_AUTH_PATH = resolve(CODEX_DIR, "auth.json");

export function isCodexCliInstalled(): boolean {
  const r = spawnSync("which", ["codex"], { encoding: "utf-8" });
  return r.status === 0 && Boolean((r.stdout ?? "").trim());
}

export interface CodexAuthSnapshot {
  authenticated: boolean;
  mode?: "subscription" | "api-key" | "unknown";
  detail?: string;
}

export function readCodexAuth(): CodexAuthSnapshot {
  if (!existsSync(CODEX_AUTH_PATH)) return { authenticated: false };
  try {
    const raw = readFileSync(CODEX_AUTH_PATH, "utf-8");
    const j = JSON.parse(raw) as Record<string, unknown>;
    // Heuristic: ChatGPT subscription auth includes a `tokens` block with a
    // `id_token` / `access_token`. API-key mode usually has an `OPENAI_API_KEY`
    // top-level field. Either is fine — surface it for diagnostics.
    let mode: CodexAuthSnapshot["mode"] = "unknown";
    if (j.tokens && typeof j.tokens === "object") mode = "subscription";
    else if (typeof j.OPENAI_API_KEY === "string") mode = "api-key";
    let detail: string | undefined;
    const tokens = j.tokens as Record<string, unknown> | undefined;
    if (tokens && typeof tokens.account_id === "string") {
      detail = `account ${tokens.account_id}`;
    }
    return { authenticated: true, mode, detail };
  } catch {
    return { authenticated: true, mode: "unknown" };
  }
}

export function spawnCodexLogin(): Promise<number> {
  return new Promise((res) => {
    const child = spawn("codex", ["login"], { stdio: "inherit" });
    child.on("close", (code) => res(code ?? 1));
    child.on("error", () => res(1));
  });
}

export function spawnCodexLogout(): Promise<number> {
  return new Promise((res) => {
    const child = spawn("codex", ["logout"], { stdio: "inherit" });
    child.on("close", (code) => res(code ?? 1));
    child.on("error", () => res(1));
  });
}
