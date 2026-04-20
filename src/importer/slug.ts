const NAME_RE = /^[a-z][a-z0-9-]*$/;

function sanitize(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function deriveSlug(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `imported-${Date.now().toString(36)}`;
  }

  const host = parsed.hostname.replace(/^www\./, "").replace(/\./g, "-");
  const pathSegs = parsed.pathname.split("/").filter((s) => s.length > 0);
  const pathPart = pathSegs.slice(0, 2).join("-");

  let base = sanitize(host);
  if (pathPart) {
    const sanitizedPath = sanitize(pathPart);
    if (sanitizedPath.length > 0) base = `${base}-${sanitizedPath}`;
  }

  const prefixed = `imported-${base}`;
  const trimmed = prefixed.slice(0, 60).replace(/-+$/, "");

  if (!NAME_RE.test(trimmed)) {
    return `imported-${Date.now().toString(36)}`;
  }
  return trimmed;
}
