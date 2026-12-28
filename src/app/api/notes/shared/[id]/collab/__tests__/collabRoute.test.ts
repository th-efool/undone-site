import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

import { GET, POST } from '../route';

const mockSocialUser = vi.fn();
const mockReadShared = vi.fn();
const mockCheckRateLimit = vi.fn();

vi.mock('@/src/modules/social/server/session', () => ({
  socialUser: () => mockSocialUser(),
}));

vi.mock('@/src/modules/notes/server/sharing/sharing', () => ({
  readShared: (...args: unknown[]) => mockReadShared(...args),
  SharingError: class SharingError extends Error {
    constructor(message: string, readonly status = 400) {
      super(message);
    }
  },
}));

vi.mock('@/src/modules/messaging/server/messaging/rate-limiter.service', () => ({
  rateLimiterService: {
    checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  },
}));

vi.mock('@/src/app/api/studyroom/security', () => ({
  validateMutationOrigin: () => ({ valid: true }),
}));

function makeParams(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe('/api/notes/shared/[id]/collab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReadShared.mockResolvedValue({ id: 'share-1', title: 'Shared Canvas' });
    mockCheckRateLimit.mockResolvedValue({ allowed: true, limit: 1200, remaining: 1199, resetSeconds: 60 });
  });

  it('rejects unauthenticated POST with 401', async () => {
    mockSocialUser.mockResolvedValue(null);
    const req = new Request('http://localhost/api/notes/shared/share-1/collab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'sync-request', peerId: 'peer-a' }),
    });

    const res = await POST(req, makeParams('share-1'));
    expect(res.status).toBe(401);
  });

  it('rejects guest POST with 403', async () => {
    mockSocialUser.mockResolvedValue({ id: 'guest-1', guest: true });
    const req = new Request('http://localhost/api/notes/shared/share-1/collab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'sync-request', peerId: 'guest-1' }),
    });

    const res = await POST(req, makeParams('share-1'));
    expect(res.status).toBe(403);
  });

  it('delivers posted ops and presence via GET ?mode=poll', async () => {
    const shareId = `share-poll-${Date.now()}`;
    mockSocialUser.mockResolvedValue({ id: 'user-1', guest: false });

    const opsReq = new Request(`http://localhost/api/notes/shared/${shareId}/collab`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'ops',
        peerId: 'user-1',
        seq: 1,
        ops: [{ type: 'delete', id: 'obj-1' }],
      }),
    });
    const opsRes = await POST(opsReq, makeParams(shareId));
    expect(opsRes.status).toBe(200);
    const opsJson = await opsRes.json();
    expect(opsJson).toEqual({ ok: true, seq: 1 });

    const presenceReq = new Request(`http://localhost/api/notes/shared/${shareId}/collab`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'presence',
        peerId: 'user-1',
        presence: {
          peerId: 'user-1',
          name: 'Ada',
          color: '#38bdf8',
          cursor: { x: 10, y: 20 },
          selection: [],
          updatedAt: Date.now(),
        },
      }),
    });
    const presenceRes = await POST(presenceReq, makeParams(shareId));
    expect(presenceRes.status).toBe(200);
    const presenceJson = await presenceRes.json();
    expect(presenceJson).toEqual({ ok: true, seq: 2 });

    const pollReq = new Request(`http://localhost/api/notes/shared/${shareId}/collab?mode=poll&since=0`);
    const pollRes = await GET(pollReq, makeParams(shareId));
    expect(pollRes.status).toBe(200);
    const pollJson = await pollRes.json();

    expect(pollJson.latestSeq).toBe(2);
    expect(pollJson.events).toHaveLength(2);
    expect(pollJson.events[0].envelope.kind).toBe('ops');
    expect(pollJson.events[1].envelope.kind).toBe('presence');
  });
});
