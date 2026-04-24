#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");
const SRC = join(ROOT, "src");

const HEADER = [
  "// SPDX-License-Identifier: Apache-2.0",
  "// Copyright 2026 Ahmet Gül",
  "",
].join("\n");

const MARKER = "SPDX-License-Identifier";

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const s = statSync(full);
    if (s.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|mts|cts)$/.test(entry)) out.push(full);
  }
  return out;
}

let added = 0;
let skipped = 0;

for (const file of walk(SRC)) {
  const src = readFileSync(file, "utf8");
  if (src.includes(MARKER)) {
    skipped++;
    continue;
  }
  writeFileSync(file, HEADER + "\n" + src);
  added++;
}

console.log(`license headers — added: ${added}, skipped: ${skipped}`);
