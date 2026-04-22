import { cp } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { VideoConfig, SceneConfig, BoardwrightConfig } from "../config.js";
import { KEBAB_NAME_RE, toPascalCase, note } from "./board-ops.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Copy `animations.jsx` from the shipped template into the project if it's
 * missing. Runs before any video command so pre-video projects pick up the
 * framework automatically instead of failing with `window.Stage is undefined`
 * at runtime. Idempotent — never overwrites an existing file (the user may
 * have customized theirs). */
export async function ensureAnimationsJs(cwd: string): Promise<void> {
  const target = resolve(cwd, "animations.jsx");
  if (existsSync(target)) return;
  const src = resolve(__dirname, "../template/animations.jsx");
  if (!existsSync(src)) {
    throw new Error(
      `animations.jsx template missing at ${src} — reinstall boardwright.`,
    );
  }
  await cp(src, target);
  note(`copied animations.jsx into project (video framework)`);
}

export function validateVideoName(name: string): void {
  if (!KEBAB_NAME_RE.test(name)) {
    throw new Error(
      `invalid video name "${name}" — must be lowercase kebab-case (e.g. "nova-teaser")`,
    );
  }
}

export function validateSceneName(name: string): void {
  if (!KEBAB_NAME_RE.test(name)) {
    throw new Error(
      `invalid scene name "${name}" — must be lowercase kebab-case (e.g. "intro")`,
    );
  }
}

export function videoEntryPath(name: string): string {
  return `videos/${name}.jsx`;
}

export function sceneEntryPath(videoName: string, sceneName: string): string {
  return `videos/${videoName}.scenes/${sceneName}.jsx`;
}

export function sceneFunctionName(sceneName: string): string {
  return "Scene" + toPascalCase(sceneName);
}

/** The marker the CLI looks for inside the video entry to know where to
 * insert/remove scene tags. Lives inside the <Stage> children. */
export const SCENES_MARKER = "{/* SCENES */}";

export function blankVideoTemplate(
  name: string,
  width: number,
  height: number,
  duration: number,
): string {
  const pascal = toPascalCase(name);
  return `// Video: ${name}
// Composition root — Stage drives the timeline; child <Sprite>'s gate scenes.
// Use \`boardwright video add-scene ${name} <scene>\` to register a new scene.
const { Stage } = window;

function ${pascal}() {
  return (
    <Stage
      width={${width}}
      height={${height}}
      duration={${duration}}
      background="#0a0a0a"
      persistKey=${JSON.stringify(name)}
      autoplay={true}
      loop={true}
    >
      ${SCENES_MARKER}
    </Stage>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<${pascal} />);
`;
}

export function blankSceneTemplate(
  sceneName: string,
  start: number,
  end: number,
): string {
  const fn = sceneFunctionName(sceneName);
  const dur = Math.max(0.1, end - start);
  return `// Scene: ${sceneName}  (${start}s → ${end}s)
// Within a scene, useSprite() returns { localTime, progress, duration }.
// Drive any animation off localTime + an Easing function.
const { useSprite, Easing, clamp, interpolate } = window;

function ${fn}() {
  const { localTime } = useSprite();

  // Title fades in over the first 0.5s of the scene.
  const titleOpacity = Easing.easeOutCubic(clamp(localTime / 0.5, 0, 1));
  const titleY = (1 - titleOpacity) * 24;

  return (
    <div style={{
      position: "absolute", inset: 0,
      display: "flex", alignItems: "center", justifyContent: "center",
      background: "#0a0a0a",
      fontFamily: "Inter, system-ui, sans-serif",
    }}>
      <h1 style={{
        margin: 0,
        opacity: titleOpacity,
        transform: \`translateY(\${titleY}px)\`,
        fontSize: 140, fontWeight: 800, color: "#fafaf9",
        letterSpacing: "-0.04em",
      }}>
        ${sceneName}
      </h1>
    </div>
  );
}

Object.assign(window, { ${fn} });
// duration: ~${dur.toFixed(2)}s
`;
}

/** Build the JSX line that registers a scene inside the video entry's
 * <Stage> children. Inserted right above the SCENES_MARKER. */
export function sceneSpriteLine(scene: SceneConfig): string {
  const fn = sceneFunctionName(scene.name);
  const start = typeof scene.start === "number" ? scene.start : 0;
  const endPart = typeof scene.end === "number" ? ` end={${scene.end}}` : "";
  return `<Sprite start={${start}}${endPart}><${fn} /></Sprite>`;
}

/** Insert a new <Sprite> line above the SCENES_MARKER. Idempotent: if the
 * scene's function tag is already present in the file, returns the source
 * unchanged. Preserves the indentation the marker was found at. */
export function insertSpriteIntoEntry(src: string, scene: SceneConfig): string {
  const fn = sceneFunctionName(scene.name);
  if (new RegExp(`<${fn}\\s*/>`).test(src)) return src;
  const match = /^([ \t]*)\{\/\* SCENES \*\/\}/m.exec(src);
  if (!match) {
    throw new Error(
      `video entry is missing the ${SCENES_MARKER} marker — cannot find where to insert the scene`,
    );
  }
  const indent = match[1] ?? "";
  return src.replace(
    match[0],
    `${indent}${sceneSpriteLine(scene)}\n${indent}${SCENES_MARKER}`,
  );
}

/** Remove a scene's <Sprite>...</Sprite> line(s) from the entry. Matches the
 * whole line containing `<SceneXxx />`. */
export function removeSpriteFromEntry(src: string, sceneName: string): string {
  const fn = sceneFunctionName(sceneName);
  // Greedy line-match: any line that contains `<SceneXxx />` (with or without
  // a wrapping <Sprite>) gets dropped.
  const re = new RegExp(`^.*<${fn}\\s*/>.*\\n`, "gm");
  return src.replace(re, "");
}

export function findVideoOrThrow(cfg: BoardwrightConfig, name: string): VideoConfig {
  const v = (cfg.videos ?? []).find((x) => x.name === name);
  if (!v) throw new Error(`video "${name}" not found`);
  return v;
}

export function assertNoVideo(cfg: BoardwrightConfig, name: string): void {
  if ((cfg.videos ?? []).some((v) => v.name === name)) {
    throw new Error(`video "${name}" already exists`);
  }
}

export function assertNoScene(video: VideoConfig, name: string): void {
  if ((video.scenes ?? []).some((s) => s.name === name)) {
    throw new Error(`scene "${name}" already exists in video "${video.name}"`);
  }
}
