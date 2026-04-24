import { mkdir, readFile, readdir, writeFile, rm, rename, appendFile } from "node:fs/promises";
import type { Dirent } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";

export type HistorySource =
  | "drag"
  | "source-op"
  | "agent-write"
  | "agent-edit"
  | "revert";

export interface HistoryEntry {
  ts: number;
  seq: number;
  rel: string;
  source: HistorySource;
  snapshotFile: string | null;
  sizeBefore: number;
  hintText?: string;
}

export interface HistoryStore {
  snapshotBeforeWrite(opts: {
    abs: string;
    source: HistorySource;
    hintText?: string;
  }): Promise<HistoryEntry | null>;
  revert(
    rel: string,
    ts?: number,
    seq?: number,
  ): Promise<
    | { ok: true; file: string; deleted?: boolean; newEntry: HistoryEntry }
    | { ok: false; reason: string }
  >;
  listFile(rel: string): Promise<HistoryEntry[]>;
  listAll(): Promise<Array<{ rel: string; entries: HistoryEntry[] }>>;
  readSnapshot(rel: string, ts: number, seq: number): Promise<string | null>;
  pruneFile(rel: string, keep?: number): Promise<void>;
  pruneAll(keep?: number): Promise<void>;
}

const DEFAULT_KEEP = 50;

function toPosix(p: string): string {
  return sep === "\\" ? p.replace(/\\/g, "/") : p;
}

function safeRelFromAbs(cwd: string, abs: string): string | null {
  const rel = toPosix(relative(cwd, abs));
  if (!rel || rel.startsWith("..") || rel.startsWith("/")) return null;
  if (rel.startsWith(".boardwright/")) return null;
  return rel;
}

