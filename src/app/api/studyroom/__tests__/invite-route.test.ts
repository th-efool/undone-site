/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: vi.fn() }));
vi.mock('@/src/modules/studyroom/server/studyroom/room-invite.service', () => ({
  roomInviteService: { getInvite: vi.fn(), rotateInvite: vi.fn() },
}));
vi.mock('@/src/modules/studyroom/server/studyroom/sprint.service', () => ({
  sprintService: { resolveRoom: vi.fn() },
}));

import { GET, POST } from '../[roomSlug]/invite/route';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { roomInviteService } from '@/src/modules/studyroom/server/studyroom/room-invite.service';
import { sprintService } from '@/src/modules/studyroom/server/studyroom/sprint.service';
import { RoomForbiddenError } from '@/src/modules/studyroom/shared/studyroom/contracts';

const ctx = { params: Promise.resolve({ roomSlug: 'secret-den' }) };
const req = (method: string) => new NextRequest('http://x/api/studyroom/secret-den/invite', { method });
const invite = { inviteCode: 'C', path: '/studyroom/secret-den?invite=C' };

describe('/api/studyroom/[roomSlug]/invite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUser).mockResolvedValue({ id: 'mod' } as any);
    vi.mocked(sprintService.resolveRoom).mockResolvedValue({ id: 'room-p' } as any);
  });

  it('GET returns the invite for managers', async () => {
    vi.mocked(roomInviteService.getInvite).mockResolvedValue(invite);
    const res = await GET(req('GET'), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ invite });
    expect(roomInviteService.getInvite).toHaveBeenCalledWith('room-p', 'mod');
  });

  it('POST rotates', async () => {
    vi.mocked(roomInviteService.rotateInvite).mockResolvedValue(invite);
    expect((await POST(req('POST'), ctx)).status).toBe(200);
    expect(roomInviteService.rotateInvite).toHaveBeenCalledWith('room-p', 'mod');
  });

  it('403 for non-managers, 401 signed out, 404 unknown room', async () => {
    vi.mocked(roomInviteService.getInvite).mockRejectedValueOnce(new RoomForbiddenError('no'));
    expect((await GET(req('GET'), ctx)).status).toBe(403);
    vi.mocked(getUser).mockResolvedValueOnce(null as any);
    expect((await GET(req('GET'), ctx)).status).toBe(401);
    vi.mocked(sprintService.resolveRoom).mockResolvedValueOnce(null as any);
    expect((await POST(req('POST'), ctx)).status).toBe(404);
  });
});
