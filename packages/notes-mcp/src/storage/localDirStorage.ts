import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  canonicalStringify,
  sha256Hex,
  type McpManifest,
  type McpNotebookRecord,
  type McpNoteRecord,
  type McpScheduleTask,
  type NotesStorageAdapter,
  type WorkspaceMutationBatch,
  type WorkspaceSnapshot,
} from './types.js';

async function readJsonOrNull<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(tmpPath, filePath);
}

export class LocalDirStorage implements NotesStorageAdapter {
  constructor(private readonly rootDir: string, private readonly defaultWorkspaceId = 'local-user') {}

  private rel(p: string): string {
    return path.join(this.rootDir, p);
  }

  async loadSnapshot(): Promise<WorkspaceSnapshot> {
    const manifestPath = this.rel('undone/manifest.json');
    const manifest = (await readJsonOrNull<McpManifest>(manifestPath)) ?? {
      manifestVersion: 1 as const,
      workspaceId: this.defaultWorkspaceId,
      notebooks: [],
      notes: [],
      assets: [],
      schedules: [],
    };

    const notebooks = (
      await Promise.all(manifest.notebooks.map((e) => readJsonOrNull<McpNotebookRecord>(this.rel(e.path))))
    ).filter((x): x is McpNotebookRecord => Boolean(x));

    const notes = (
      await Promise.all(manifest.notes.map((e) => readJsonOrNull<McpNoteRecord>(this.rel(e.path))))
    ).filter((x): x is McpNoteRecord => Boolean(x));

    const schedules = (
      await Promise.all((manifest.schedules ?? []).map((e) => readJsonOrNull<McpScheduleTask>(this.rel(e.path))))
    ).filter((x): x is McpScheduleTask => Boolean(x));

    return {
      workspaceId: manifest.workspaceId,
      commitSha: null,
      manifest,
      notebooks,
      notes,
      schedules,
    };
  }

  async commitBatch(batch: WorkspaceMutationBatch): Promise<{ commitSha: string; snapshot: WorkspaceSnapshot }> {
    const current = await this.loadSnapshot();
    const nbMap = new Map(current.notebooks.map((n) => [n.id, n]));
    const noteMap = new Map(current.notes.map((n) => [n.id, n]));
    const schedMap = new Map(current.schedules.map((s) => [s.id, s]));

    for (const id of batch.deleteNotebookIds ?? []) {
      nbMap.delete(id);
      await rm(this.rel(`undone/notebooks/${id}.json`), { force: true });
    }
    for (const id of batch.deleteNoteIds ?? []) {
      noteMap.delete(id);
      await rm(this.rel(`undone/notes/${id}.json`), { force: true });
    }
    for (const id of batch.deleteScheduleIds ?? []) {
      schedMap.delete(id);
      await rm(this.rel(`undone/schedules/${id}.json`), { force: true });
    }

    for (const nb of batch.upsertNotebooks ?? []) {
      nbMap.set(nb.id, nb);
      await atomicWriteJson(this.rel(`undone/notebooks/${nb.id}.json`), nb);
    }
    for (const note of batch.upsertNotes ?? []) {
      noteMap.set(note.id, note);
      await atomicWriteJson(this.rel(`undone/notes/${note.id}.json`), note);
    }
    for (const sched of batch.upsertSchedules ?? []) {
      schedMap.set(sched.id, sched);
      await atomicWriteJson(this.rel(`undone/schedules/${sched.id}.json`), sched);
    }

    const nextManifest: McpManifest = {
      manifestVersion: 1,
      workspaceId: current.workspaceId,
      notebooks: [...nbMap.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((n) => ({ id: n.id, path: `undone/notebooks/${n.id}.json`, hash: sha256Hex(canonicalStringify(n)) })),
      notes: [...noteMap.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((n) => ({
          id: n.id,
          path: `undone/notes/${n.id}.json`,
          hash: sha256Hex(canonicalStringify(n)),
          contentType: n.contentType,
        })),
      assets: current.manifest.assets,
      schedules: [...schedMap.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((s) => ({ id: s.id, path: `undone/schedules/${s.id}.json`, hash: sha256Hex(canonicalStringify(s)) })),
    };

    await atomicWriteJson(this.rel('undone/manifest.json'), nextManifest);
    return {
      commitSha: sha256Hex(canonicalStringify(nextManifest)),
      snapshot: {
        workspaceId: nextManifest.workspaceId,
        commitSha: null,
        manifest: nextManifest,
        notebooks: [...nbMap.values()],
        notes: [...noteMap.values()],
        schedules: [...schedMap.values()],
      },
    };
  }
}
