import { type NotesStorageAdapter, type WorkspaceMutationBatch, type WorkspaceSnapshot } from './types.js';
export declare class GitHubLeaseStorage implements NotesStorageAdapter {
    private readonly baseUrl;
    private readonly mcpKey;
    private lease;
    private blobCache;
    constructor(baseUrl: string, mcpKey: string);
    private getLease;
    private gh;
    private readBlobText;
    loadSnapshot(): Promise<WorkspaceSnapshot>;
    commitBatch(batch: WorkspaceMutationBatch): Promise<{
        commitSha: string;
        snapshot: WorkspaceSnapshot;
    }>;
}
