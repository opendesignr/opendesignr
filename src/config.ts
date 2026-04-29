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

/** A scene file inside a video composition. Loaded as a `text/bw-jsx` script
 * before the video entry, so its component (e.g. window.SceneIntro) is
 * available when the entry renders the composition root. */
export interface SceneConfig {
  /** kebab-case scene id, unique within the video. */
  name: string;
  /** Path to the .jsx file, relative to the project root. */
  entry: string;
  /** Playhead window (seconds) — informational; the entry composition is
   * what actually decides when to render. CLI `add-scene` writes a
   * <Sprite start={x} end={y}> wrapper using these values. */
  start?: number;
  end?: number;
}

/** A video composition: a Stage + a chain of scene scripts. Renders at
 * `?video=<name>` in the dev server, exports via the existing emit-motion
 * pipeline (frames/gif/mp4) since Stage registers with window.__bwMotion. */
export interface VideoConfig {
  name: string;
  /** Path to the entry .jsx that mounts <Stage> + composition root. */
  entry: string;
  width: number;
  height: number;
  /** Composition duration in seconds — must match the <Stage duration={...}>
   * value so the motion-export frame count is correct. */
  duration: number;
  fps?: number;
  scenes?: SceneConfig[];
}

export interface BoardwrightConfig {
  boards: BoardConfig[];
  videos?: VideoConfig[];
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

/** Filenames the loader will try, newest first. New canvases scaffold
 * `opendesignr.config.js`; canvases scaffolded before the rename keep using
 * `boardwright.config.js` until the user renames manually. */
export const CONFIG_FILENAMES = ["opendesignr.config.js", "boardwright.config.js"] as const;

export function findConfigPath(cwd: string): string | null {
  for (const name of CONFIG_FILENAMES) {
    const p = resolve(cwd, name);
    if (existsSync(p)) return p;
  }
  return null;
}

export async function loadConfig(cwd: string): Promise<BoardwrightConfig> {
  const configPath = findConfigPath(cwd);
  if (!configPath) {
    return DEFAULT_CONFIG;
  }
  // Cache-bust the dynamic import so edits to the config file
  // are picked up on every request without restarting the server.
  const url = pathToFileURL(configPath).href + `?t=${Date.now()}`;
  const mod = (await import(url)) as {
    default?: BoardwrightConfig;
  };
  const cfg = mod.default;
  if (!cfg || !Array.isArray(cfg.boards)) {
    throw new Error(
      "opendesignr.config.js (or legacy boardwright.config.js) must export a default { boards: [...] } object",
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
  if (cfg.videos !== undefined) {
    if (!Array.isArray(cfg.videos)) {
      throw new Error("opendesignr.config.js: videos must be an array");
    }
    const seenVideo = new Set<string>();
    for (const v of cfg.videos) {
      if (!v || typeof v.name !== "string" || typeof v.entry !== "string"
        || typeof v.width !== "number" || typeof v.height !== "number"
        || typeof v.duration !== "number") {
        throw new Error(
          `Invalid video entry: ${JSON.stringify(v)} (need name, entry, width, height, duration)`,
        );
      }
      if (seenVideo.has(v.name)) {
        throw new Error(`duplicate video name "${v.name}"`);
      }
      seenVideo.add(v.name);
      if (v.scenes) {
        if (!Array.isArray(v.scenes)) {
          throw new Error(`video "${v.name}": scenes must be an array`);
        }
        const seenScene = new Set<string>();
        for (const s of v.scenes) {
          if (!s || typeof s.name !== "string" || typeof s.entry !== "string") {
            throw new Error(
              `video "${v.name}": invalid scene ${JSON.stringify(s)} (need name, entry)`,
            );
          }
          if (seenScene.has(s.name)) {
            throw new Error(`video "${v.name}": duplicate scene "${s.name}"`);
          }
          seenScene.add(s.name);
        }
      }
    }
  }
  return {
    boards: cfg.boards,
    videos: cfg.videos ?? [],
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

export function findVideo(
  cfg: BoardwrightConfig,
  name: string,
): VideoConfig | undefined {
  return (cfg.videos ?? []).find((v) => v.name === name);
}
