import { readdirSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RESERVED_USERNAMES } from '@/src/modules/auth-user/server/user/username.service';
import { SocialError } from '@/src/modules/social/server/people';

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (actual) => ({ ...await actual<typeof import('next/server')>(), after: vi.fn() }));
const mocks = vi.hoisted(() => ({
  user: vi.fn(), limit: vi.fn(), free: vi.fn(), claim: vi.fn(), byId: vi.fn(), actOnPerson: vi.fn(), savePhoto: vi.fn(), wearPhoto: vi.fn(), readPhoto: vi.fn(),
  loadProfile: vi.fn(), listPeople: vi.fn(), personCard: vi.fn(), loadPeoplePage: vi.fn(), searchPeople: vi.fn(), loadMySettings: vi.fn(), saveMySettings: vi.fn(), badgesSeen: vi.fn(),
}));
vi.mock('@/src/modules/social/server/session', () => ({ socialUser: mocks.user }));
vi.mock('@/src/modules/messaging/server/messaging/rate-limiter.service', () => ({ rateLimiterService: { checkRateLimit: mocks.limit } }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: { user: { findUnique: mocks.byId } } }));
vi.mock('@/src/modules/auth-user/server/user/username.service', async (actual) => ({ ...await actual<object>(), usernameService: { checkAvailability: mocks.free, claimUsername: mocks.claim } }));
vi.mock('@/src/modules/social/server/follows', () => ({ actOnPerson: mocks.actOnPerson }));
vi.mock('@/src/modules/social/server/photos', () => ({ PHOTO_BYTES: 600_000, savePhoto: mocks.savePhoto, wearPhoto: mocks.wearPhoto, readPhoto: mocks.readPhoto }));
vi.mock('@/src/modules/social/server/profile', () => mocks);

const BASE = 'http://localhost/api/people';
const ask = (path = '', method = 'GET', body?: unknown, headers: Record<string, string> = {}) =>
  new Request(BASE + path, { method, headers: { origin: 'http://localhost', host: 'localhost', ...headers }, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) });
const at = <T>(params: T) => ({ params: Promise.resolve(params) });
const page = await import('../route');
const search = await import('../search/route');
const act = await import('../act/route');
const me = await import('../me/route');
const name = await import('../username/route');
const card = await import('../card/[id]/route');
const person = await import('../[username]/route');
const list = await import('../[username]/list/route');
const photo = await import('../photo/route');
const picture = await import('../photo/[id]/route');

const READS: [string, () => Promise<Response>][] = [
  ['page', () => page.GET(ask())], ['search', () => search.GET(ask('/search?q=sam'))], ['me', () => me.GET()], ['username', () => name.GET(ask('/username?name=sammy'))],
  ['card', () => card.GET(ask('/card/x'), at({ id: 'x' }))], ['person', () => person.GET(ask('/sam'), at({ username: 'sam' }))], ['list', () => list.GET(ask('/sam/list?kind=friends'), at({ username: 'sam' }))],
];
const CHANGES: [string, (headers?: Record<string, string>) => Promise<Response>][] = [
  ['act', (headers) => act.POST(ask('/act', 'POST', { action: 'follow', userId: 'sam' }, headers))], ['me', (headers) => me.PATCH(ask('/me', 'PATCH', { open: true }, headers))],
  ['photo', (headers) => photo.POST(ask('/photo', 'POST', new FormData(), headers))], ['no photo', (headers) => photo.DELETE(ask('/photo', 'DELETE', undefined, headers))],
];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: 'maya', guest: false });
  mocks.limit.mockResolvedValue({ allowed: true });
  mocks.free.mockResolvedValue({ available: true });
  mocks.byId.mockResolvedValue(null);
  mocks.claim.mockResolvedValue({});
  for (const work of ['loadPeoplePage', 'loadProfile', 'listPeople', 'personCard', 'loadMySettings', 'saveMySettings', 'actOnPerson'] as const) mocks[work].mockResolvedValue({ from: work });
  mocks.searchPeople.mockResolvedValue([{ person: { id: 'sam', name: 'Sam', fullName: 'Sam Osei', username: 'sam', image: null }, tie: 'none', followsMe: false, why: null }]);
});

it.each([...READS, ...CHANGES])('%s needs somebody signed in', async (_name, call) => {
  mocks.user.mockResolvedValue(null);
  const response = await call();
  expect([response.status, await response.json()]).toEqual([401, { error: 'Sign in first.' }]);
});

