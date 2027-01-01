import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getUserMock, isGuestMock, findUniqueMock, upsertMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  isGuestMock: vi.fn(),
  findUniqueMock: vi.fn(),
  upsertMock: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: getUserMock }));
vi.mock('@/src/server/infrastructure/auth/guestAccount', () => ({ isSharedGuestAccount: isGuestMock }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    userPreference: {
      findUnique: findUniqueMock,
      upsert: upsertMock,
    },
  },
}));

import { GET, PATCH } from '../route';

describe('/api/preferences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isGuestMock.mockReturnValue(false);
  });

  it('returns 401 when unauthenticated', async () => {
    getUserMock.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it('returns merged defaults on GET for authenticated user', async () => {
    getUserMock.mockResolvedValue({ id: 'u1' });
    findUniqueMock.mockResolvedValue({ feed: { preset: 'quick' } });
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.feed.preset).toBe('quick');
    expect(body.home.sceneStyle).toBe('seasonal');
  });

  it('rejects guest writes with 403', async () => {
    getUserMock.mockResolvedValue({ id: 'guest' });
    isGuestMock.mockReturnValue(true);
    const req = new NextRequest('http://localhost/api/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ home: { showStudyRooms: false } }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(403);
  });

  it('persists valid PATCH updates', async () => {
    getUserMock.mockResolvedValue({ id: 'u1' });
    findUniqueMock.mockResolvedValue(null);
    upsertMock.mockImplementation(async ({ create }) => create);
    const req = new NextRequest('http://localhost/api/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ home: { sceneStyle: 'rocket' } }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.home.sceneStyle).toBe('rocket');
  });
});
