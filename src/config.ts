import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export interface BoardConfig {
  name: string;
  entry: string;
  width: number;
  height: number;
  scale?: number;
}

export interface BoardwrightConfig {
  boards: BoardConfig[];
  server?: {
    port?: number;
    host?: string;
  };
  render?: {
    defaultScale?: number;
    out?: string;
  };
}

const DEFAULT_CONFIG: BoardwrightConfig = {
  boards: [
    {
      name: "hello",
      entry: "boards/hello.jsx",
      width: 1320,
      height: 2868,
    },
  ],
  server: { port: 8765, host: "localhost" },
  render: { defaultScale: 1, out: "./out" },
};

export async function loadConfig(cwd: string): Promise<BoardwrightConfig> {
  const configPath = resolve(cwd, "boardwright.config.js");
  if (!existsSync(configPath)) {
    return DEFAULT_CONFIG;
  }
  // Cache-bust the dynamic import so edits to boardwright.config.js
  // are picked up on every request without restarting the server.
  const url = pathToFileURL(configPath).href + `?t=${Date.now()}`;
  const mod = (await import(url)) as {
    default?: BoardwrightConfig;
  };
  const cfg = mod.default;
  if (!cfg || !Array.isArray(cfg.boards)) {
    throw new Error(
      "boardwright.config.js must export a default { boards: [...] } object",
    );
  }
  for (const b of cfg.boards) {
    if (!b.name || !b.entry || !b.width || !b.height) {
      throw new Error(
        `Invalid board entry: ${JSON.stringify(b)} (need name, entry, width, height)`,
      );
    }
  }
  return {
    boards: cfg.boards,
    server: { ...DEFAULT_CONFIG.server, ...cfg.server },
    render: { ...DEFAULT_CONFIG.render, ...cfg.render },
  };
}

export function findBoard(
  cfg: BoardwrightConfig,
  name: string,
): BoardConfig | undefined {
  return cfg.boards.find((b) => b.name === name);
}
