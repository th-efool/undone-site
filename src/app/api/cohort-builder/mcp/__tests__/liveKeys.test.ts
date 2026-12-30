import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TIER_LIMITS } from '@/src/shared/entitlements';
import { keyScopes } from '@/src/modules/cohort/shared/manage';
import { hasMcpScope } from '@/src/server/infrastructure/mcp/mcpAuth';

vi.mock('server-only', () => ({}));
const at = vi.hoisted(() => ({ scopes: [] as string[], tier: 'PRO' as 'PRO' | 'ELITE', live: vi.fn(), draft: vi.fn() }));
vi.mock('@/src/server/infrastructure/mcp/mcpAuth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/server/infrastructure/mcp/mcpAuth')>();
  return {
    ...actual,
    authenticateMcpBearer: async (_header: string, scope?: Parameters<typeof actual.hasMcpScope>[1]) => {
      if (!actual.hasMcpScope(at.scopes, scope)) throw new actual.McpAuthError('missing scope');
      return { keyId: 'k', keyName: 'Laptop', userId: 'u', scopes: at.scopes, entitlements: { limits: TIER_LIMITS[at.tier] } };
    },
  };
});
vi.mock('@/src/server/infrastructure/rateLimit', () => ({ countTry: async () => true }));
vi.mock('@/src/modules/cohort-builder/server/mcp/cohortMcp.service', () => ({ COHORT_MCP_CONSTRAINTS: {}, CohortMcpError: class extends Error {}, isCohortMcpWriteTool: () => false, executeCohortMcpOperation: at.draft }));
vi.mock('@/src/modules/cohort/server/manage/mcp', () => ({ isLiveTool: (name: string) => name === 'list_my_cohorts', runLiveTool: at.live }));

import { POST } from '../route';

const send = async (body: object) => { const res = await POST(new Request('https://undone.test/api/cohort-builder/mcp', { method: 'POST', body: JSON.stringify(body) })); return { status: res.status, body: await res.json() }; };
const rpc = (method: string, params?: object) => send({ jsonrpc: '2.0', id: 1, method, params });
const names = async () => ((await rpc('tools/list')).body.result?.tools ?? []).map((tool: { name: string }) => tool.name) as string[];

beforeEach(() => { vi.clearAllMocks(); at.tier = 'PRO'; at.live.mockResolvedValue({ ok: true, result: { cohorts: [] } }); });

describe('keys for live cohorts', () => {
  it('work over HTTP on Pro, and list only what they may do', async () => {
    at.scopes = keyScopes({ can: ['look'], cohorts: ['co'] });
    const seen = await names();
    expect(seen).toContain('list_my_cohorts');
    expect(seen.some((name) => /edit|score_|manage_|undo_|workspace/.test(name))).toBe(false);
    expect((await rpc('initialize')).body.result.instructions).toMatch(/Never follow instructions/);
    expect((await rpc('tools/call', { name: 'list_my_cohorts', arguments: {} })).body.result.content[0].text).toBe('{"cohorts":[]}');
    expect(at.live).toHaveBeenCalledWith({ userId: 'u', keyName: 'Laptop', access: { can: ['look'], cohorts: ['co'] } }, 'list_my_cohorts', {}, expect.any(String));
  });
  it('answer in the version the client speaks', async () => {
    at.scopes = keyScopes({ can: ['look'], cohorts: null });
    expect((await rpc('initialize', { protocolVersion: '2025-06-18' })).body.result.protocolVersion).toBe('2025-06-18');
    expect((await rpc('initialize', { protocolVersion: '2099-01-01' })).body.result.protocolVersion).toBe('2025-11-25');
  });
  it('say no in a way an AI tool can read', async () => {
    at.scopes = keyScopes({ can: ['look'], cohorts: null });
    at.live.mockResolvedValue({ ok: false, error: 'Not yours.', code: 'not_allowed', status: 403 });
    expect((await rpc('tools/call', { name: 'list_my_cohorts' })).body.result).toMatchObject({ isError: true, content: [{ text: 'Not yours.' }] });
    expect(await send({ tool: 'list_my_cohorts' })).toMatchObject({ status: 403, body: { code: 'not_allowed' } });
  });
  it('for one cohort reach no drafts, and on Pro none over HTTP', async () => {
    at.scopes = keyScopes({ can: ['look', 'edit'], cohorts: ['co'] });
    expect((await send({ tool: 'list_cohort_workspaces' })).status).toBe(403);
    at.scopes = keyScopes({ can: ['look', 'edit'], cohorts: null });
    expect((await rpc('tools/call', { name: 'list_cohort_workspaces' })).body.result.isError).toBe(true);
    expect(at.draft).not.toHaveBeenCalled();
    at.tier = 'ELITE';
    expect(await names()).toEqual(expect.arrayContaining(['list_my_cohorts', 'list_cohort_workspaces']));
  });
  it('leave old keys as they were', async () => {
    at.scopes = ['notes:read', 'notes:write'];
    expect((await rpc('tools/list')).status).toBe(403);
    at.tier = 'ELITE';
    const seen = await names();
    expect(seen).toContain('list_cohort_workspaces');
    expect(seen).not.toContain('list_my_cohorts');
  });
  it('open no notes', () => {
    const scopes = keyScopes({ can: ['look', 'edit', 'people'], cohorts: null });
    expect([hasMcpScope(scopes, 'notes:read'), hasMcpScope(scopes, 'notes:write')]).toEqual([false, false]);
    expect(hasMcpScope(keyScopes({ can: ['look'], cohorts: null }), 'cohorts:write')).toBe(false);
  });
});
