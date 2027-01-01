import { beforeEach, expect, it, vi } from 'vitest';

const at = vi.hoisted(() => ({ me: null as { id: string; guest: boolean } | null, head: vi.fn(), start: vi.fn(), save: vi.fn(), mine: vi.fn(), preview: vi.fn(), live: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/src/modules/social/server/session', () => ({ socialUser: async () => at.me }));
vi.mock('@/src/app/api/people/respond', () => ({ notTooOften: vi.fn() }));
vi.mock('@/src/modules/social/server/people', () => ({ SocialError: class extends Error {} }));
vi.mock('@/src/modules/notes/server/sharing/sharing', () => ({
  SharingError: class extends Error { constructor(message: string, readonly status = 400) { super(message); } },
  readShared: at.head, startSharing: at.start, countSave: at.save, mySharing: at.mine, readPreview: at.preview, saveContent: vi.fn(), setAudience: vi.fn(),
}));
vi.mock('@/src/modules/notes/server/sharing/live', () => ({ live: at.live }));
import * as mine from './route';
import * as together from './[id]/live/route';
import * as note from './[id]/route';
import * as preview from './[id]/preview/route';
import * as save from './[id]/save/route';

const URL_ = 'http://localhost/api/notes/shared';
const post = (body: unknown, origin = 'http://localhost') => new Request(URL_, { method: 'POST', headers: { origin, host: 'localhost' }, body: JSON.stringify(body) }) as never;
const ctx = { params: Promise.resolve({ id: 'abc' }) } as never;
beforeEach(() => { vi.clearAllMocks(); at.me = { id: 'maya', guest: false }; });

it('lets only somebody with their own account share or save', async () => {
  const body = { noteId: 'n1', kind: 'canvas' };
  at.start.mockResolvedValue({ id: 'abc' });
  expect((await mine.POST(post(body))).status).toBe(200);
  expect((await mine.POST(post(body, 'https://elsewhere.test'))).status).toBe(403);
  expect((await mine.POST(post({ noteId: 'n1', kind: 'page' }))).status).toBe(400);
  at.me = { id: 'guest', guest: true };
  expect((await mine.POST(post(body))).status).toBe(403);
  expect((await save.POST(post({}), ctx)).status).toBe(403);
  expect(await (await mine.GET()).json()).toEqual({ guest: true, notes: [], cohorts: [] });
  at.me = null;
  expect((await mine.POST(post(body))).status).toBe(401);
  expect((await mine.GET()).status).toBe(401);
  expect(at.start).toHaveBeenCalledTimes(1);
  expect(at.save).not.toHaveBeenCalled();
});

it('asks about a note for whoever reads it, signed in or not, and keeps no copy on the way', async () => {
  at.me = null;
  at.head.mockResolvedValueOnce({ id: 'abc' }).mockResolvedValueOnce(null);
  const found = await note.GET(new Request(URL_) as never, ctx);
  expect([found.status, found.headers.get('cache-control')]).toEqual([200, 'private, no-store']);
  expect((await note.GET(new Request(URL_) as never, ctx)).status).toBe(404);
  expect(at.head).toHaveBeenCalledWith(null, 'abc');
});

it('serves pictures as nothing but pictures', async () => {
  at.preview.mockResolvedValue({ bytes: Buffer.from('x'), type: 'image/webp' });
  const { headers } = await preview.GET(new Request(`${URL_}/abc/preview?v=2`) as never, ctx);
  expect([headers.get('content-type'), headers.get('x-content-type-options')]).toEqual(['image/webp', 'nosniff']);
});

it('lets only somebody with their own account, on our own page, ask what is new', async () => {
  at.live.mockResolvedValue({ version: 2, puts: {}, dels: [], people: [], canEdit: false });
  const question = { version: 1, puts: {}, dels: [] };
  expect((await together.POST(post(question), ctx)).status).toBe(200);
  expect(at.live).toHaveBeenCalledWith({ id: 'maya', guest: false }, 'abc', question);
  at.live.mockClear();
  expect((await together.POST(post(question, 'https://elsewhere.test'), ctx)).status).toBe(403);
  expect((await together.POST(post({ version: 'x' }), ctx)).status).toBe(400);
  at.me = { id: 'guest', guest: true };
  expect((await together.POST(post(question), ctx)).status).toBe(403);
  at.me = null;
  expect((await together.POST(post(question), ctx)).status).toBe(401);
  expect(at.live).not.toHaveBeenCalled();
});
