import type { CohortMcpAdapter } from '../cohort/types.js';
import { COHORT_MCP_CONSTRAINTS_SUMMARY, COHORT_MCP_PROMPTS, COHORT_MCP_TOOLS, COHORT_TOOL_NAMES } from '../cohort/tools.js';
import { LIVE_COHORT_INSTRUCTIONS, LIVE_COHORT_NEEDS, LIVE_COHORT_PROMPTS, LIVE_COHORT_TOOLS } from '../cohort/live.js';
import { NotesError } from '../storage/types';
import type { Workspace } from '../storage/workspace';
import { isNotesTool, notesToolsFor, runNotesTool } from '../tools/index';
import { NOTES_INSTRUCTIONS, NOTES_PROMPTS } from './guide';

export const SERVER_VERSION = '0.3.0';
/** Newest first. Tools, resources and prompts look the same in all of them. */
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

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
  error?: { code: number; message: string };
}

export interface JsonRpcServerOptions {
  /** What the key may do with notes. Everything, for a folder on one's own computer. */
  notes?: { read: boolean; write: boolean };
  cohortAdapter?: CohortMcpAdapter;
}

const listed = ({ name, description }: { name: string; description: string }) => ({ name, description });
const json = (uri: string, data: unknown) => ({ contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data) }] });
class Wrong extends Error {
  constructor(message: string, readonly code = -32602) {
    super(message);
  }
}

/** Answers one message. Null for those that get no answer. */
export async function handleJsonRpcMessage(workspace: Workspace, msg: JsonRpcRequest, options: JsonRpcServerOptions = {}): Promise<JsonRpcResponse | null> {
  const isRequest = typeof msg === 'object' && msg !== null && !Array.isArray(msg) && typeof msg.method === 'string';
  const id = isRequest && (typeof msg.id === 'string' || typeof msg.id === 'number') ? msg.id : null;
  if (!isRequest) return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Send one JSON-RPC request at a time.' } };
  if (id === null) return null;
  try {
    return { jsonrpc: '2.0', id, result: await answer(workspace, msg, options) };
  } catch (error) {
    if (error instanceof Wrong) return { jsonrpc: '2.0', id, error: { code: error.code, message: error.message } };
    if (error instanceof NotesError) return { jsonrpc: '2.0', id, error: { code: -32000, message: error.message } };
    console.error('[undone-mcp]', error);
    return { jsonrpc: '2.0', id, error: { code: -32603, message: 'Something went wrong in the Undone server.' } };
  }
}

async function answer(workspace: Workspace, { method, params = {} }: JsonRpcRequest, { notes = { read: true, write: true }, cohortAdapter }: JsonRpcServerOptions): Promise<unknown> {
  const notesTools = notes.read ? notesToolsFor(notes.write) : [];
  const cohortTools = [...(cohortAdapter ? COHORT_MCP_TOOLS : []), ...(cohortAdapter?.live ? LIVE_COHORT_TOOLS : [])];
  const prompts = [...(notes.read ? NOTES_PROMPTS.filter(({ writes }) => notes.write || !writes) : []), ...(cohortAdapter?.live ? LIVE_COHORT_PROMPTS : [])];
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: VERSIONS.includes(String(params.protocolVersion)) ? params.protocolVersion : VERSIONS[0],
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: { name: 'undone', title: 'Undone', version: SERVER_VERSION },
        instructions: [...(notes.read ? [NOTES_INSTRUCTIONS] : []), ...(cohortAdapter?.live ? [LIVE_COHORT_INSTRUCTIONS] : [])].join('\n\n'),
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: [...notesTools, ...cohortTools] };
    case 'tools/call': {
      const name = String(params.name ?? '');
      const cohort = COHORT_TOOL_NAMES.has(name) || Object.hasOwn(LIVE_COHORT_NEEDS, name);
      if (!cohort && !isNotesTool(name)) throw new Wrong(`Unknown tool: ${name}`);
      try {
        if (cohort && !cohortAdapter) throw new NotesError('Cohorts need a key from Undone (--key). A folder only has notes.');
        if (!cohort && !notes.read) throw new NotesError('This key doesn\'t open notes. Make another one in Undone.');
        const data = cohort ? await cohortAdapter!.callTool(name, params.arguments ?? {}) : await runNotesTool(workspace, name, params.arguments ?? {}, notes.write);
        return { content: [{ type: 'text', text: JSON.stringify(data) }] };
      } catch (error) {
        // Told as a result, so that Claude reads it and can do better. Faults in here are logged and not repeated outside.
        if (!cohort && !(error instanceof NotesError)) console.error(`[undone-mcp] ${name}`, error);
        const message = cohort || error instanceof NotesError ? (error as Error).message : 'Something went wrong in the Undone server. Nothing was changed.';
        return { content: [{ type: 'text', text: message }], isError: true };
      }
    }
    case 'resources/list':
      return {
        resources: [
          ...(notes.read ? [{ uri: 'undone://notes', name: 'Notebooks and notes', mimeType: 'application/json' }] : []),
          ...(cohortAdapter ? [{ uri: 'undone://cohorts/workspaces', name: 'Cohort workspaces', mimeType: 'application/json' }, { uri: 'undone://cohorts/constraints', name: 'Limits for cohorts', mimeType: 'application/json' }] : []),
        ],
      };
    case 'resources/templates/list':
      return { resourceTemplates: notes.read ? [{ uriTemplate: 'undone://note/{noteId}', name: 'A note', mimeType: 'application/json' }] : [] };
    case 'resources/read': {
      const uri = String(params.uri ?? '');
      if (notes.read && uri === 'undone://notes') return json(uri, await runNotesTool(workspace, 'list_notes', {}));
      if (notes.read && uri.startsWith('undone://note/')) return json(uri, await runNotesTool(workspace, 'read_note', { noteId: decodeURIComponent(uri.slice('undone://note/'.length)) }));
      if (cohortAdapter && uri === 'undone://cohorts/constraints') return json(uri, cohortAdapter.getConstraints?.() ?? COHORT_MCP_CONSTRAINTS_SUMMARY);
      if (cohortAdapter && uri === 'undone://cohorts/workspaces') return json(uri, await cohortAdapter.callTool('list_cohort_workspaces', {}));
      throw new Wrong(`Unknown resource: ${uri}`, -32002);
    }
    case 'prompts/list':
      return { prompts: [...prompts, ...(cohortAdapter ? COHORT_MCP_PROMPTS : [])].map(listed) };
    case 'prompts/get': {
      const name = String(params.name ?? '');
      const own = prompts.find((one) => one.name === name);
      const studio = cohortAdapter ? COHORT_MCP_PROMPTS.find((one) => one.name === name) : undefined;
      if (!own && !studio) throw new Wrong(`Unknown prompt: ${name}`);
      return { description: (own ?? studio)!.description, messages: [{ role: 'user', content: { type: 'text', text: own?.text ?? `${studio!.description} Start by calling list_cohort_workspaces.` } }] };
    }
    default:
      throw new Wrong(`Method not found: ${method}`, -32601);
  }
}
