import type { IncomingMessage, ServerResponse } from "node:http";

export async function readTextBody(
  req: IncomingMessage,
  maxBytes = 1_000_000,
): Promise<string> {
  let body = "";
  for await (const chunk of req) {
    body += typeof chunk === "string" ? chunk : chunk.toString();
    if (body.length > maxBytes) {
      const err = new Error("payload too large");
      err.name = "PayloadTooLargeError";
      throw err;
    }
  }
  return body;
}

export async function readJsonBody<T>(
  req: IncomingMessage,
  maxBytes?: number,
): Promise<T> {
  const body = await readTextBody(req, maxBytes);
  return JSON.parse(body || "{}") as T;
}

export function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

export function methodNotAllowed(res: ServerResponse, json = false): void {
  if (json) {
    sendJson(res, 405, { ok: false, reason: "method not allowed" });
    return;
  }
  res.statusCode = 405;
  res.end("method not allowed");
}