function validateRel(rel: string): string | null {
  const norm = toPosix(rel).replace(/^\.\//, "");
  if (!norm || norm.startsWith("..") || norm.startsWith("/")) return null;
  if (norm.includes("..")) return null;
  if (norm.startsWith(".boardwright/")) return null;
  return norm;
}

function dirFor(historyRoot: string, rel: string): string {
  return join(historyRoot, rel);
}

function extFor(rel: string): string {
  const e = extname(rel).replace(/^\./, "");
  return e || "bin";
}

async function readEntries(indexAbs: string): Promise<HistoryEntry[]> {
  let raw: string;
  try {
    raw = await readFile(indexAbs, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const out: HistoryEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as HistoryEntry;
      if (typeof parsed.ts === "number" && typeof parsed.seq === "number" && typeof parsed.rel === "string") {
        out.push(parsed);
      }
    } catch {
      // skip malformed lines
    }
  }
  return out;
}

async function writeEntriesAtomic(indexAbs: string, entries: HistoryEntry[]): Promise<void> {
  const tmp = indexAbs + ".tmp";
  const body = entries.map((e) => JSON.stringify(e)).join("\n") + (entries.length ? "\n" : "");
  await writeFile(tmp, body, "utf-8");
  await rename(tmp, indexAbs);
}

export async function createHistoryStore(cwd: string): Promise<HistoryStore> {
  const historyRoot = resolve(cwd, ".boardwright", "history");
  await mkdir(historyRoot, { recursive: true });

  const locks = new Map<string, Promise<unknown>>();
  const withLock = async <T>(rel: string, fn: () => Promise<T>): Promise<T> => {
    const prev = locks.get(rel) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    locks.set(
      rel,
      next.finally(() => {
        if (locks.get(rel) === next) locks.delete(rel);
      }),
    );
    return next;
  };

  async function appendEntry(rel: string, entry: HistoryEntry): Promise<void> {
    const fileDir = dirFor(historyRoot, rel);
    await mkdir(fileDir, { recursive: true });
    await appendFile(join(fileDir, "index.jsonl"), JSON.stringify(entry) + "\n", "utf-8");
  }

  async function nextSeq(rel: string, ts: number): Promise<number> {
    const entries = await readEntries(join(dirFor(historyRoot, rel), "index.jsonl"));
    if (entries.length === 0) return 1;
    const last = entries[entries.length - 1]!;
    if (last.ts === ts) return last.seq + 1;
    return 1;
  }

  async function pruneFileInternal(rel: string, keep: number): Promise<void> {
    const fileDir = dirFor(historyRoot, rel);
    const indexAbs = join(fileDir, "index.jsonl");
    const entries = await readEntries(indexAbs);
    if (entries.length <= keep) return;
    const drop = entries.slice(0, entries.length - keep);
    const keepers = entries.slice(entries.length - keep);
    for (const e of drop) {
      if (e.snapshotFile) {
        await rm(join(fileDir, e.snapshotFile), { force: true });
      }
    }
    await writeEntriesAtomic(indexAbs, keepers);
  }

  const store: HistoryStore = {
    async snapshotBeforeWrite({ abs, source, hintText }) {
      const rel = safeRelFromAbs(cwd, abs);
      if (!rel) return null;
      return withLock(rel, async () => {
        const ts = Date.now();
        const seq = await nextSeq(rel, ts);
        const fileDir = dirFor(historyRoot, rel);
        await mkdir(fileDir, { recursive: true });

        let snapshotFile: string | null = null;
        let sizeBefore = 0;
        try {
          const buf = await readFile(abs);
          sizeBefore = buf.length;
          const ext = extFor(rel);
          snapshotFile = `${ts}-${String(seq).padStart(4, "0")}.${ext}`;
          await writeFile(join(fileDir, snapshotFile), buf);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
          snapshotFile = null;
          sizeBefore = 0;
        }

        const entry: HistoryEntry = {
          ts,
          seq,
          rel,
          source,
          snapshotFile,
          sizeBefore,
          ...(hintText ? { hintText } : {}),
        };
        await appendEntry(rel, entry);
        return entry;
      });
    },

    async revert(relInput, ts, seq) {
      const rel = validateRel(relInput);
      if (!rel) return { ok: false, reason: "invalid rel" };
      return withLock(rel, async () => {
        const fileDir = dirFor(historyRoot, rel);
        const indexAbs = join(fileDir, "index.jsonl");
        const entries = await readEntries(indexAbs);
        if (entries.length === 0) return { ok: false, reason: "no history for file" };

        let target: HistoryEntry | undefined;
        if (typeof ts === "number" && typeof seq === "number") {
          target = entries.find((e) => e.ts === ts && e.seq === seq);
        } else {
          for (let i = entries.length - 1; i >= 0; i--) {
            const e = entries[i]!;
            if (e.source !== "revert") {
              target = e;
              break;
            }
          }
          if (!target) target = entries[entries.length - 1];
        }
        if (!target) return { ok: false, reason: "history entry not found" };

        const abs = resolve(cwd, rel);
        const ts2 = Date.now();
        const seq2 = await nextSeq(rel, ts2);
        const newEntryDir = fileDir;
        await mkdir(newEntryDir, { recursive: true });
        let newSnap: string | null = null;
        let newSize = 0;
        try {
          const buf = await readFile(abs);
          newSize = buf.length;
          const ext = extFor(rel);
          newSnap = `${ts2}-${String(seq2).padStart(4, "0")}.${ext}`;
          await writeFile(join(newEntryDir, newSnap), buf);
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
          newSnap = null;
          newSize = 0;
        }

        let deleted = false;
        if (target.snapshotFile === null) {
          await rm(abs, { force: true });
          deleted = true;
        } else {
          const snapAbs = join(fileDir, target.snapshotFile);
          let buf: Buffer;
          try {
            buf = await readFile(snapAbs);
          } catch {
            if (newSnap) await rm(join(newEntryDir, newSnap), { force: true });
            return { ok: false, reason: "snapshot file missing" };
          }
          await mkdir(dirname(abs), { recursive: true });
          await writeFile(abs, buf);
        }

        const newEntry: HistoryEntry = {
          ts: ts2,
          seq: seq2,
          rel,
          source: "revert",
          snapshotFile: newSnap,
          sizeBefore: newSize,
        };
        await appendEntry(rel, newEntry);

        return { ok: true, file: rel, deleted, newEntry };
      });
    },

    async listFile(relInput) {
      const rel = validateRel(relInput);
      if (!rel) return [];
      const entries = await readEntries(join(dirFor(historyRoot, rel), "index.jsonl"));
      return entries.slice().reverse();
    },

    async listAll() {
      const groups: Array<{ rel: string; entries: HistoryEntry[] }> = [];
      const seen = new Set<string>();

      async function walk(dir: string): Promise<void> {
        let entries: Dirent[];
        try {
          entries = await readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        if (entries.some((e) => e.isFile() && e.name === "index.jsonl")) {
          const historyEntries = await readEntries(join(dir, "index.jsonl"));
          if (historyEntries.length > 0) {
            const rel = historyEntries[0]!.rel;
            if (!seen.has(rel)) {
              seen.add(rel);
              groups.push({ rel, entries: historyEntries.slice().reverse() });
            }
          }
          return;
        }
        await Promise.all(
          entries
            .filter((e) => e.isDirectory())
            .map((e) => walk(join(dir, e.name))),
        );
      }

      await walk(historyRoot);
      groups.sort((a, b) => {
        const at = a.entries[0]?.ts ?? 0;
        const bt = b.entries[0]?.ts ?? 0;
        return bt - at;
      });
      return groups;
    },

    async readSnapshot(relInput, ts, seq) {
      const rel = validateRel(relInput);
      if (!rel) return null;
      const entries = await readEntries(join(dirFor(historyRoot, rel), "index.jsonl"));
      const match = entries.find((e) => e.ts === ts && e.seq === seq);
      if (!match || !match.snapshotFile) return null;
      try {
        return await readFile(join(dirFor(historyRoot, rel), match.snapshotFile), "utf-8");
      } catch {
        return null;
      }
    },

    async pruneFile(relInput, keep = DEFAULT_KEEP) {
      const rel = validateRel(relInput);
      if (!rel) return;
      await withLock(rel, () => pruneFileInternal(rel, keep));
    },

    async pruneAll(keep = DEFAULT_KEEP) {
      const groups = await store.listAll();
      await Promise.all(
        groups.map((g) => withLock(g.rel, () => pruneFileInternal(g.rel, keep))),
      );
    },
  };

  return store;
}
