import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli.ts"],
  format: ["esm"],
  target: "node20",
  outDir: "dist",
  clean: true,
  splitting: false,
  minify: false,
  sourcemap: true,
  shims: true,
  banner: { js: "#!/usr/bin/env node" },
  // `openai` uses some CJS-dependent transitive packages; keep it external
  // so Node's ESM loader resolves it at runtime.
  external: ["openai"],
});
