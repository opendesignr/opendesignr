import { startHubServer } from "../server/hub.js";

export interface HomeOptions {
  port: number;
  host: string;
  provider?: string;
}

export async function runHome(opts: HomeOptions): Promise<void> {
  const server = await startHubServer(opts);
  console.log(`\u001b[32m\u2713\u001b[0m boardwright home at ${server.url}`);
  console.log("  Ctrl+C to stop.");

  const shutdown = async () => {
    console.log("\nShutting down...");
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
