import { executeMcpTool, MCP_TOOLS } from '../tools/index.js';
import { COHORT_MCP_CONSTRAINTS_SUMMARY, COHORT_MCP_PROMPTS, COHORT_MCP_TOOLS, COHORT_TOOL_NAMES, } from '../cohort/tools.js';
import { protocolVersionFor } from './version.js';
import { LIVE_COHORT_NEEDS, LIVE_COHORT_PROMPTS, LIVE_COHORT_TOOLS } from '../cohort/live.js';
const PROMPTS = [
    {
        name: 'organize-messy-notes',
        description: 'Audit notebooks and notes, suggest clean folder structure, tags, and deduplication.',
    },
    {
        name: 'turn-note-into-flashcards',
        description: 'Read a note and compile active-recall flashcards onto the canvas via compose_canvas_layout.',
    },
    {
        name: 'build-concept-map',
        description: 'Synthesize a note into a spatial mindmap or flowchart on the canvas.',
    },
    {
        name: 'weekly-study-plan',
        description: 'Turn pending Kanban cards and notes into prioritized schedule tasks.',
    },
    ...COHORT_MCP_PROMPTS,
];
/** What a client shows of a prompt. */
const listed = ({ name, description }) => ({ name, description });
export async function handleJsonRpcMessage(storage, msg, options) {
    const id = msg.id ?? null;
    if (msg.method === 'notifications/initialized' || msg.id === undefined) {
        return null;
    }
    try {
        switch (msg.method) {
            case 'initialize':
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        protocolVersion: protocolVersionFor(msg.params?.protocolVersion),
                        capabilities: { tools: {}, resources: {}, prompts: {} },
                        serverInfo: { name: '@undone/notes-mcp', version: '0.2.0' },
                    },
                };
            case 'ping':
                return { jsonrpc: '2.0', id, result: {} };
            case 'tools/list':
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        tools: options?.cohortAdapter?.live ? [...MCP_TOOLS, ...COHORT_MCP_TOOLS, ...LIVE_COHORT_TOOLS] : [...MCP_TOOLS, ...COHORT_MCP_TOOLS],
                    },
                };
            case 'tools/call': {
                const name = String(msg.params?.name ?? '');
                let data;
                if (COHORT_TOOL_NAMES.has(name) || Object.hasOwn(LIVE_COHORT_NEEDS, name)) {
                    if (!options?.cohortAdapter) {
                        throw new Error(`Cohort tool "${name}" requires a cloud MCP key (--key undone_mcp_...). Local --dir mode only manages local notes.`);
                    }
                    data = await options.cohortAdapter.callTool(name, msg.params?.arguments ?? {});
                }
                else {
                    data = await executeMcpTool(storage, name, msg.params?.arguments ?? {});
                }
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
                    },
                };
            }
            case 'resources/list':
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        resources: [
                            { uri: 'undone://workspace/overview', name: 'Workspace Overview', mimeType: 'application/json' },
                            { uri: 'undone://cohorts/workspaces', name: 'Cohort Workspaces', mimeType: 'application/json' },
                            { uri: 'undone://cohorts/constraints', name: 'Cohort MCP Constraints', mimeType: 'application/json' },
                        ],
                    },
                };
            case 'resources/read': {
                const uri = String(msg.params?.uri ?? '');
                if (uri === 'undone://workspace/overview') {
                    const data = await executeMcpTool(storage, 'list_workspace_overview', {});
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] },
                    };
                }
                if (uri === 'undone://cohorts/constraints') {
                    const data = options?.cohortAdapter?.getConstraints?.() ?? COHORT_MCP_CONSTRAINTS_SUMMARY;
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] },
                    };
                }
                if (uri === 'undone://cohorts/workspaces') {
                    if (!options?.cohortAdapter) {
                        throw new Error('Cohort workspaces resource requires --key <undone_mcp_...>.');
                    }
                    const data = await options.cohortAdapter.callTool('list_cohort_workspaces', {});
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] },
                    };
                }
                if (uri.startsWith('undone://note/')) {
                    const noteId = uri.slice('undone://note/'.length);
                    const data = await executeMcpTool(storage, 'read_note', { noteId });
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }] },
                    };
                }
                return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown resource URI: ${uri}` } };
            }
            case 'prompts/list':
                return { jsonrpc: '2.0', id, result: { prompts: (options?.cohortAdapter?.live ? [...PROMPTS, ...LIVE_COHORT_PROMPTS] : PROMPTS).map(listed) } };
            case 'prompts/get': {
                const name = String(msg.params?.name ?? '');
                const live = LIVE_COHORT_PROMPTS.find((p) => p.name === name);
                if (live)
                    return { jsonrpc: '2.0', id, result: { description: live.description, messages: [{ role: 'user', content: { type: 'text', text: live.text } }] } };
                const prompt = PROMPTS.find((p) => p.name === name);
                if (!prompt)
                    return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${name}` } };
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        description: prompt.description,
                        messages: [
                            {
                                role: 'user',
                                content: { type: 'text', text: `${prompt.description} Start by calling list_workspace_overview.` },
                            },
                        ],
                    },
                };
            }
            default:
                return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
        }
    }
    catch (err) {
        return {
            jsonrpc: '2.0',
            id,
            error: { code: -32000, message: err instanceof Error ? err.message : 'MCP execution error' },
        };
    }
}
