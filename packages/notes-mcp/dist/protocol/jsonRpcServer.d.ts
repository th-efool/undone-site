import type { NotesStorageAdapter } from '../storage/types.js';
import type { CohortMcpAdapter } from '../cohort/types.js';
export interface JsonRpcRequest {
    jsonrpc?: string;
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
}
export interface JsonRpcResponse {
    jsonrpc: '2.0';
    id: string | number | null;
    result?: unknown;
    error?: {
        code: number;
        message: string;
    };
}
export interface JsonRpcServerOptions {
    cohortAdapter?: CohortMcpAdapter;
}
export declare function handleJsonRpcMessage(storage: NotesStorageAdapter, msg: JsonRpcRequest, options?: JsonRpcServerOptions): Promise<JsonRpcResponse | null>;
