export interface CohortMcpAdapter {
    callTool(name: string, args: unknown): Promise<unknown>;
    getConstraints?(): unknown;
}
