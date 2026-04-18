import { startMcpServer } from "../mcp/server.js";

export interface McpOptions {
  cwd?: string;
}

export async function runMcp(opts: McpOptions): Promise<void> {
  await startMcpServer({ cwd: opts.cwd ?? process.cwd() });
  // Process stays alive until stdin EOF (handled by StdioServerTransport).
}
