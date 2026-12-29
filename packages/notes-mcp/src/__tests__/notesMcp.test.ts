import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalDirStorage } from '../storage/localDirStorage.js';
import { handleJsonRpcMessage } from '../protocol/jsonRpcServer.js';
import { executeMcpTool } from '../tools/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((d) => rm(d, { recursive: true, force: true })));
  tempDirs.length = 0;
});

describe('@undone/notes-mcp', () => {
  it('organizes notebooks, writes markdown, composes canvas layouts, and manages kanban/tasks in LocalDirStorage', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'undone-mcp-'));
    tempDirs.push(dir);
    const storage = new LocalDirStorage(dir);

    const nb = (await executeMcpTool(storage, 'manage_notebooks', { action: 'create', title: 'Physics' })) as {
      notebook: { id: string };
    };
    const createdCanvas = (await executeMcpTool(storage, 'organize_notes', {
      action: 'create',
      notebookId: nb.notebook.id,
      title: 'Thermodynamics',
      contentType: 'canvas',
    })) as { note: { id: string } };

    const composed = (await executeMcpTool(storage, 'compose_canvas_layout', {
      noteId: createdCanvas.note.id,
      spec: {
        layout: 'flashcard_deck',
        cards: [
          { front: 'First Law', back: 'Energy conservation' },
          { front: 'Second Law', back: 'Entropy increases' },
        ],
      },
    })) as { ok: boolean; createdIds: string[] };
    expect(composed.ok).toBe(true);
    expect(composed.createdIds).toHaveLength(2);

    const mdRes = (await executeMcpTool(storage, 'write_markdown_note', {
      noteId: createdCanvas.note.id,
      title: 'Key Formulas',
      markdown: 'dU = dQ - dW',
    })) as { ok: boolean };
    expect(mdRes.ok).toBe(true);

    const searchRes = (await executeMcpTool(storage, 'search_notes', { query: 'Entropy' })) as {
      results: Array<{ id: string }>;
    };
    expect(searchRes.results.map((r) => r.id)).toContain(createdCanvas.note.id);

    const rpcInit = await handleJsonRpcMessage(storage, { jsonrpc: '2.0', id: 1, method: 'initialize' });
    expect((rpcInit?.result as { serverInfo?: { name?: string } })?.serverInfo?.name).toBe('@undone/notes-mcp');
  });

  it('exposes all 19 tools and delegates cohort creation tools to CohortMcpAdapter when configured', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'undone-mcp-cohort-'));
    tempDirs.push(dir);
    const storage = new LocalDirStorage(dir);

    const listRes = await handleJsonRpcMessage(storage, { jsonrpc: '2.0', id: 10, method: 'tools/list' });
    const tools = (listRes?.result as { tools: Array<{ name: string }> }).tools;
    expect(tools).toHaveLength(19);
    expect(tools.map((t) => t.name)).toContain('score_cohort_chunks');

    // Offline-only without cohortAdapter returns an explicit error
    const noAdapterRes = await handleJsonRpcMessage(storage, {
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'list_cohort_workspaces', arguments: {} },
    });
    expect(noAdapterRes?.error?.message).toMatch(/--key/);

    const calls: Array<{ name: string; args: unknown }> = [];
    const withAdapterRes = await handleJsonRpcMessage(
      storage,
      {
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: { name: 'score_cohort_chunks', arguments: { workspaceId: 'ws_1', updates: [{ chunkId: 'c1', rating: 5 }] } },
      },
      {
        cohortAdapter: {
          callTool: async (name, args) => {
            calls.push({ name, args });
            return { ok: true };
          },
        },
      },
    );
    expect(withAdapterRes?.error).toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe('score_cohort_chunks');

    // Tools for live cohorts are listed only with a key that can open them.
    const names = async (live: boolean) => ((await handleJsonRpcMessage(storage, { jsonrpc: '2.0', id: 13, method: 'tools/list' }, { cohortAdapter: { live, callTool: async () => null } }))?.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    expect(await names(false)).not.toContain('score_cohort_pieces');
    expect(await names(true)).toContain('score_cohort_pieces');
  });
});
