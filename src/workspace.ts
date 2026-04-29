import { constants, existsSync, symlinkSync } from "node:fs";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { readEnv } from "./env-alias.js";

export type WorkspaceProjectKind = "managed" | "linked";

export interface WorkspaceProject {
  id: string;
  name: string;
  slug: string;
  path: string;
  kind: WorkspaceProjectKind;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
  archived?: boolean;
}

export interface WorkspaceRegistry {
  version: 1;
  projects: WorkspaceProject[];
}

// Tests should never touch the user's actual home directory. vitest sets
// VITEST=true (and NODE_ENV=test); under those, skip the legacy-symlink leg
// entirely and just return the new path.
const inTestEnv = !!process.env.VITEST || process.env.NODE_ENV === "test";

function resolveWorkspaceDir(): string {
  const explicit = readEnv("OPENDESIGNR_WORKSPACE_DIR", "BOARDWRIGHT_WORKSPACE_DIR");
  if (explicit) return resolve(explicit);
  const newDir = resolve(homedir(), ".opendesignr");
  if (inTestEnv) return newDir;
  const legacyDir = resolve(homedir(), ".boardwright");
  if (existsSync(newDir)) return newDir;
  if (existsSync(legacyDir)) {
    try {
      symlinkSync(legacyDir, newDir, "dir");
      process.stderr.write(
        `opendesignr: linked legacy workspace ${legacyDir} → ${newDir}\n`,
      );
    } catch {
      return legacyDir;
    }
  }
  return newDir;
}

function resolveProjectsRoot(): string {
  const explicit = readEnv("OPENDESIGNR_PROJECTS_DIR", "BOARDWRIGHT_PROJECTS_DIR");
  if (explicit) return resolve(explicit);
  const newDir = resolve(homedir(), "OpenDesignr");
  if (inTestEnv) return newDir;
  const legacyDir = resolve(homedir(), "Boardwright");
  if (existsSync(newDir)) return newDir;
  if (existsSync(legacyDir)) {
    try {
      symlinkSync(legacyDir, newDir, "dir");
      process.stderr.write(
        `opendesignr: linked legacy projects dir ${legacyDir} → ${newDir}\n`,
      );
    } catch {
      return legacyDir;
    }
  }
  return newDir;
}

export const WORKSPACE_DIR = resolveWorkspaceDir();
export const WORKSPACE_REGISTRY = resolve(WORKSPACE_DIR, "workspace.json");
export const MANAGED_PROJECTS_ROOT = resolveProjectsRoot();

const PROJECT_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9 _.-]*$/;
const SLUG_RE = /^[a-z][a-z0-9-]*$/;

export function slugifyProjectName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug || !SLUG_RE.test(slug)) {
    throw new Error(`invalid project name "${name}"`);
  }
  return slug;
}

export async function readWorkspaceRegistry(): Promise<WorkspaceRegistry> {
  try {
    const raw = await readFile(WORKSPACE_REGISTRY, "utf-8");
    const parsed = JSON.parse(raw) as WorkspaceRegistry;
    if (parsed?.version !== 1 || !Array.isArray(parsed.projects)) {
      return { version: 1, projects: [] };
    }
    return {
      version: 1,
      projects: parsed.projects.filter(isWorkspaceProject),
    };
  } catch {
    return { version: 1, projects: [] };
  }
}

export async function writeWorkspaceRegistry(
  registry: WorkspaceRegistry,
): Promise<void> {
  await mkdir(WORKSPACE_DIR, { recursive: true });
  const tmp = resolve(
    WORKSPACE_DIR,
    `workspace.${process.pid}.${Date.now()}.tmp`,
  );
  await writeFile(tmp, JSON.stringify(registry, null, 2) + "\n", "utf-8");
  await rename(tmp, WORKSPACE_REGISTRY);
}

export async function registerWorkspaceProject(input: {
  name?: string;
  path: string;
  kind: WorkspaceProjectKind;
}): Promise<WorkspaceProject> {
  const path = resolve(input.path);
  await assertBoardwrightProject(path);
  const registry = await readWorkspaceRegistry();
  const now = new Date().toISOString();
  const existing = registry.projects.find((p) => resolve(p.path) === path);
  if (existing) {
    existing.name = cleanProjectName(input.name ?? existing.name);
    existing.slug = uniqueSlug(registry, slugifyProjectName(existing.name), existing.id);
    existing.kind = input.kind;
    existing.path = path;
    existing.updatedAt = now;
    existing.archived = false;
    await writeWorkspaceRegistry(registry);
    return existing;
  }

  const name = cleanProjectName(input.name ?? basename(path));
  const id = randomUUID();
  const project: WorkspaceProject = {
    id,
    name,
    slug: uniqueSlug(registry, slugifyProjectName(name)),
    path,
    kind: input.kind,
    createdAt: now,
    updatedAt: now,
  };
  registry.projects.push(project);
  await writeWorkspaceRegistry(registry);
  return project;
}

