import type { NotesStorageAdapter } from '../storage/types.js';
export interface McpToolDefinition {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
}
export declare const MCP_TOOLS: McpToolDefinition[];
export declare function executeMcpTool(storage: NotesStorageAdapter, name: string, rawArgs: unknown): Promise<unknown>;
