import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { TIER_LIMITS } from '@/src/shared/entitlements';

const mockAuthBearer = vi.fn();
vi.mock('@/src/server/infrastructure/mcp/mcpAuth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/server/infrastructure/mcp/mcpAuth')>();
  return {
    ...actual,
    authenticateMcpBearer: (...args: unknown[]) => mockAuthBearer(...args),
    hasMcpScope: () => true,
  };
});

vi.mock('@/src/server/infrastructure/rateLimit', () => ({
  countTry: vi.fn().mockResolvedValue(true),
}));

import { POST } from '../route';

describe('POST /api/notes/mcp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects PRO users from Hosted Remote HTTP MCP with UPGRADE_REQUIRED (403)', async () => {
    mockAuthBearer.mockResolvedValueOnce({
      keyId: 'k_1',
      userId: 'u_pro',
      scopes: ['notes:read', 'notes:write', 'cohorts:read', 'cohorts:write'],
      entitlements: { effectiveTier: 'PRO', limits: TIER_LIMITS.PRO },
    });

    const req = new Request('https://undone.one/api/notes/mcp', {
      method: 'POST',
      headers: { Authorization: 'Bearer undone_mcp_test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('UPGRADE_REQUIRED');
  });

  it('serves JSON-RPC tools/list for ELITE users', async () => {
    mockAuthBearer.mockResolvedValueOnce({
      keyId: 'k_2',
      userId: 'u_elite',
      scopes: ['notes:read', 'notes:write', 'cohorts:read', 'cohorts:write'],
      entitlements: { effectiveTier: 'ELITE', limits: TIER_LIMITS.ELITE },
    });

    const req = new Request('https://undone.one/api/notes/mcp', {
      method: 'POST',
      headers: { Authorization: 'Bearer undone_mcp_test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result?: { tools?: Array<{ name: string }> } };
    expect(body.result?.tools?.some((t) => t.name === 'compose_canvas_layout')).toBe(true);
  });
});
