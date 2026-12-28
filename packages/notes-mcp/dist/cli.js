#!/usr/bin/env node
import { createInterface } from 'node:readline';
import { LocalDirStorage } from './storage/localDirStorage.js';
import { GitHubLeaseStorage } from './storage/githubLeaseStorage.js';
import { HttpCohortMcpAdapter } from './cohort/httpCohortAdapter.js';
import { handleJsonRpcMessage } from './protocol/jsonRpcServer.js';
function argValue(flag) {
    const idx = process.argv.indexOf(flag);
    return idx >= 0 ? process.argv[idx + 1] : undefined;
}
const dir = argValue('--dir') ?? process.env.UNDONE_NOTES_DIR;
const mcpKey = argValue('--key') ?? process.env.UNDONE_MCP_KEY;
const baseUrl = argValue('--url') ?? process.env.UNDONE_URL ?? 'https://www.undone.one';
if (!dir && !mcpKey) {
    console.error('Usage: undone-notes-mcp --dir <path> | --key <undone_mcp_...> [--url https://www.undone.one]');
    process.exit(1);
}
const storage = dir ? new LocalDirStorage(dir) : new GitHubLeaseStorage(baseUrl, mcpKey);
const cohortAdapter = mcpKey ? new HttpCohortMcpAdapter(baseUrl, mcpKey) : undefined;
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed)
        return;
    void (async () => {
        try {
            const req = JSON.parse(trimmed);
            const res = await handleJsonRpcMessage(storage, req, { cohortAdapter });
            if (res)
                process.stdout.write(`${JSON.stringify(res)}\n`);
        }
        catch (err) {
            process.stdout.write(`${JSON.stringify({
                jsonrpc: '2.0',
                id: null,
                error: { code: -32700, message: err instanceof Error ? err.message : 'Parse error' },
            })}\n`);
        }
    })();
});
