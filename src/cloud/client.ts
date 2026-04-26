// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Ahmet Gül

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
const CRED_FILE = resolve(CRED_DIR, "cloud.json");

export interface CloudCreds {
  baseUrl: string;
  token: string;
  lastSyncAt?: string;
  lastSyncSlug?: string;
}

export function loadCloudCreds(): CloudCreds | null {
  const envToken = process.env.BOARDWRIGHT_CLOUD_TOKEN;
  const envUrl = process.env.BOARDWRIGHT_CLOUD_URL;
  if (envToken && envUrl) return { token: envToken, baseUrl: envUrl };

  if (!existsSync(CRED_FILE)) return null;
  try {
    const parsed = JSON.parse(readFileSync(CRED_FILE, "utf-8")) as Partial<CloudCreds>;
    if (!parsed.token || !parsed.baseUrl) return null;
    return parsed as CloudCreds;
  } catch {
    return null;
  }
}

export function saveCloudCreds(c: CloudCreds): void {
  mkdirSync(CRED_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(CRED_FILE, JSON.stringify(c, null, 2), { mode: 0o600 });
  chmodSync(CRED_FILE, 0o600);
}

export function clearCloudCreds(): void {
  if (existsSync(CRED_FILE)) unlinkSync(CRED_FILE);
}

export function maskToken(t: string): string {
  if (t.length <= 14) return t;
  return t.slice(0, 8) + "…" + t.slice(-4);
}

export class CloudHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type CloudRequestInit = RequestInit & { duplex?: "half" };

export async function cloudFetch(
  creds: CloudCreds,
  path: string,
  init: CloudRequestInit = {},
): Promise<Response> {
  const url = path.startsWith("http") ? path : `${creds.baseUrl.replace(/\/$/, "")}${path}`;
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${creds.token}`);
  const res = await fetch(url, { ...init, headers } as RequestInit);
  if (!res.ok && res.headers.get("content-type")?.includes("application/json")) {
    const body = await res.text();
    throw new CloudHttpError(res.status, `${res.status} ${url}: ${body}`);
  }
  if (!res.ok) {
    throw new CloudHttpError(res.status, `${res.status} ${url}`);
  }
  return res;
}
