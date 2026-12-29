export interface CohortMcpAdapter {
    callTool(name: string, args: unknown): Promise<unknown>;
    getConstraints?(): unknown;
    /** Whether the key opens live cohorts, so that their tools are listed. */
    live?: boolean;
}
