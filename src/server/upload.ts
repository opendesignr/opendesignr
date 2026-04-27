// POST /api/upload — accepts multipart/form-data from the chat drawer's
// drag/paste/+button flows, writes each file under <cwd>/boards/assets/_chat/
// so the existing serveStatic(cwd) middleware can serve it back at
// /boards/assets/_chat/<file>.
//
// The returned `url` is document-relative (no leading slash) so it resolves
// against the canvas iframe URL. Local: `/?board=foo` → `/boards/...`. Cloud
// behind the hub: `/_bw/projects/<id>/?board=foo` → `/_bw/projects/<id>/boards/...`.
// A host-absolute `/boards/...` would skip the hub proxy and 404 in cloud.
//
// Hand-rolled multipart parser — keeps the repo dep-free. Only supports the
// shapes the browser emits (no nested multiparts, no chunked transfer). Hard
// size caps are enforced while draining the request so a malicious client
// can't exhaust memory.

import type { IncomingMessage, ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const MAX_REQUEST_BYTES = 50 * 1024 * 1024; // 50 MB across all files in one POST
const MAX_FILE_BYTES = 20 * 1024 * 1024;    // 20 MB per file

const ALLOWED_MIME = new Set<string>([
  "application/pdf",
  "image/svg+xml",
]);
// image/* is also allowed via a prefix check below.

const MIME_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/avif": ".avif",
  "image/bmp": ".bmp",
  "image/svg+xml": ".svg",
  "image/x-icon": ".ico",
  "application/pdf": ".pdf",
};

export interface UploadedFile {
  name: string;
  path: string;
  url: string;
  size: number;
  mime: string;
}

interface ParsedPart {
  name: string;
  filename: string;
  mime: string;
  data: Buffer;
}

function isAllowedMime(mime: string): boolean {
  if (!mime) return false;
  if (mime.startsWith("image/")) return true;
  return ALLOWED_MIME.has(mime);
}

function sanitizeBasename(raw: string): string {
  const base = raw.replace(/\\/g, "/").split("/").pop() ?? "file";
  const noExt = base.replace(/\.[^.]*$/, "");
  const cleaned = noExt
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 40) || "file";
}

function inferExt(filename: string, mime: string): string {
  const existing = extname(filename).toLowerCase();
  if (existing && /^\.[a-z0-9]{2,5}$/.test(existing)) return existing;
  return MIME_EXT[mime.toLowerCase()] ?? ".bin";
}

function extractBoundary(ctype: string | undefined): string | null {
  if (!ctype) return null;
  const m = ctype.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!m) return null;
  return m[1] ?? m[2] ?? null;
}

// Parse one part's raw bytes: headers up to the first CRLFCRLF, body after.
// Returns null if the part is not a file upload.
function parsePart(raw: Buffer): ParsedPart | null {
  const sep = Buffer.from("\r\n\r\n");
  const headerEnd = raw.indexOf(sep);
  if (headerEnd < 0) return null;
  const headerText = raw.subarray(0, headerEnd).toString("utf8");
  const data = raw.subarray(headerEnd + sep.length);

  let name = "";
  let filename = "";
  let mime = "application/octet-stream";

  for (const line of headerText.split("\r\n")) {
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key === "content-disposition") {
      const nm = val.match(/\bname="([^"]*)"/i);
      const fn = val.match(/\bfilename="([^"]*)"/i);
      if (nm) name = nm[1] ?? "";
      if (fn) filename = fn[1] ?? "";
    } else if (key === "content-type") {
      mime = val.toLowerCase();
    }
  }
  if (!filename) return null; // not a file part — skip text fields
  return { name, filename, mime, data };
}

function parseMultipart(body: Buffer, boundary: string): ParsedPart[] {
  const delim = Buffer.from("--" + boundary);
  const out: ParsedPart[] = [];
  let pos = body.indexOf(delim);
  if (pos < 0) return out;
  pos += delim.length;

  while (pos < body.length) {
    // After a boundary we expect either "--" (final) or "\r\n" then part body.
    if (body[pos] === 0x2d && body[pos + 1] === 0x2d) break; // final "--"
    if (body[pos] === 0x0d && body[pos + 1] === 0x0a) pos += 2; // skip CRLF
    const next = body.indexOf(delim, pos);
    if (next < 0) break;
    // Part bytes end at CRLF immediately before the next boundary.
    const end = next - 2 >= pos && body[next - 2] === 0x0d && body[next - 1] === 0x0a ? next - 2 : next;
    const raw = body.subarray(pos, end);
    const part = parsePart(raw);
    if (part) out.push(part);
    pos = next + delim.length;
  }
  return out;
}

async function drainWithCap(req: IncomingMessage, cap: number): Promise<Buffer | "overflow"> {
  return new Promise((resolveBuf, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let overflowed = false;
    req.on("data", (chunk: Buffer | string) => {
      if (overflowed) return;
      const b = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      total += b.length;
      if (total > cap) {
        overflowed = true;
        try { req.destroy(); } catch { /* ignore */ }
        resolveBuf("overflow");
        return;
      }
      chunks.push(b);
    });
    req.on("end", () => {
      if (!overflowed) resolveBuf(Buffer.concat(chunks, total));
    });
    req.on("error", (err) => reject(err));
  });
}

function writeJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

export async function handleUploadRequest(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: { cwd: string },
): Promise<void> {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end("method not allowed");
    return;
  }

  const ctype = req.headers["content-type"];
  const boundary = extractBoundary(typeof ctype === "string" ? ctype : undefined);
  if (!boundary) {
    writeJson(res, 400, { ok: false, error: "expected multipart/form-data" });
    return;
  }

  const body = await drainWithCap(req, MAX_REQUEST_BYTES);
  if (body === "overflow") {
    writeJson(res, 413, { ok: false, error: `request exceeds ${MAX_REQUEST_BYTES} bytes` });
    return;
  }

  const parts = parseMultipart(body, boundary);
  if (!parts.length) {
    writeJson(res, 400, { ok: false, error: "no files in upload" });
    return;
  }

  const targetDir = resolve(ctx.cwd, "boards/assets/_chat");
  await mkdir(targetDir, { recursive: true });

  const saved: UploadedFile[] = [];
  const errors: Array<{ filename: string; reason: string }> = [];

  for (const part of parts) {
    if (!isAllowedMime(part.mime)) {
      errors.push({ filename: part.filename, reason: `mime not allowed: ${part.mime}` });
      continue;
    }
    if (part.data.length > MAX_FILE_BYTES) {
      errors.push({ filename: part.filename, reason: `file exceeds ${MAX_FILE_BYTES} bytes` });
      continue;
    }
    if (part.data.length === 0) {
      errors.push({ filename: part.filename, reason: "empty file" });
      continue;
    }
    const slug = sanitizeBasename(part.filename);
    const ext = inferExt(part.filename, part.mime);
    const stamp = Date.now().toString(36);
    const rand = randomBytes(2).toString("hex");
    const filename = `${stamp}-${rand}-${slug}${ext}`;
    const abs = resolve(targetDir, filename);
    try {
      await writeFile(abs, part.data);
      saved.push({
        name: part.filename,
        path: abs,
        url: `boards/assets/_chat/${filename}`,
        size: part.data.length,
        mime: part.mime,
      });
    } catch (err) {
      errors.push({
        filename: part.filename,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  writeJson(res, 200, { ok: true, files: saved, errors: errors.length ? errors : undefined });
}