export async function createManagedProjectRecord(input: {
  name: string;
  path: string;
}): Promise<WorkspaceProject> {
  return registerWorkspaceProject({
    name: input.name,
    path: input.path,
    kind: "managed",
  });
}

export async function linkWorkspaceProject(path: string): Promise<WorkspaceProject> {
  return registerWorkspaceProject({ path, kind: "linked" });
}

export async function updateWorkspaceProject(
  id: string,
  patch: Partial<Pick<WorkspaceProject, "name" | "archived" | "lastOpenedAt">>,
): Promise<WorkspaceProject> {
  const registry = await readWorkspaceRegistry();
  const project = registry.projects.find((p) => p.id === id);
  if (!project) throw new Error(`project "${id}" not found`);
  if (patch.name !== undefined) {
    project.name = cleanProjectName(patch.name);
    project.slug = uniqueSlug(registry, slugifyProjectName(project.name), project.id);
  }
  if (patch.archived !== undefined) project.archived = patch.archived;
  if (patch.lastOpenedAt !== undefined) project.lastOpenedAt = patch.lastOpenedAt;
  project.updatedAt = new Date().toISOString();
  await writeWorkspaceRegistry(registry);
  return project;
}

export async function unlinkWorkspaceProject(id: string): Promise<void> {
  const registry = await readWorkspaceRegistry();
  const next = registry.projects.filter((p) => p.id !== id);
  if (next.length === registry.projects.length) {
    throw new Error(`project "${id}" not found`);
  }
  await writeWorkspaceRegistry({ version: 1, projects: next });
}

export async function resolveWorkspaceProject(idOrSlug: string): Promise<WorkspaceProject> {
  const registry = await readWorkspaceRegistry();
  const project = registry.projects.find(
    (p) => p.id === idOrSlug || p.slug === idOrSlug,
  );
  if (!project) throw new Error(`project "${idOrSlug}" not found`);
  return project;
}

async function hasReadableConfig(path: string): Promise<boolean> {
  for (const name of ["opendesignr.config.js", "boardwright.config.js"]) {
    try {
      await access(resolve(path, name), constants.R_OK);
      return true;
    } catch {
      // try next
    }
  }
  return false;
}

export async function isBoardwrightProject(path: string): Promise<boolean> {
  try {
    await access(resolve(path, "canvas.html"), constants.R_OK);
  } catch {
    return false;
  }
  return hasReadableConfig(path);
}

export function isBoardwrightProjectSync(path: string): boolean {
  return (
    (existsSync(resolve(path, "opendesignr.config.js")) ||
      existsSync(resolve(path, "boardwright.config.js"))) &&
    existsSync(resolve(path, "canvas.html"))
  );
}

export async function assertBoardwrightProject(path: string): Promise<void> {
  if (!(await isBoardwrightProject(path))) {
    throw new Error(`${path} is not an OpenDesignr project`);
  }
}

export async function ensureManagedProjectsRoot(): Promise<string> {
  await mkdir(MANAGED_PROJECTS_ROOT, { recursive: true });
  return MANAGED_PROJECTS_ROOT;
}

export function managedProjectPath(slug: string): string {
  return resolve(MANAGED_PROJECTS_ROOT, slug);
}

function cleanProjectName(name: string): string {
  const trimmed = name.trim();
  if (!PROJECT_NAME_RE.test(trimmed)) {
    throw new Error(`invalid project name "${name}"`);
  }
  return trimmed;
}

function uniqueSlug(
  registry: WorkspaceRegistry,
  base: string,
  ignoreId?: string,
): string {
  let slug = base;
  let i = 2;
  const taken = (candidate: string) =>
    registry.projects.some((p) => p.id !== ignoreId && p.slug === candidate);
  while (taken(slug)) {
    slug = `${base}-${i++}`;
  }
  return slug;
}

function isWorkspaceProject(value: unknown): value is WorkspaceProject {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<WorkspaceProject>;
  return (
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.slug === "string" &&
    typeof p.path === "string" &&
    (p.kind === "managed" || p.kind === "linked") &&
    typeof p.createdAt === "string" &&
    typeof p.updatedAt === "string"
  );
}
