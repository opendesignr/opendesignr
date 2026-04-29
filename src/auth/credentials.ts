import { resolve } from "node:path";
import {
  existsSync,
  mkdirSync,
  chmodSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
} from "node:fs";
import { readEnv } from "../env-alias.js";
import { WORKSPACE_DIR } from "../workspace.js";

const CRED_DIR = WORKSPACE_DIR;
const CRED_FILE = resolve(CRED_DIR, "credentials.json");
export const CREDENTIALS_FILE = CRED_FILE;

export interface Credentials {
  anthropic_api_key?: string;
  openai_api_key?: string;
  nvidia_api_key?: string;
  opencode_api_key?: string;
}

export function readCredentials(): Credentials {
  if (!existsSync(CRED_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CRED_FILE, "utf-8")) as Credentials;
  } catch {
    return {};
  }
}

export function writeCredentials(c: Credentials): void {
  mkdirSync(CRED_DIR, { recursive: true, mode: 0o700 });
  // Merge with existing so setting one key doesn't wipe the other provider's key.
  const merged = { ...readCredentials(), ...c };
  writeFileSync(CRED_FILE, JSON.stringify(merged, null, 2), { mode: 0o600 });
  chmodSync(CRED_FILE, 0o600);
}

export function clearCredentials(): void {
  if (existsSync(CRED_FILE)) unlinkSync(CRED_FILE);
}

export function clearAnthropicKey(): void {
  const c = readCredentials();
  delete c.anthropic_api_key;
  if (Object.keys(c).length === 0) {
    clearCredentials();
  } else {
    mkdirSync(CRED_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(CRED_FILE, JSON.stringify(c, null, 2), { mode: 0o600 });
    chmodSync(CRED_FILE, 0o600);
  }
}

export function clearNvidiaKey(): void {
  const c = readCredentials();
  delete c.nvidia_api_key;
  if (Object.keys(c).length === 0) {
    clearCredentials();
  } else {
    mkdirSync(CRED_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(CRED_FILE, JSON.stringify(c, null, 2), { mode: 0o600 });
    chmodSync(CRED_FILE, 0o600);
  }
}

export function clearOpencodeKey(): void {
  clearCredentialKey("opencode_api_key");
}

export function clearOpenaiKey(): void {
  clearCredentialKey("openai_api_key");
}

function clearCredentialKey(key: keyof Credentials): void {
  const c = readCredentials();
  delete c[key];
  if (Object.keys(c).length === 0) {
    clearCredentials();
  } else {
    mkdirSync(CRED_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(CRED_FILE, JSON.stringify(c, null, 2), { mode: 0o600 });
    chmodSync(CRED_FILE, 0o600);
  }
}

/**
 * Resolve the OpenCode Go API key from env or credentials file.
 * Looks at OPENDESIGNR_OPENCODE_API_KEY (preferred), falling back to BOARDWRIGHT_OPENCODE_API_KEY.
 */
export function resolveOpencodeApiKey(): string | null {
  const envKey = readEnv("OPENDESIGNR_OPENCODE_API_KEY", "BOARDWRIGHT_OPENCODE_API_KEY");
  if (envKey) return envKey;
  const stored = readCredentials().opencode_api_key;
  return stored ?? null;
}

export function resolveOpenaiApiKey(): string | null {
  const envKey = process.env.OPENAI_API_KEY;
  if (envKey) return envKey;
  const stored = readCredentials().openai_api_key;
  return stored ?? null;
}

/**
 * Resolve an API key from env (takes precedence) or from the stored file.
 * Returns null if neither is configured.
 */
export function resolveApiKey(): string | null {
  const envKey = process.env.ANTHROPIC_API_KEY;
  if (envKey) return envKey;
  const stored = readCredentials().anthropic_api_key;
  return stored ?? null;
}

/**
 * Resolve the NVIDIA NIM API key from env or credentials file.
 * Looks at NVIDIA_API_KEY (preferred) then NVIDIA_NIM_API_KEY.
 */
export function resolveNvidiaApiKey(): string | null {
  const envKey = process.env.NVIDIA_API_KEY ?? process.env.NVIDIA_NIM_API_KEY;
  if (envKey) return envKey;
  const stored = readCredentials().nvidia_api_key;
  return stored ?? null;
}

export function maskApiKey(key: string): string {
  if (key.length <= 14) return key;
  return key.slice(0, 10) + "…" + key.slice(-4);
}
