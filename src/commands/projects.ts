import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { startDevServer } from "../server/dev-server.js";
import {
  createManagedProjectRecord,
  ensureManagedProjectsRoot,
  linkWorkspaceProject,
  managedProjectPath,
  readWorkspaceRegistry,
  resolveWorkspaceProject,
  slugifyProjectName,
  unlinkWorkspaceProject,
  updateWorkspaceProject,
  type WorkspaceProject,
} from "../workspace.js";
import { resolveProviderId } from "../server/providers/index.js";
import { scaffoldCanvasProject } from "./init.js";

export async function createManagedProject(
  name: string,
  skipSkills: boolean,
): Promise<WorkspaceProject> {
  await ensureManagedProjectsRoot();
  const base = slugifyProjectName(name);
  let slug = base;
  let i = 2;
  while (existsSync(managedProjectPath(slug))) {
    slug = `${base}-${i++}`;
  }
  const target = managedProjectPath(slug);
  await mkdir(resolve(target, ".."), { recursive: true });
  await scaffoldCanvasProject({ target, force: false, skipSkills });
  return createManagedProjectRecord({ name, path: target });
}

export async function runProjectsList(): Promise<void> {
  const registry = await readWorkspaceRegistry();
  if (registry.projects.length === 0) {
    console.log("No Boardwright projects registered.");
    return;
  }
  for (const p of registry.projects) {
    const state = p.archived ? "archived" : p.kind;
    console.log(`${p.slug}\t${state}\t${p.path}`);
  }
}

export async function runProjectsLink(path: string): Promise<void> {
  const project = await linkWorkspaceProject(path);
  console.log(`\u001b[32m\u2713\u001b[0m linked ${project.name} → ${project.path}`);
}

export async function runProjectsCreate(opts: {
  name: string;
  skipSkills: boolean;
}): Promise<void> {
  const project = await createManagedProject(opts.name, opts.skipSkills);
  console.log(`\u001b[32m\u2713\u001b[0m created ${project.name} → ${project.path}`);
}

export async function runProjectsUnlink(id: string): Promise<void> {
  const project = await resolveWorkspaceProject(id);
  await unlinkWorkspaceProject(project.id);
  console.log(`\u001b[32m\u2713\u001b[0m unlinked ${id}`);
}

export async function runProjectsArchive(id: string, archived: boolean): Promise<void> {
  const found = await resolveWorkspaceProject(id);
  const project = await updateWorkspaceProject(found.id, { archived });
  console.log(
    `\u001b[32m\u2713\u001b[0m ${archived ? "archived" : "restored"} ${project.name}`,
  );
}

export async function runProjectsRename(id: string, name: string): Promise<void> {
  const found = await resolveWorkspaceProject(id);
  const project = await updateWorkspaceProject(found.id, { name });
  console.log(`\u001b[32m\u2713\u001b[0m renamed ${found.slug} → ${project.name}`);
}

export async function runProjectsOpen(opts: {
  id: string;
  port: number;
  host: string;
  provider?: string;
}): Promise<void> {
  const project = await resolveWorkspaceProject(opts.id);
  const providerId = resolveProviderId(opts.provider);
  const server = await startDevServer({
    cwd: project.path,
    port: opts.port,
    host: opts.host,
    providerId,
    projectName: project.name,
  });
  await updateWorkspaceProject(project.id, {
    lastOpenedAt: new Date().toISOString(),
    archived: false,
  });
  console.log(`\u001b[32m\u2713\u001b[0m ${project.name} serving at ${server.url}`);
  console.log("  Ctrl+C to stop.");

  const shutdown = async () => {
    console.log("\nShutting down...");
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

