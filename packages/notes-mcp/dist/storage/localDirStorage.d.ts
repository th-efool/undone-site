import { type NotesStorageAdapter, type WorkspaceMutationBatch, type WorkspaceSnapshot } from './types.js';
export declare class LocalDirStorage implements NotesStorageAdapter {
    private readonly rootDir;
    private readonly defaultWorkspaceId;
    constructor(rootDir: string, defaultWorkspaceId?: string);
    private rel;
    loadSnapshot(): Promise<WorkspaceSnapshot>;
    commitBatch(batch: WorkspaceMutationBatch): Promise<{
        commitSha: string;
        snapshot: WorkspaceSnapshot;
    }>;
}
