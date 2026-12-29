export class HttpCohortMcpAdapter {
    /** The server answers for keys that don’t open them. */
    live = true;
    baseUrl;
    mcpKey;
    constructor(baseUrl, mcpKey) {
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.mcpKey = mcpKey;
    }
    async callTool(name, args) {
        const res = await fetch(`${this.baseUrl}/api/cohort-builder/mcp`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${this.mcpKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ tool: name, arguments: args ?? {} }),
        });
        const payload = (await res.json().catch(() => ({})));
        if (!res.ok) {
            throw new Error(payload.error || `Cohort MCP request failed (${res.status})`);
        }
        return payload.result;
    }
}
