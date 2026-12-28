import type { CohortMcpAdapter } from './types.js';
export declare class HttpCohortMcpAdapter implements CohortMcpAdapter {
    private readonly baseUrl;
    private readonly mcpKey;
    constructor(baseUrl: string, mcpKey: string);
    callTool(name: string, args: unknown): Promise<unknown>;
}
