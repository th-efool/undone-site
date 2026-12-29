import type { CohortMcpAdapter } from './types.js';

export class HttpCohortMcpAdapter implements CohortMcpAdapter {
  /** The server answers for keys that don’t open them. */
  readonly live = true;
  private readonly baseUrl: string;
  private readonly mcpKey: string;

  constructor(baseUrl: string, mcpKey: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.mcpKey = mcpKey;
  }

  async callTool(name: string, args: unknown): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}/api/cohort-builder/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.mcpKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ tool: name, arguments: args ?? {} }),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: unknown;
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      throw new Error(payload.error || `Cohort MCP request failed (${res.status})`);
    }
    return payload.result;
  }
}
