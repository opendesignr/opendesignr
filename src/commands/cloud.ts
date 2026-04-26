// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Ahmet Gül

import { spawn } from "node:child_process";
import { mkdirSync, existsSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  loadCloudCreds,
  saveCloudCreds,
  clearCloudCreds,
  maskToken,
  cloudFetch,
  CloudHttpError,
  type CloudCreds,
} from "../cloud/client.js";

const DEFAULT_BASE_URL = "https://control.46.62.237.104.nip.io";

export async function runCloudLogin(opts: { token: string; url?: string }): Promise<void> {
  const baseUrl = opts.url?.trim() ?? DEFAULT_BASE_URL;
  const creds: CloudCreds = { token: opts.token, baseUrl };
  const res = await cloudFetch(creds, "/cloud/me").catch((err: Error) => {
    if (err instanceof CloudHttpError) {
      throw new Error(`login failed: ${err.message}`);
    }
    throw err;
  });
  const body = (await res.json()) as { user?: { email?: string } };
  saveCloudCreds(creds);
  console.log(
    `[32m✓[0m logged in to ${baseUrl}` +
      (body.user?.email ? ` as ${body.user.email}` : ""),
  );
}

export async function runCloudLogout(): Promise<void> {
  clearCloudCreds();
  console.log("logged out (cleared ~/.boardwright/cloud.json)");
}

export async function runCloudStatus(): Promise<void> {
  const creds = loadCloudCreds();
  if (!creds) {
    console.log("not logged in. run: boardwright cloud login --token <PAT>");
    return;
  }
  console.log(`base url: ${creds.baseUrl}`);
  console.log(`token:    ${maskToken(creds.token)}`);
  if (creds.lastSyncSlug && creds.lastSyncAt) {
    console.log(`last sync: ${creds.lastSyncSlug} @ ${creds.lastSyncAt}`);
  } else {
    console.log("last sync: (never)");
  }
  // Verify token still valid + list slugs.
  try {
    const res = await cloudFetch(creds, "/cloud/me/projects");
    const body = (await res.json()) as { slugs?: string[] };
    const slugs = body.slugs ?? [];
    console.log(`projects:  ${slugs.length === 0 ? "(none)" : slugs.join(", ")}`);
  } catch (err) {
    console.error(
      `[31m![0m token check failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export async function runCloudPull(opts: { slug?: string; force?: boolean }): Promise<void> {
  const creds = mustLoadCreds();
  const qs = opts.slug ? `?slug=${encodeURIComponent(opts.slug)}` : "";
  const res = await cloudFetch(creds, `/cloud/me/archive${qs}`);
  const slug = res.headers.get("x-bw-slug") ?? opts.slug ?? "default";
  const dest = projectsRoot(slug);

  if (existsSync(dest)) {
    if (!opts.force) {
      throw new Error(
        `${dest} already exists. pass --force to overwrite, or pull a different --slug.`,
      );
    }
    rmSync(dest, { recursive: true, force: true });
  }
  mkdirSync(dest, { recursive: true });

  if (!res.body) throw new Error("server returned empty body");

  const tar = spawn("tar", ["-xzC", dest], {
    stdio: ["pipe", "inherit", "inherit"],
  });
  const nodeStream = Readable.fromWeb(res.body as never);
  await pipeline(nodeStream, tar.stdin as unknown as Writable);
  const code = await new Promise<number>((resolve) =>
    tar.on("exit", (c) => resolve(c ?? -1)),
  );
  if (code !== 0) throw new Error(`tar -xz failed (exit ${code})`);

  saveCloudCreds({ ...creds, lastSyncSlug: slug, lastSyncAt: new Date().toISOString() });
  console.log(`[32m✓[0m pulled ${slug} → ${dest}`);
}

export async function runCloudPush(opts: { slug?: string }): Promise<void> {
  const creds = mustLoadCreds();
  const slug = opts.slug ?? defaultSlugFromCwd();
  const src = projectsRoot(slug);
  if (!existsSync(src)) {
    throw new Error(`local project not found: ${src} (pull first or check --slug)`);
  }

  // Stream tar.gz directly into the request body. Node's fetch supports
  // ReadableStream bodies via Readable.toWeb on Node 20+. Exclude build
  // outputs / VCS / agent caches that shouldn't ride the wire.
  const tar = spawn(
    "tar",
    [
      "--exclude=node_modules",
      "--exclude=.git",
      "--exclude=out",
      "--exclude=dist",
      "--exclude=.next",
      "-czC",
      src,
      ".",
    ],
    {
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const webBody = Readable.toWeb(tar.stdout) as unknown as BodyInit;

  const qs = `?slug=${encodeURIComponent(slug)}`;
  const res = await cloudFetch(creds, `/cloud/me/archive${qs}`, {
    method: "POST",
    headers: { "Content-Type": "application/gzip" },
    body: webBody,
    // Node fetch requires duplex:'half' for streaming request bodies.
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  const body = (await res.json()) as { ok?: boolean; bytes?: number };
  saveCloudCreds({ ...creds, lastSyncSlug: slug, lastSyncAt: new Date().toISOString() });
  console.log(
    `[32m✓[0m pushed ${slug} (${body.bytes ?? "?"} bytes)`,
  );
}

function mustLoadCreds(): CloudCreds {
  const c = loadCloudCreds();
  if (!c) throw new Error("not logged in. run: boardwright cloud login --token <PAT>");
  return c;
}

function projectsRoot(slug: string): string {
  const root = process.env.BOARDWRIGHT_PROJECTS_DIR ?? resolve(homedir(), "Boardwright");
  return resolve(root, `cloud-${slug}`);
}

function defaultSlugFromCwd(): string {
  const cwd = process.cwd();
  const name = cwd.split("/").pop() ?? "";
  const m = name.match(/^cloud-(.+)$/);
  if (m) return m[1];
  throw new Error(
    "could not infer --slug from cwd; pass --slug explicitly or run from a cloud-<slug>/ dir",
  );
}