it.each(CHANGES)('%s is not for the guest account, nor for another site', async (_name, call) => {
  expect((await call({ origin: 'https://elsewhere.example' })).status).toBe(403);
  mocks.user.mockResolvedValue({ id: 'guest', guest: true });
  expect((await call()).status).toBe(403);
  for (const work of [mocks.actOnPerson, mocks.saveMySettings, mocks.savePhoto, mocks.wearPhoto]) expect(work).not.toHaveBeenCalled();
});

it('answers fresh and for one person only', async () => {
  for (const [, call] of READS) {
    const response = await call();
    expect([response.status, response.headers.get('cache-control')]).toEqual([200, 'private, no-store']);
  }
});

it('lets the guest look, but finds nobody for them', async () => {
  mocks.user.mockResolvedValue({ id: 'guest', guest: true });
  expect((await page.GET(ask())).status).toBe(200);
  expect(await (await search.GET(ask('/search?q=sam'))).json()).toEqual([]);
  expect(await (await page.GET(ask('?q=sam'))).json()).toEqual([]);
  expect(mocks.searchPeople).not.toHaveBeenCalled();
});

it('gives the old chat its bare list', async () => {
  expect(await (await page.GET(ask('?q=sam'))).json()).toEqual([{ id: 'sam', name: 'Sam Osei', username: 'sam', image: null }]);
});

it('says the same for nobody and for somebody who blocked me, and hides what broke', async () => {
  mocks.loadProfile.mockResolvedValue(null);
  const gone = await person.GET(ask('/sam'), at({ username: 'sam' }));
  expect([gone.status, await gone.json()]).toEqual([404, { error: 'We couldn’t find them.' }]);
  mocks.listPeople.mockRejectedValue(new SocialError('Sam keeps this list to themselves.', 403));
  expect((await list.GET(ask('/sam/list?kind=friends'), at({ username: 'sam' }))).status).toBe(403);
  expect((await list.GET(ask('/sam/list?kind=enemies'), at({ username: 'sam' }))).status).toBe(400);
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  mocks.loadProfile.mockRejectedValue(new Error('secret table'));
  expect(await (await person.GET(ask('/sam'), at({ username: 'sam' }))).text()).not.toContain('secret');
  quiet.mockRestore();
});

it('passes on only the ways of seeing it knows', async () => {
  await person.GET(ask('/maya?as=followers'), at({ username: 'maya' }));
  await person.GET(ask('/maya?as=constructor'), at({ username: 'maya' }));
  expect(mocks.loadProfile.mock.calls.map((call) => call[2])).toEqual(['followers', undefined]);
});

describe('doing something', () => {
  const send = (body: unknown) => act.POST(ask('/act', 'POST', body));
  it('refuses what it does not know', async () => {
    for (const body of [null, {}, { action: 'marry', userId: 'sam' }, { action: 'follow' }, { action: 'accept', userId: 'sam' }, { action: 'report', userId: 'sam', reason: 'boring' }, { action: 'report', userId: 'sam', reason: 'mean', details: 'x'.repeat(1001) }]) expect((await send(body)).status).toBe(400);
    expect(mocks.actOnPerson).not.toHaveBeenCalled();
  });
  it('counts follows by the day', async () => {
    mocks.limit.mockResolvedValue({ allowed: false });
    expect((await send({ action: 'follow', userId: 'sam' })).status).toBe(429);
    expect(mocks.limit).toHaveBeenCalledWith('ratelimit:people:follow:maya', 50, 86_400);
    expect(mocks.actOnPerson).not.toHaveBeenCalled();
  });
  it('marks badges as seen', async () => {
    expect(await (await send({ action: 'badges-seen' })).json()).toEqual({ tie: 'me', followsMe: false, asksMe: false });
    expect(mocks.badgesSeen).toHaveBeenCalledWith('maya');
  });
});

