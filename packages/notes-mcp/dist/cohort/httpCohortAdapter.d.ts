import type { CohortMcpAdapter } from './types.js';
export declare class HttpCohortMcpAdapter implements CohortMcpAdapter {
    /** The server answers for keys that don’t open them. */
    readonly live = true;
    private readonly baseUrl;
    private readonly mcpKey;
    constructor(baseUrl: string, mcpKey: string);
    callTool(name: string, args: unknown): Promise<unknown>;
}
