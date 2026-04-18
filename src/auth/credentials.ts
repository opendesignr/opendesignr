import { homedir } from "node:os";
import { resolve } from "node:path";
import {
  existsSync,
  mkdirSync,
  chmodSync,
  writeFileSync,
  readFileSync,
  unlinkSync,
} from "node:fs";

const CRED_DIR = resolve(homedir(), ".boardwright");
const CRED_FILE = resolve(CRED_DIR, "credentials.json");

export interface Credentials {
  anthropic_api_key?: string;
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
  writeFileSync(CRED_FILE, JSON.stringify(c, null, 2), { mode: 0o600 });
  chmodSync(CRED_FILE, 0o600);
}

export function clearCredentials(): void {
  if (existsSync(CRED_FILE)) unlinkSync(CRED_FILE);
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

export function maskApiKey(key: string): string {
  if (key.length <= 14) return key;
  return key.slice(0, 10) + "…" + key.slice(-4);
}