describe('usernames', () => {
  const check = async (asked: string) => (await name.GET(ask(`/username?name=${encodeURIComponent(asked)}`))).json();
  it('says why not', async () => {
    expect(await check('ab')).toEqual({ free: false, why: 'At least 3 letters.' });
    expect(await check('a'.repeat(31))).toEqual({ free: false, why: 'At most 30 letters.' });
    expect(await check('zoë')).toEqual({ free: false, why: 'Only letters from a to z, numbers and _.' });
    expect(await check('_zoe')).toEqual({ free: false, why: 'It can’t start or end with _.' });
    expect(await check('@Zoe_1')).toEqual({ free: true, why: null });
    mocks.free.mockResolvedValue({ available: false });
    expect(await check('zoe')).toEqual({ free: false, why: 'Somebody already has that one.' });
  });
  it('never gives away somebody’s id', async () => {
    mocks.byId.mockResolvedValue({ id: 'dev_user_sam' });
    expect(await check('dev_user_sam')).toMatchObject({ free: false });
  });
  it('is claimed before the rest is saved, and nothing is saved when it is gone', async () => {
    expect((await me.PATCH(ask('/me', 'PATCH', { username: 'Zoe', open: true }))).status).toBe(200);
    expect(mocks.claim).toHaveBeenCalledWith('maya', 'zoe');
    expect(mocks.saveMySettings).toHaveBeenCalledWith('maya', { open: true });
    mocks.saveMySettings.mockClear();
    mocks.claim.mockRejectedValue(Object.assign(new Error('taken'), { status: 409 }));
    const response = await me.PATCH(ask('/me', 'PATCH', { username: 'zoe', open: true }));
    expect([response.status, await response.json()]).toEqual([409, { error: 'Somebody already has that one.' }]);
    expect(mocks.saveMySettings).not.toHaveBeenCalled();
  });
  it('keeps every address of the site for the site', () => {
    const folders = (path: string): string[] => readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap(({ name: folder }) => (/^\(.*\)$/.test(folder) ? folders(`${path}/${folder}`) : /^[a-z]/.test(folder) ? [folder] : []));
    const taken = [...folders('src/app'), ...folders('src/app/api/people'), 'home', 'play', 'notes', 'friend', 'invite', 'u', 'people', 'me', 'admin', 'support', 'undone'].map((folder) => folder.replaceAll('-', '_')).filter((folder) => folder !== 'styles');
    expect(taken.filter((folder) => !RESERVED_USERNAMES.has(folder))).toEqual([]);
  });
});

it('checks my settings before saving them', async () => {
  for (const body of [{ name: ' ' }, { bio: 'x'.repeat(1000) }, { privacy: { days: 'nobody' } }, { privacy: { shoes: 'me' } }, { email: 'a@b.c' }, { askMe: 'geese' }]) expect((await me.PATCH(ask('/me', 'PATCH', body))).status, JSON.stringify(body)).toBe(400);
  expect((await me.PATCH(ask('/me', 'PATCH', { privacy: { days: 'me' } }))).status).toBe(200);
});

describe('photos', () => {
  const form = () => { const data = new FormData(); data.set('photo', new File([new Uint8Array([1, 2, 3])], 'photo')); return data; };
  it('puts a photo on, or only stores one for a group', async () => {
    mocks.savePhoto.mockResolvedValue('/api/people/photo/abc');
    expect(await (await photo.POST(ask('/photo?for=group', 'POST', form()))).json()).toEqual({ url: '/api/people/photo/abc' });
    expect(mocks.wearPhoto).not.toHaveBeenCalled();
    await photo.POST(ask('/photo', 'POST', form()));
    expect(mocks.wearPhoto).toHaveBeenCalledWith('maya', '/api/people/photo/abc');
    expect(mocks.savePhoto.mock.calls[0]).toEqual(['maya', Buffer.from([1, 2, 3])]);
    expect((await photo.POST(ask('/photo', 'POST', new FormData()))).status).toBe(400);
    expect((await photo.POST(ask('/photo', 'POST', form(), { 'content-length': '900000' }))).status).toBe(413);
    expect(await (await photo.DELETE(ask('/photo', 'DELETE'))).json()).toEqual({ url: null });
    expect(mocks.wearPhoto).toHaveBeenLastCalledWith('maya', null);
  });
  it('shows one to anybody, for good', async () => {
    mocks.user.mockResolvedValue(null);
    mocks.readPhoto.mockResolvedValueOnce({ bytes: Buffer.from([1]), type: 'image/webp' }).mockResolvedValueOnce(null);
    const response = await picture.GET(ask('/photo/abc'), at({ id: 'abc' }));
    expect(Object.fromEntries(response.headers)).toMatchObject({ 'content-type': 'image/webp', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=31536000, immutable' });
    expect((await picture.GET(ask('/photo/abc'), at({ id: 'abc' }))).status).toBe(404);
  });
});
