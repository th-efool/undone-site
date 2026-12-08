/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: vi.fn() }));
vi.mock('@/src/modules/studyroom/server/studyroom/room-governance.service', () => ({
  roomGovernanceService: { stepDownAsOwner: vi.fn() },
}));
vi.mock('@/src/modules/studyroom/server/studyroom/sprint.service', () => ({
  sprintService: { resolveRoom: vi.fn() },
}));

import { POST } from '../[roomSlug]/ownership/step-down/route';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { roomGovernanceService } from '@/src/modules/studyroom/server/studyroom/room-governance.service';
import { sprintService } from '@/src/modules/studyroom/server/studyroom/sprint.service';
import { RoomForbiddenError, RoomConflictError } from '@/src/modules/studyroom/shared/studyroom/contracts';

const call = (body: unknown) =>
  POST(new NextRequest('http://x/api/studyroom/r/ownership/step-down', { method: 'POST', body: JSON.stringify(body) }),
    { params: Promise.resolve({ roomSlug: 'r' }) });

describe('POST /api/studyroom/[roomSlug]/ownership/step-down', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getUser).mockResolvedValue({ id: 'owner' } as any);
    vi.mocked(sprintService.resolveRoom).mockResolvedValue({ id: 'room-1' } as any);
  });

  it('401 when signed out', async () => {
    vi.mocked(getUser).mockResolvedValue(null as any);
    expect((await call({})).status).toBe(401);
  });

  it('passes successor and leaving flag through', async () => {
    vi.mocked(roomGovernanceService.stepDownAsOwner).mockResolvedValue({ newOwnerId: 'mod1' });
    const res = await call({ successorUserId: 'mod1', leaving: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ newOwnerId: 'mod1' });
    expect(roomGovernanceService.stepDownAsOwner).toHaveBeenCalledWith('room-1', 'owner', { successorUserId: 'mod1', leaving: true });
  });

  it('maps forbidden and conflict errors', async () => {
    vi.mocked(roomGovernanceService.stepDownAsOwner).mockRejectedValueOnce(new RoomForbiddenError('no'));
    expect((await call({})).status).toBe(403);
    vi.mocked(roomGovernanceService.stepDownAsOwner).mockRejectedValueOnce(new RoomConflictError('none'));
    expect((await call({})).status).toBe(409);
  });

  it('400 on a non-string successor', async () => {
    expect((await call({ successorUserId: 5 })).status).toBe(400);
  });
});
