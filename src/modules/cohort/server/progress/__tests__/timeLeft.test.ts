import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const used = vi.hoisted(() => ({ rows: [] as object[], aggregate: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({ connectToMongoDB: async () => {} }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: {} }));
vi.mock('@/src/server/database/mongo/models/UserChunkProgress', () => ({ UserChunkProgress: { aggregate: used.aggregate } }));

import { ChunkProgressService } from '../chunkProgress.service';
import { withinTime } from '../watched';

beforeEach(() => {
  process.env.MONGODB_URI = 'mongodb://nowhere';
  used.aggregate.mockReset().mockReturnValue({ exec: async () => used.rows });
});

describe('learning time', () => {
  it('leaves what the last hour has not used, never less than nothing', async () => {
    used.rows = [];
    expect(await ChunkProgressService.timeLeft('maya', ['c'])).toEqual({ sec: 3600, total: 3600 });
    used.rows = [{ sec: 3000, total: 9000 }];
    expect(await ChunkProgressService.timeLeft('maya', ['c'])).toEqual({ sec: 600, total: 0 });
    expect(used.aggregate.mock.calls[0][0][0].$match).toMatchObject({ userId: 'maya', chunkId: { $nin: ['c'] } });
  });

  it('shares it out in order and leaves pieces without a number alone', () => {
    expect(withinTime([{ sec: 50 }, {}, { sec: 80 }, { sec: 5 }], 100)).toEqual([{ sec: 50 }, {}, { sec: 50 }, { sec: 0 }]);
  });
});
