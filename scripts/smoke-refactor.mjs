import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    stdio: "inherit",
    cwd: resolve("."),
    env: process.env,
    ...opts,
  });
  if (res.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed with ${res.status}`);
  }
}

const temp = await mkdtemp(join(tmpdir(), "opendesignr-smoke-"));

run(process.execPath, ["dist/cli.js", "init", temp, "--no-skills", "--no-register"]);

const env = { ...process.env, TDIR: temp };
run(process.execPath, ["scripts/smoke-instance-override.mjs"], { env });
run(process.execPath, ["scripts/smoke-key-conditional.mjs"], { env });

console.log(`smoke canvas: ${temp}`);
