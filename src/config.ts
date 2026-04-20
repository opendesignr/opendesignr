import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export interface BreakpointConfig {
  /** Short kebab-case label, e.g. "md", "sm", "xl". Unique per board. */
  label: string;
  /** Viewport width in pixels at this breakpoint. */
  width: number;
  /** Optional height override; defaults to the board's base height. */
  height?: number;
}

export interface BoardConfig {
  name: string;
  entry: string;
  width: number;
  height: number;
  scale?: number;
  /** Optional responsive breakpoints. When present, `useBreakpoint()` in JSX
   * returns the active label (defaults to `"base"`), and
   * `boardwright export --responsive=breakpoints` emits media queries for
   * each entry. */
  breakpoints?: BreakpointConfig[];
}

const BP_LABEL_RE = /^[a-z][a-z0-9-]*$/;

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
    if (b.breakpoints) {
      if (!Array.isArray(b.breakpoints)) {
        throw new Error(
          `board "${b.name}": breakpoints must be an array`,
        );
      }
      const seen = new Set<string>();
      for (const bp of b.breakpoints) {
        if (!bp || typeof bp.label !== "string" || !BP_LABEL_RE.test(bp.label)) {
          throw new Error(
            `board "${b.name}": breakpoint label must be kebab-case (got ${JSON.stringify(bp?.label)})`,
          );
        }
        if (bp.label === "base") {
          throw new Error(
            `board "${b.name}": "base" is a reserved breakpoint label`,
          );
        }
        if (seen.has(bp.label)) {
          throw new Error(
            `board "${b.name}": duplicate breakpoint label "${bp.label}"`,
          );
        }
        seen.add(bp.label);
        if (typeof bp.width !== "number" || bp.width <= 0) {
          throw new Error(
            `board "${b.name}": breakpoint "${bp.label}" needs a positive width`,
          );
        }
        if (bp.height !== undefined && (typeof bp.height !== "number" || bp.height <= 0)) {
          throw new Error(
            `board "${b.name}": breakpoint "${bp.label}" height must be a positive number`,
          );
        }
      }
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
