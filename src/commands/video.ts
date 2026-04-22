import { resolve, dirname, relative } from "node:path";
import { mkdir, writeFile, rm, readFile, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import {
  readConfig,
  writeConfig,
  rewriteFunctionName,
  toPascalCase,
  ok,
  note,
} from "./board-ops.js";
import { startDevServer } from "../server/dev-server.js";
import { emitMotionFromSource } from "../export/emit-motion.js";
import {
  validateVideoName,
  validateSceneName,
  videoEntryPath,
  sceneEntryPath,
  sceneFunctionName,
  blankVideoTemplate,
  blankSceneTemplate,
  insertSpriteIntoEntry,
  removeSpriteFromEntry,
  findVideoOrThrow,
  assertNoVideo,
  assertNoScene,
  ensureAnimationsJs,
} from "./video-ops.js";
import type { VideoConfig, SceneConfig } from "../config.js";

const cwd = (): string => process.cwd();

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface VideoAddOpts {
  name: string;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
}

export async function runVideoAdd(opts: VideoAddOpts): Promise<void> {
  validateVideoName(opts.name);
  const root = cwd();
  const cfg = await readConfig(root);
  assertNoVideo(cfg, opts.name);
  await ensureAnimationsJs(root);

  const width = opts.width ?? 1920;
  const height = opts.height ?? 1080;
  const duration = opts.duration ?? 8;
  const fps = opts.fps ?? 30;

  const entry = videoEntryPath(opts.name);
  const entryAbs = resolve(root, entry);
  if (existsSync(entryAbs)) {
    throw new Error(`${entry} already exists on disk — refusing to overwrite`);
  }
  await mkdir(dirname(entryAbs), { recursive: true });
  await writeFile(entryAbs, blankVideoTemplate(opts.name, width, height, duration), "utf-8");

  // Pre-create the empty scenes directory so adding scenes doesn't race on
  // the parent dir, and the user sees the convention immediately.
  const scenesDir = resolve(root, `videos/${opts.name}.scenes`);
  await mkdir(scenesDir, { recursive: true });

  const video: VideoConfig = {
    name: opts.name,
    entry,
    width,
    height,
    duration,
    fps,
    scenes: [],
  };
  cfg.videos = [...(cfg.videos ?? []), video];
  await writeConfig(root, cfg);

  ok(`video "${opts.name}" created (${width}×${height}, ${duration}s @ ${fps}fps)`);
  note(`entry: ${entry}`);
  note(`scenes dir: videos/${opts.name}.scenes/`);
  note(`open in browser: /?video=${opts.name}`);
  note(`add a scene: boardwright video add-scene ${opts.name} <scene-name>`);
}

export interface VideoRemoveOpts { name: string }

export async function runVideoRemove(opts: VideoRemoveOpts): Promise<void> {
  validateVideoName(opts.name);
  const root = cwd();
  const cfg = await readConfig(root);
  const video = findVideoOrThrow(cfg, opts.name);

  const entryAbs = resolve(root, video.entry);
  if (existsSync(entryAbs)) {
    await rm(entryAbs);
  }
  const scenesDir = resolve(root, `videos/${opts.name}.scenes`);
  if (existsSync(scenesDir)) {
    await rm(scenesDir, { recursive: true, force: true });
  }
  cfg.videos = (cfg.videos ?? []).filter((v) => v.name !== opts.name);
  await writeConfig(root, cfg);

  ok(`video "${opts.name}" removed (entry + scenes deleted, config updated)`);
}

export interface VideoRenameOpts { oldName: string; newName: string }

export async function runVideoRename(opts: VideoRenameOpts): Promise<void> {
  validateVideoName(opts.oldName);
  validateVideoName(opts.newName);
  if (opts.oldName === opts.newName) {
    note("old and new names are identical — nothing to do");
    return;
  }
  const root = cwd();
  const cfg = await readConfig(root);
  const video = findVideoOrThrow(cfg, opts.oldName);
  assertNoVideo(cfg, opts.newName);

  const oldEntryAbs = resolve(root, video.entry);
  const newEntry = videoEntryPath(opts.newName);
  const newEntryAbs = resolve(root, newEntry);
  if (existsSync(newEntryAbs)) {
    throw new Error(`${newEntry} already exists on disk — refusing to overwrite`);
  }

  // Rewrite the function name, the header comment, the `video add-scene`
  // hint, and the persistKey string literal so nothing in the entry keeps
  // pointing at the old name.
  const oldPascal = toPascalCase(opts.oldName);
  const newPascal = toPascalCase(opts.newName);
  const raw = await readFile(oldEntryAbs, "utf-8");
  const { updated: fnRenamed } = rewriteFunctionName(raw, oldPascal, newPascal);
  const rewritten = fnRenamed
    .replace(
      new RegExp(`^// Video: ${escapeRegex(opts.oldName)}$`, "m"),
      `// Video: ${opts.newName}`,
    )
    .replace(
      new RegExp(`video add-scene ${escapeRegex(opts.oldName)}`, "g"),
      `video add-scene ${opts.newName}`,
    )
    .replace(
      new RegExp(`persistKey=${escapeRegex(JSON.stringify(opts.oldName))}`, "g"),
      `persistKey=${JSON.stringify(opts.newName)}`,
    );
  await writeFile(oldEntryAbs, rewritten, "utf-8");
  await rename(oldEntryAbs, newEntryAbs);

  // Move the scenes directory.
  const oldScenesDir = resolve(root, `videos/${opts.oldName}.scenes`);
  const newScenesDir = resolve(root, `videos/${opts.newName}.scenes`);
  if (existsSync(oldScenesDir)) {
    await rename(oldScenesDir, newScenesDir);
  }

  // Update scene entry paths to point at the new directory.
  const newScenes: SceneConfig[] = (video.scenes ?? []).map((s) => ({
    ...s,
    entry: sceneEntryPath(opts.newName, s.name),
  }));

  cfg.videos = (cfg.videos ?? []).map((v) =>
    v.name === opts.oldName
      ? { ...v, name: opts.newName, entry: newEntry, scenes: newScenes }
      : v,
  );
  await writeConfig(root, cfg);

  ok(`video "${opts.oldName}" → "${opts.newName}" (entry, function, scenes dir, config all updated)`);
}

export interface VideoAddSceneOpts {
  video: string;
  scene: string;
  start?: number;
  end?: number;
  fromBoard?: string;
}

export async function runVideoAddScene(opts: VideoAddSceneOpts): Promise<void> {
  validateVideoName(opts.video);
  validateSceneName(opts.scene);
  const root = cwd();
  const cfg = await readConfig(root);
  const video = findVideoOrThrow(cfg, opts.video);
  assertNoScene(video, opts.scene);
  await ensureAnimationsJs(root);

  const start = opts.start ?? 0;
  const end = opts.end ?? Math.min(video.duration, start + 3);
  if (end <= start) {
    throw new Error(`scene end (${end}) must be greater than start (${start})`);
  }
  if (end > video.duration) {
    note(`scene end (${end}s) exceeds video duration (${video.duration}s) — clamping`);
  }

  const sceneEntry = sceneEntryPath(opts.video, opts.scene);
  const sceneAbs = resolve(root, sceneEntry);
  if (existsSync(sceneAbs)) {
    throw new Error(`${sceneEntry} already exists on disk — refusing to overwrite`);
  }
  await mkdir(dirname(sceneAbs), { recursive: true });

  // --from-board: wrap the existing board component instead of writing a
  // blank scene. The board's component is exposed as window.<Pascal> via the
  // standard board pattern, so referencing it directly works.
  let body: string;
  if (opts.fromBoard) {
    const board = cfg.boards.find((b) => b.name === opts.fromBoard);
    if (!board) {
      throw new Error(`--from-board: board "${opts.fromBoard}" not found`);
    }
    const fn = sceneFunctionName(opts.scene);
    const boardPascal = toPascalCase(opts.fromBoard);
    body = `// Scene: ${opts.scene}  (${start}s → ${end}s, wraps board "${opts.fromBoard}")
const { useSprite, Easing, clamp } = window;

function ${fn}() {
  const { localTime, duration } = useSprite();
  // Crossfade in over the first 0.4s, out over the last 0.4s.
  const fadeIn = Easing.easeOutCubic(clamp(localTime / 0.4, 0, 1));
  const fadeOut = Easing.easeInCubic(clamp((localTime - (duration - 0.4)) / 0.4, 0, 1));
  const opacity = fadeIn * (1 - fadeOut);
  return (
    <div style={{ position: "absolute", inset: 0, opacity, willChange: "opacity" }}>
      <${boardPascal} />
    </div>
  );
}

Object.assign(window, { ${fn} });
`;
  } else {
    body = blankSceneTemplate(opts.scene, start, end);
  }
  await writeFile(sceneAbs, body, "utf-8");

  // Patch the entry: insert a <Sprite> child inside <Stage>.
  const entryAbs = resolve(root, video.entry);
  const entrySrc = await readFile(entryAbs, "utf-8");
  const newSceneEntry: SceneConfig = {
    name: opts.scene,
    entry: sceneEntry,
    start,
    end,
  };
  const patched = insertSpriteIntoEntry(entrySrc, newSceneEntry);
  await writeFile(entryAbs, patched, "utf-8");

  // Update config.
  cfg.videos = (cfg.videos ?? []).map((v) =>
    v.name === opts.video
      ? { ...v, scenes: [...(v.scenes ?? []), newSceneEntry] }
      : v,
  );
  await writeConfig(root, cfg);

  ok(`scene "${opts.scene}" added to video "${opts.video}" (${start}s → ${end}s)`);
  note(`file: ${sceneEntry}`);
  note(`<Sprite start={${start}} end={${end}}><${sceneFunctionName(opts.scene)} /></Sprite> patched into ${video.entry}`);
}

export interface VideoRemoveSceneOpts {
  video: string;
  scene: string;
}

export async function runVideoRemoveScene(opts: VideoRemoveSceneOpts): Promise<void> {
  validateVideoName(opts.video);
  validateSceneName(opts.scene);
  const root = cwd();
  const cfg = await readConfig(root);
  const video = findVideoOrThrow(cfg, opts.video);
  const sc = (video.scenes ?? []).find((s) => s.name === opts.scene);
  if (!sc) {
    throw new Error(`scene "${opts.scene}" not found in video "${opts.video}"`);
  }

  const sceneAbs = resolve(root, sc.entry);
  if (existsSync(sceneAbs)) {
    await rm(sceneAbs);
  }
  const entryAbs = resolve(root, video.entry);
  const entrySrc = await readFile(entryAbs, "utf-8");
  const patched = removeSpriteFromEntry(entrySrc, opts.scene);
  await writeFile(entryAbs, patched, "utf-8");

  cfg.videos = (cfg.videos ?? []).map((v) =>
    v.name === opts.video
      ? { ...v, scenes: (v.scenes ?? []).filter((s) => s.name !== opts.scene) }
      : v,
  );
  await writeConfig(root, cfg);

  ok(`scene "${opts.scene}" removed from video "${opts.video}"`);
}

export interface VideoExportOpts {
  name: string;
  format: "frames" | "gif" | "mp4";
  out?: string;
  port?: number;
  fps?: number;
}

export async function runVideoExport(opts: VideoExportOpts): Promise<void> {
  validateVideoName(opts.name);
  const root = cwd();
  const cfg = await readConfig(root);
  const video = findVideoOrThrow(cfg, opts.name);
  await ensureAnimationsJs(root);

  const outDir = resolve(root, opts.out ?? "out/export", opts.name);
  const port = opts.port ?? 0;
  const fps = opts.fps ?? video.fps ?? 30;

  // Start a transient dev server so the browser has something to talk to.
  const server = await startDevServer({
    cwd: root,
    port,
    host: "localhost",
  });
  try {
    const artifacts = await emitMotionFromSource({
      source: {
        name: video.name,
        width: video.width,
        height: video.height,
        urlPath: `/?video=${encodeURIComponent(video.name)}&_render=1`,
      },
      serverUrl: server.url,
      outDir,
      format: opts.format,
      fps,
      durationMs: Math.round(video.duration * 1000),
    });
    ok(`video "${opts.name}" exported (${opts.format})`);
    for (const a of artifacts) {
      const summary = a.summary ? ` — ${a.summary}` : "";
      console.log(`  · ${a.format}: ${relative(root, a.path)}${summary}`);
    }
  } finally {
    await server.close();
  }
}

export async function runVideoList(): Promise<void> {
  const cfg = await readConfig(cwd());
  const videos = cfg.videos ?? [];
  if (videos.length === 0) {
    console.log("(no videos — `boardwright video add <name>` to create one)");
    return;
  }
  for (const v of videos) {
    const sceneCount = (v.scenes ?? []).length;
    console.log(
      `[1m${v.name}[0m  ${v.width}×${v.height}  ${v.duration}s @ ${v.fps ?? 30}fps  · ${sceneCount} scene${sceneCount === 1 ? "" : "s"}`,
    );
    for (const s of v.scenes ?? []) {
      const range = typeof s.start === "number" && typeof s.end === "number"
        ? `${s.start}s → ${s.end}s`
        : "(no timing)";
      console.log(`  · ${s.name}  ${range}`);
    }
  }
}
