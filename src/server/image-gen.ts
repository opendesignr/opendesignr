import { writeFile, mkdir } from "node:fs/promises";
import { resolve, sep, basename } from "node:path";
import { resolveNvidiaApiKey } from "../auth/credentials.js";

const ENDPOINT =
  "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.2-klein-4b";

export interface GenerateImageArgs {
  prompt: string;
  width?: number;
  height?: number;
  seed?: number;
  steps?: 1 | 2 | 3 | 4;
  assetName?: string;
}

export interface GeneratedAsset {
  url: string;
  path: string;
  name: string;
  size: number;
  mime: "image/png";
}

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-+$/g, "")
    .slice(0, 40);
}

function ensureInside(root: string, target: string): void {
  const r = resolve(root);
  const t = resolve(target);
  if (t !== r && !t.startsWith(r + sep)) {
    throw new Error("path escapes assets root");
  }
}

function assetUrl(absPath: string, cwd: string): string {
  const root = resolve(cwd, "boards/assets");
  const rel = absPath.slice(root.length).replace(/\\/g, "/").replace(/^\/+/, "");
  // Document-relative (no leading slash) so the URL resolves against the
  // canvas iframe path. Local: `/?board=foo` → `boards/assets/...` works.
  // Cloud behind the hub: `/_bw/projects/<id>/?board=foo` →
  // `/_bw/projects/<id>/boards/assets/...` works. A host-absolute path
  // (`/boards/...`) skips the hub proxy and 404s in cloud — same fix as the
  // upload route, applied symmetrically here.
  return `boards/assets/${rel}`;
}

export function pickNearestSize(
  width: number,
  height: number,
): { width: number; height: number } {
  const supported = [
    { w: 512, h: 512 },
    { w: 768, h: 768 },
    { w: 1024, h: 1024 },
    { w: 512, h: 768 },
    { w: 768, h: 512 },
    { w: 1024, h: 768 },
    { w: 768, h: 1024 },
    { w: 1280, h: 720 },
    { w: 720, h: 1280 },
    { w: 1344, h: 768 },
    { w: 768, h: 1344 },
  ];

  const targetRatio = width / height;
  let best = supported[0]!;
  let bestDiff = Infinity;

  for (const s of supported) {
    const ratio = s.w / s.h;
    const diff = Math.abs(ratio - targetRatio);
    const sizeDist = Math.abs(s.w - width) + Math.abs(s.h - height);
    const bestSizeDist = Math.abs(best.w - width) + Math.abs(best.h - height);
    if (diff < bestDiff || (diff === bestDiff && sizeDist < bestSizeDist)) {
      bestDiff = diff;
      best = s;
    }
  }
  return { width: best.w, height: best.h };
}

export function parseNvidiaImageResponse(body: unknown): Buffer {
  if (!body || typeof body !== "object") {
    throw new Error("invalid NVIDIA response: not an object");
  }
  const b = body as Record<string, unknown>;

  if (Array.isArray(b.artifacts)) {
    const first = b.artifacts[0] as Record<string, unknown> | undefined;
    if (first && typeof first.base64 === "string") {
      return Buffer.from(first.base64, "base64");
    }
  }

  if (Array.isArray(b.data)) {
    const first = b.data[0] as Record<string, unknown> | undefined;
    if (first && typeof first.b64_json === "string") {
      return Buffer.from(first.b64_json, "base64");
    }
    if (first && typeof first.base64 === "string") {
      return Buffer.from(first.base64, "base64");
    }
  }

  if (Array.isArray(b.images)) {
    const first = b.images[0];
    if (typeof first === "string") return Buffer.from(first, "base64");
    if (first && typeof first === "object") {
      const f = first as Record<string, unknown>;
      if (typeof f.base64 === "string") return Buffer.from(f.base64, "base64");
      if (typeof f.b64_json === "string") return Buffer.from(f.b64_json, "base64");
      if (typeof f.image === "string") return Buffer.from(f.image, "base64");
    }
  }

  if (typeof b.image === "string") return Buffer.from(b.image, "base64");
  if (typeof b.b64_json === "string") return Buffer.from(b.b64_json, "base64");

  throw new Error(
    `invalid NVIDIA response: no base64 payload found (keys: ${Object.keys(b).join(", ") || "none"})`,
  );
}

export async function generateImage(
  args: GenerateImageArgs,
  cwd: string,
): Promise<GeneratedAsset> {
  const apiKey = resolveNvidiaApiKey();
  if (!apiKey) {
    throw new Error(
      "NVIDIA API key missing. Run `boardwright auth --provider nvidia --key nvapi-…` or set NVIDIA_API_KEY.",
    );
  }

  const requestedW = args.width ?? 1024;
  const requestedH = args.height ?? 1024;
  const size = pickNearestSize(requestedW, requestedH);

  const payload = {
    prompt: args.prompt,
    width: size.width,
    height: size.height,
    seed: args.seed ?? 0,
    steps: args.steps ?? 4,
  };

  let res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });

  if (res.status === 422) {
    const fallback = { width: 1024, height: 1024 };
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ ...payload, ...fallback }),
    });
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "unknown");
    let detail = text;
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.detail === "string") detail = parsed.detail;
      else if (typeof parsed.message === "string") detail = parsed.message;
      else if (typeof parsed.error === "string") detail = parsed.error;
    } catch { /* keep raw text */ }
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `NVIDIA image generation unauthorized (${res.status}): ${detail}. Check NVIDIA_API_KEY / \`boardwright auth --provider nvidia\`.`,
      );
    }
    throw new Error(`NVIDIA image generation failed (${res.status}): ${detail}`);
  }

  const contentType = res.headers.get("content-type") ?? "";
  let buffer: Buffer;
  if (contentType.startsWith("image/")) {
    const ab = await res.arrayBuffer();
    buffer = Buffer.from(ab);
  } else {
    const body = (await res.json()) as unknown;
    buffer = parseNvidiaImageResponse(body);
  }

  const slug = args.assetName
    ? sanitizeSlug(args.assetName)
    : sanitizeSlug(args.prompt) || "generated";
  const name = `${slug}-${Date.now()}.png`;
  const dir = resolve(cwd, "boards/assets/_generated");
  const abs = resolve(dir, name);

  ensureInside(resolve(cwd, "boards/assets"), abs);

  await mkdir(dir, { recursive: true });
  await writeFile(abs, buffer);

  return {
    url: assetUrl(abs, cwd),
    path: abs,
    name: basename(abs),
    size: buffer.length,
    mime: "image/png",
  };
}
