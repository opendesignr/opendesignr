const warned = new Set<string>();

function warnLegacy(legacy: string, current: string): void {
  if (warned.has(legacy)) return;
  warned.add(legacy);
  process.stderr.write(
    `opendesignr: using legacy env var ${legacy} — please rename to ${current}\n`,
  );
}

export function readEnv(currentKey: string, legacyKey: string): string | undefined {
  const current = process.env[currentKey];
  if (current !== undefined) return current;
  const legacy = process.env[legacyKey];
  if (legacy !== undefined) {
    warnLegacy(legacyKey, currentKey);
    return legacy;
  }
  return undefined;
}

export function readEnvFlag(currentKey: string, legacyKey: string): boolean {
  return readEnv(currentKey, legacyKey) === "1";
}

export function readEnvWithDefault(
  currentKey: string,
  legacyKey: string,
  fallback: string,
): string {
  return readEnv(currentKey, legacyKey) ?? fallback;
}
