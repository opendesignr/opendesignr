import { fileURLToPath } from "node:url";
import { startDevServer } from "../server/dev-server.js";
import { resolveProviderId } from "../server/providers/index.js";

export interface ServeOptions {
  port: number;
  host: string;
  provider?: string;
}

export async function runServe(opts: ServeOptions): Promise<void> {
  const providerId = resolveProviderId(opts.provider);
  const server = await startDevServer({
    cwd: process.cwd(),
    port: opts.port,
    host: opts.host,
    providerId,
    providerLockedByCli: !!opts.provider,
  });

  console.log(`\u001b[32m\u2713\u001b[0m boardwright serving at ${server.url}`);
  console.log(`  provider: ${providerId}`);
  console.log(`  binary: ${fileURLToPath(import.meta.url)}  pid: ${process.pid}`);
  console.log("  Edit any .jsx/.html/.json/.svg — browser auto-reloads.");
  console.log("  Ctrl+C to stop.");

  const shutdown = async () => {
    console.log("\nShutting down...");
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
