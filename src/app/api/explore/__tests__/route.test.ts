import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ findMany: vi.fn(), queryRaw: vi.fn() }));

vi.mock('next/cache', () => ({ unstable_cache: (load: () => unknown) => load }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: { cohort: { findMany: db.findMany }, $queryRaw: db.queryRaw },
}));

import { GET } from '../route';

const row = {
  id: 'rust',
  title: 'Real Rust Cohort',
  subtitle: 'Build fast things',
  description: 'x'.repeat(400),
  coverImage: 'https://images.example.com/rust.png',
  difficulty: 'INTERMEDIATE',
  primaryTopic: 'Rust',
  categories: ['Systems'],
  tags: ['rust'],
  publishedAt: new Date('2026-12-15T10:00:00Z'),
  createdAt: new Date('2026-12-01T10:00:00Z'),
  creator: { name: 'Ferris', image: null },
  _count: { members: 42 },
};

const bite = { cohortId: 'rust', cohort: 'Real Rust Cohort', title: 'Owning things', video: 'aircAruvnKk', start: 0, end: 120, season: 1, lesson: 1, chunk: 1, chunks: 3 };

describe('GET /api/explore', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.queryRaw.mockResolvedValueOnce([{ id: 'rust', lessons: 10, seconds: 5400, youtube: true, video: 'aircAruvnKk' }]).mockResolvedValueOnce([{ id: 'rust', faces: ['/a.png'] }]).mockResolvedValue([bite]);
  });

  it('returns only real public cohorts, newest first, with real lengths', async () => {
    db.findMany.mockResolvedValue([row, { ...row, id: 'go', creator: null, publishedAt: null, coverImage: null }]);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(db.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isPublished: true, visibility: 'PUBLIC' }, take: 500 }),
    );
    expect(db.findMany.mock.calls[0][0].select).not.toHaveProperty('seasons');

    const { cohorts, bites } = await response.json();
    expect(bites).toEqual([bite]);
    expect(cohorts).toHaveLength(2);
    expect(cohorts[0]).toMatchObject({
      id: 'rust',
      cover: 'https://images.example.com/rust.png',
      learners: 42,
      lessons: 10,
      minutes: 90,
      youtube: true,
      video: 'aircAruvnKk',
      faces: ['/a.png'],
      creator: { name: 'Ferris', image: null },
      publishedAt: '2026-12-15T10:00:00.000Z',
    });
    expect(cohorts[0].blurb).toHaveLength(180);
    expect(cohorts[1]).toMatchObject({ creator: null, cover: null, lessons: 0, minutes: null, faces: [], youtube: false, video: null, publishedAt: '2026-12-01T10:00:00.000Z' });
  });

  it('returns an empty list, never invented cohorts, when nothing is public', async () => {
    db.findMany.mockResolvedValue([]);
    db.queryRaw.mockResolvedValue([]);
    expect(await (await GET()).json()).toEqual({ cohorts: [], bites: [] });
  });

  it('answers 503 without a cache header when the database fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    db.findMany.mockRejectedValue(new Error('timeout'));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBeNull();
  });
});
