import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { openDatabase, somePeople, type People } from '@/src/modules/messaging/server/chat/__tests__/database';

type Stored = { marks?: string; version: number; editedAt: Date; body: string; preview: Buffer | null; previewType: string | null };
import type { EffectiveTier } from '@/src/shared/entitlements';
const store = vi.hoisted(() => ({
  tier: 'PRO' as EffectiveTier,
  mails: [] as { to: string; subject: string; text: string; html: string }[],
  notes: new Map<string, unknown>(),
  here: new Map<string, Map<string, object>>(),
  pictures: new Map<string, { type: string; bytes: Buffer }>(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/src/server/infrastructure/email/mailer', () => ({ sendTransactionalEmail: async (mail: object) => { store.mails.push(mail as never); return { sent: true, provider: 'resend' }; } }));
vi.mock('@/src/server/infrastructure/entitlements/resolver', async () => {
  const { getTierLimits } = await import('@/src/shared/entitlements');
  return {
    resolveEntitlementsForUserId: async (userId: string | null) => ({
      userId,
      guest: store.tier === 'GUEST',
      ownTier: store.tier,
      inheritedFromFamilyTier: null,
      effectiveTier: store.tier,
      limits: getTierLimits(store.tier),
      familyId: null,
      isFamilyOwner: false,
      subscriptionStatus: 'ACTIVE',
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    }),
  };
});
vi.mock('../contents', () => {
  const notes = store.notes as Map<string, Stored>;
  const contents = {
    get: async (id: string) => notes.get(id) ?? null,
    put: async (id: string, content: Stored) => { notes.set(id, content); },
    newer: async (id: string, version: number) => { const note = notes.get(id); return note && note.version > version ? { ...note } : null; },
    change: async (id: string, change: Partial<Stored>) => { notes.set(id, { ...notes.get(id)!, ...change }); },
    here: async (id: string, me: { userId: string; name: string; image: string | null }, where: { at: string | null; writing: boolean } | null) => {
      const here = store.here.get(id) ?? new Map<string, object>();
      store.here.set(id, here);
      if (where) here.set(me.userId, { ...me, ...where }); else here.delete(me.userId);
      return [...here].filter(([who]) => who !== me.userId).map(([, one]) => one);
    },
    about: async (ids: string[]) => new Map(ids.flatMap((id) => (notes.has(id) ? [[id, notes.get(id)!] as const] : []))),
    preview: async (id: string) => (notes.get(id)?.preview ? { bytes: notes.get(id)!.preview!, type: notes.get(id)!.previewType! } : null),
    move: async (id: string, next: string) => {
      if (notes.has(id)) { notes.set(next, notes.get(id)!); notes.delete(id); }
      for (const [name, picture] of [...store.pictures]) if (name.startsWith(`${id}/`)) { store.pictures.delete(name); store.pictures.set(`${next}/${name.split('/')[1]}`, picture); }
    },
    drop: async (id: string) => { notes.delete(id); await contents.keepPictures(id, []); },
    pictures: async (id: string) => [...store.pictures].filter(([name]) => name.startsWith(`${id}/`)).map(([name, { type, bytes }]) => ({ hash: name.split('/')[1], type, bytes: bytes.length })),
    putPicture: async (id: string, hash: string, type: string, bytes: Buffer) => { store.pictures.set(`${id}/${hash}`, { type, bytes }); },
    picture: async (id: string, hash: string) => store.pictures.get(`${id}/${hash}`) ?? null,
    keepPictures: async (id: string, hashes: string[]) => { for (const name of [...store.pictures.keys()]) if (name.startsWith(`${id}/`) && !hashes.includes(name.split('/')[1])) store.pictures.delete(name); },
  };
  return { contents };
});

let lite: PGlite;
let people: People;
let share: typeof import('../sharing');
let prisma: typeof import('@/src/server/infrastructure/db/postgres/client')['prisma'];
let contentSchema: typeof import('@/src/modules/notes/shared/sharing')['contentSchema'];

beforeAll(async () => {
  lite = await openDatabase();
  share = await import('../sharing');
  ({ prisma } = await import('@/src/server/infrastructure/db/postgres/client'));
  ({ contentSchema } = await import('@/src/modules/notes/shared/sharing'));
}, 120_000);
afterAll(() => lite.close());
beforeEach(async () => {
  store.tier = 'PRO';
  await prisma.cohort.deleteMany();
  store.notes.clear();
  store.pictures.clear();
  people = await somePeople();
  // Kai made it; Maya, Sam and Arjun are in it, and Nora helps to run it. Lena is not.
  await prisma.cohort.create({ data: {
    id: 'club', title: 'Paper club', creatorId: 'kai', isPublished: true,
    members: { create: [{ userId: 'maya' }, { userId: 'sam' }, { userId: 'arjun' }, { userId: 'nora', role: 'MODERATOR' }] },
  } });
});

const HASH = 'a'.repeat(64);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const text = (words: string, more: object = {}) => ({ id: words, type: 'text', x: 0, y: 0, width: 10, height: 10, text: words, ...more });
const content = (version: number, title = 'Plan', elements: object[] = [text('Hello')], files = {}) =>
  contentSchema.parse({ version, editedAt: '2026-12-20T10:00:00.000Z', title, preview: PNG.toString('base64'), body: { kind: 'canvas', elements, files } });
async function shared(who: { open?: boolean; cohorts?: string[] }, noteId = 'n1', title?: string, me = people.maya) {
  const { id, version } = await share.startSharing(me, { noteId, kind: 'canvas' });
  await share.saveContent(me, id, content(version, title));
  await share.setAudience(me, id, who);
  return id;
}
const reads = async (id: string) => Object.fromEntries(await Promise.all([...Object.values(people), null].map(async (me) => [me?.id ?? 'nobody', Boolean(await share.readShared(me, id))] as const)));
const list = (me = people.sam, more: Partial<Parameters<typeof share.listArchives>[2]> = {}) => share.listArchives(me, 'club', { sort: 'newest', q: '', mine: false, page: 0, ...more });

it('is only its owner’s until somebody is let in', async () => {
  const { id, version } = await share.startSharing(people.maya, { noteId: 'n1', kind: 'canvas' });
  await share.saveContent(people.maya, id, content(version));
  expect(await reads(id)).toEqual({ maya: true, sam: false, kai: false, nora: false, tom: false, lena: false, arjun: false, nobody: false });
  expect(await share.readPreview(people.sam, id)).toBeNull();
});

it('is read by the cohort, its creator too, but not across a block', async () => {
  const id = await shared({ cohorts: ['club'] });
  expect(await reads(id)).toEqual({ maya: true, sam: true, kai: true, nora: true, tom: false, lena: false, arjun: false, nobody: false });
  expect((await list(people.arjun))!.total).toBe(0);
  expect((await list())!.notes).toMatchObject([{ id, title: 'Plan', mine: false, saves: 0, owner: { name: 'Maya', username: 'maya' }, preview: `/api/notes/shared/${id}/preview?v=2` }]);
  expect(await list(people.lena)).toBeNull();
});

it('with the link is read by anybody, and stops at once with nothing left behind', async () => {
  const id = await shared({ open: true });
  expect(Object.values(await reads(id)).every(Boolean)).toBe(true);
  expect((await share.readShared(null, id))!.noteId).toBeUndefined();
  await expect(share.setAudience(people.sam, id, { open: false })).rejects.toMatchObject({ status: 404 });
  expect(await share.setAudience(people.maya, id, { open: false })).toEqual({ note: null });
  expect(Object.values(await reads(id)).some(Boolean)).toBe(false);
  expect(store.notes.size).toBe(0);
  await expect(share.saveContent(people.maya, id, content(2))).rejects.toMatchObject({ status: 404 });
});

it('keeps the link and the cohorts apart', async () => {
  const id = await shared({ open: true, cohorts: ['club'] });
  const { note } = await share.setAudience(people.maya, id, { open: false });
  expect(note).toMatchObject({ open: false, cohorts: ['club'] });
  expect((await share.readShared(people.sam, note!.id))).not.toBeNull();
  await expect(shared({ cohorts: ['club'] }, 'n9', 'Mine', people.lena)).rejects.toMatchObject({ status: 403 });
});

it('gets a new link when it is switched on again, and keeps its cohort, saves and pictures', async () => {
  const id = await shared({ open: true, cohorts: ['club'] });
  await share.addPicture(people.maya, id, HASH, PNG);
  await share.countSave(people.sam, id);
  const { note } = await share.setAudience(people.maya, id, { open: false });
  expect(note!.id).not.toBe(id);
  const again = await share.setAudience(people.maya, note!.id, { open: true });
  expect(again.note!.id).toBe(note!.id);
  expect(await share.readShared(null, id)).toBeNull();
  expect(await share.readShared(null, note!.id)).toMatchObject({ title: 'Plan', pictures: { [HASH]: 'image/png' } });
  expect((await list())!.notes).toMatchObject([{ id: note!.id, saves: 1 }]);
});

it('gets a new link after a take-down too', async () => {
  const id = await shared({ open: true, cohorts: ['club'] });
  await share.takeOut(people.nora, id, 'club');
  const { note } = await share.setAudience(people.maya, id, { open: false });
  expect(note!.id).not.toBe(id);
  expect(await shared({ open: true })).toBe(note!.id);
  expect(await share.readShared(null, id)).toBeNull();
});

it('never takes an older note over a newer one', async () => {
  const id = await shared({ open: true });
  expect(await share.saveContent(people.maya, id, content(2, 'Newer'))).toEqual({ version: 3 });
  expect(await share.saveContent(people.maya, id, content(2, 'Older'))).toEqual({ stale: { version: 3, editedAt: '2026-12-20T10:00:00.000Z' } });
  expect((await share.readShared(null, id))!.title).toBe('Newer');
  await expect(share.saveContent(people.sam, id, content(3, 'Not mine'))).rejects.toMatchObject({ status: 404 });
});

it('taken down stays down there, for its owner too', async () => {
  const id = await shared({ open: true, cohorts: ['club'] });
  await expect(share.takeOut(people.sam, id, 'club')).rejects.toMatchObject({ status: 404 });
  await share.takeOut(people.nora, id, 'club');
  await share.takeOut(people.nora, id, 'club');
  expect(await prisma.notification.findMany({ where: { userId: 'maya' }, select: { type: true, title: true, body: true, entityId: true, actorId: true } }))
    .toEqual([{ type: 'note_taken_down', title: 'Your note was taken down from Paper club', body: '“Plan” is still in your Notes.', entityId: '/notes', actorId: null }]);
  expect((await list())!.total).toBe(0);
  await share.setAudience(people.maya, id, { cohorts: ['club'], open: false });
  expect(await share.readShared(people.sam, id)).toBeNull();
  expect((await share.mySharing(people.maya)).notes).toMatchObject([{ cohorts: [], hidden: ['club'] }]);
  expect(store.notes.size).toBe(0);
});

it('its owner takes it back out of a cohort, and may share it there again', async () => {
  const id = await shared({ cohorts: ['club'] });
  await share.takeOut(people.maya, id, 'club');
  expect((await list())!.total).toBe(0);
  await shared({ cohorts: ['club'] });
  expect((await list())!.total).toBe(1);
});

it('counts a person’s save once, and never its owner’s', async () => {
  const id = await shared({ cohorts: ['club'] });
  await share.countSave(people.sam, id);
  expect(await share.countSave(people.sam, id)).toEqual({ saves: 1 });
  expect(await share.countSave(people.maya, id)).toEqual({ saves: 1 });
  await expect(share.countSave(people.lena, id)).rejects.toMatchObject({ status: 404 });
});

it('lists newest or most saved, searches titles and people, and pages by 24', async () => {
  const old = await shared({ cohorts: ['club'] }, 'n1', '100% sure');
  await shared({ cohorts: ['club'] }, 'n2', 'Birds');
  await shared({ cohorts: ['club'] }, 'n3', 'Trees', people.sam);
  await share.countSave(people.kai, old);
  const titles = async (more: Parameters<typeof list>[1]) => (await list(people.sam, more))!.notes.map(({ title }) => title);
  expect(await titles({})).toEqual(['Trees', 'Birds', '100% sure']);
  expect(await titles({ sort: 'saved' })).toEqual(['100% sure', 'Trees', 'Birds']);
  expect(await titles({ q: '%' })).toEqual(['100% sure']);
  expect(await titles({ q: 'maya' })).toEqual(['Birds', '100% sure']);
  expect(await titles({ mine: true })).toEqual(['Trees']);
  for (let at = 0; at < 23; at += 1) await shared({ cohorts: ['club'] }, `more${at}`, `More ${at}`);
  expect([(await list())!.notes.length, (await list(people.sam, { page: 1 }))!.notes.length, (await list())!.total]).toEqual([24, 2, 26]);
}, 60_000);

it('waits for its pictures, takes only real ones and drops those no longer used', async () => {
  const { id, version } = await share.startSharing(people.maya, { noteId: 'n1', kind: 'canvas' });
  const picture = { id: 'p', type: 'image', x: 0, y: 0, width: 1, height: 1, fileId: 'f' };
  const withPicture = content(version, 'Plan', [picture], { f: HASH });
  expect(await share.saveContent(people.maya, id, withPicture)).toEqual({ missing: [HASH] });
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<html>']) await expect(share.addPicture(people.maya, id, HASH, Buffer.from(bad))).rejects.toMatchObject({ status: 415 });
  await expect(share.addPicture(people.sam, id, HASH, PNG)).rejects.toMatchObject({ status: 404 });
  await share.addPicture(people.maya, id, HASH, PNG);
  expect(await share.saveContent(people.maya, id, withPicture)).toEqual({ version: version + 1 });
  await share.setAudience(people.maya, id, { cohorts: ['club'] });
  expect(await share.readPicture(people.sam, id, HASH)).toMatchObject({ type: 'image/png' });
  expect(await share.readPicture(people.lena, id, HASH)).toBeNull();
  await share.saveContent(people.maya, id, content(version + 1));
  expect(store.pictures.size).toBe(0);
});

it('names an untitled note after its first words, and never keeps what was erased', async () => {
  const id = await shared({ open: true });
  await share.saveContent(people.maya, id, content(2, 'Untitled Note', [text('Below', { y: 90 }), text('Shopping\nmilk', { y: 5 }), text('Secret', { isDeleted: true }), { ...text('x'), type: 'embeddable', link: 'javascript:alert(1)' }]));
  const note = (await share.readShared(null, id))!;
  expect(note.title).toBe('Shopping');
  expect(JSON.stringify(note.body)).not.toMatch(/Secret|javascript/);
});

it('still lets somebody who left a cohort take their note back', async () => {
  await shared({ cohorts: ['club'] });
  await prisma.cohortMember.deleteMany({ where: { userId: 'maya' } });
  expect((await share.mySharing(people.maya)).cohorts).toEqual([{ id: 'club', title: 'Paper club', public: true }]);
  await prisma.cohort.update({ where: { id: 'club' }, data: { visibility: 'PRIVATE' } });
  expect((await share.mySharing(people.maya)).cohorts[0].public).toBe(false);
});

it('enforces the Free plan 3-shared-note cap for distinct notes', async () => {
  store.tier = 'FREE';
  await shared({ open: true }, 'free-1');
  await shared({ open: true }, 'free-2');
  await shared({ open: true }, 'free-3');
  await expect(share.startSharing(people.maya, { noteId: 'free-4', kind: 'canvas' })).rejects.toMatchObject({ status: 409 });
});

const talk = async (me: People[keyof People], id: string, input: object) => (await import('../live')).live(me, id, (await import('@/src/modules/notes/shared/live')).liveSchema.parse(input));
const begun = async (noteId: string) => { const { id, version } = await share.startSharing(people.maya, { noteId, kind: 'canvas' }); await share.saveContent(people.maya, id, content(version)); return id; };
const let_ = (id: string, who: string, canEdit: boolean | null) => share.setAudience(people.maya, id, { person: { id: who, canEdit } });

it('lets friends in by name, to read or to edit, and nobody else', async () => {
  const id = await begun('n1');
  const state = (await let_(id, 'sam', false)).note!;
  expect(state.people).toMatchObject([{ id: 'sam', canEdit: false }]);
  expect(await reads(id)).toMatchObject({ maya: true, sam: true, kai: false, tom: false, nobody: false });
  await expect(let_(id, 'lena', true)).rejects.toMatchObject({ status: 400 });
  await expect(let_(id, 'tom', false)).rejects.toMatchObject({ status: 400 });
  await expect(share.setAudience(people.sam, id, { person: { id: 'kai', canEdit: true } })).rejects.toMatchObject({ status: 404 });
  const put = { version: 2, puts: { 'e/x': text('x') } };
  await expect(talk(people.sam, id, put)).rejects.toMatchObject({ status: 403 });
  await expect(talk(people.kai, id, put)).rejects.toMatchObject({ status: 404 });
  await let_(id, 'sam', true);
  expect(await talk(people.sam, id, put)).toMatchObject({ version: 3, puts: {}, canEdit: true });
  expect((await share.mySharing(people.sam)).withMe).toMatchObject([{ id, canEdit: true, owner: { id: 'maya' } }]);
  // A block ends it at once for changes.
  await prisma.userBlock.create({ data: { blockerId: 'maya', blockedId: 'sam' } });
  await expect(talk(people.sam, id, { version: 3, puts: { 'e/y': text('y') } })).rejects.toMatchObject({ status: 404 });
  expect((await share.mySharing(people.sam)).withMe).toEqual([]);
});

it('ends when the last person is taken out or leaves', async () => {
  const id = await begun('n1');
  await let_(id, 'sam', true);
  expect((await let_(id, 'sam', null)).note).toBeNull();
  const again = await begun('n2');
  await let_(again, 'sam', false);
  await share.leave(people.sam, again);
  expect(await reads(again)).toMatchObject({ sam: false });
});

it('keeps to what the plan of its owner allows', async () => {
  store.tier = 'FREE';
  const id = await begun('n1');
  for (const who of ['sam', 'kai']) await let_(id, who, true);
  await expect(let_(id, 'nora', true)).rejects.toMatchObject({ status: 409 });
  await let_(id, 'nora', false);
  await expect(ask_(id, 'kim@example.com', true)).rejects.toMatchObject({ status: 409 });
  await ask_(id, 'kim@example.com', false);
});

const ask_ = (id: string, address: string, canEdit: boolean | null) => share.setAudience(people.maya, id, { email: { address, canEdit } }, 'https://undone.test');

it('lets everybody with the link read and nobody of them write', async () => {
  const id = await begun('n1');
  await share.setAudience(people.maya, id, { open: true });
  expect(await share.readShared(null, id)).toMatchObject({ canEdit: false });
  await expect(talk(people.lena, id, { version: 2, puts: { 'e/l': text('l') } })).rejects.toMatchObject({ status: 403 });
});

it('asks somebody in by email: whoever opens the link is in, once', async () => {
  store.mails.length = 0;
  const id = await begun('n1');
  const { note, invite } = await ask_(id, 'kim@example.com', true);
  expect(note).toMatchObject({ people: [], invites: [{ email: 'kim@example.com', canEdit: true }] });
  expect(store.mails).toHaveLength(1);
  expect(store.mails[0]).toMatchObject({ to: 'kim@example.com', subject: 'Maya shared a note with you' });
  expect(store.mails[0].text).toContain(invite!.link);
  // Changing what they may do sends nothing again, and knowing the address opens nothing.
  expect((await ask_(id, 'kim@example.com', true)).invite).toBeUndefined();
  expect(await share.readShared(people.lena, id)).toBeNull();
  const token = invite!.link.split('/').pop()!;
  expect(await share.join(people.lena, 'wrong')).toBeNull();
  expect(await share.join(people.maya, token)).toBe(id);
  // A new address for the note does not break the link.
  await share.setAudience(people.maya, id, { open: true });
  const moved = (await share.setAudience(people.maya, id, { open: false })).note!.id;
  expect(moved).not.toBe(id);
  expect(await share.join(people.lena, token)).toBe(moved);
  expect(await share.readShared(people.lena, moved)).toMatchObject({ canEdit: true });
  expect(await share.join(people.sam, token)).toBeNull();
  expect((await share.mySharing(people.maya)).notes[0]).toMatchObject({ people: [{ id: 'lena', canEdit: true }], invites: [] });
});

it('takes an invitation back, and the note leaves the server with the last one', async () => {
  const id = await begun('n1');
  const { invite } = await ask_(id, 'kim@example.com', false);
  expect((await ask_(id, 'kim@example.com', null)).note).toBeNull();
  expect(await share.join(people.lena, invite!.link.split('/').pop()!)).toBeNull();
  expect(store.notes.size).toBe(0);
});

it('puts the changes of two people together, and hands back what was overtaken', async () => {
  const id = await begun('n1');
  await let_(id, 'sam', true);
  const first = await talk(people.sam, id, { version: 0, here: { at: null, writing: false } });
  expect(first).toMatchObject({ all: true, version: 2, people: [] });
  expect(Object.keys(first.puts)).toEqual(['e/Hello', 'page']);
  // Different notes: both stay.
  await talk(people.maya, id, { version: 2, puts: { 'e/a': text('a') } });
  expect(await talk(people.sam, id, { version: 2, puts: { 'e/b': text('b') } })).toMatchObject({ version: 4, puts: { 'e/a': { id: 'a' } } });
  // The same one: whoever comes second gets the other's first.
  await talk(people.maya, id, { version: 4, puts: { 'e/a': text('a', { text: 'hers' }) } });
  const late = await talk(people.sam, id, { version: 4, puts: { 'e/a': text('a', { text: 'theirs' }) }, dels: ['e/b'] });
  expect(late.puts).toMatchObject({ 'e/a': { text: 'hers' } });
  // Gone for one is gone for the other.
  expect(await talk(people.maya, id, { version: 5, here: { at: 'a', writing: true } })).toMatchObject({ dels: ['e/b'], people: [{ id: 'sam' }] });
  expect((await talk(people.sam, id, { version: late.version, here: { at: null, writing: false } })).people).toMatchObject([{ id: 'maya', at: 'a', writing: true }]);
  // Nothing new costs nothing, and the whole-note way keeps the history of parts.
  const now = late.version;
  expect(await talk(people.sam, id, { version: now })).toMatchObject({ version: now, puts: {}, dels: [] });
  await share.saveContent(people.maya, id, content(now, 'Plan', [text('Hello'), text('new')]));
  expect(await talk(people.sam, id, { version: now })).toMatchObject({ version: now + 1, puts: { 'e/new': { id: 'new' } }, dels: ['e/a'] });
});

it('asks for pictures first, and takes them from somebody who may edit', async () => {
  const id = await begun('n1');
  await let_(id, 'sam', true);
  await let_(id, 'kai', false);
  const put = { version: 2, puts: { 'e/p': { ...text('p'), type: 'image', fileId: 'f' }, 'f/f': HASH } };
  expect(await talk(people.sam, id, put)).toMatchObject({ missing: [HASH], version: 2 });
  const { createHash } = await import('node:crypto');
  const hash = createHash('sha256').update(PNG).digest('hex');
  await expect(share.addPicture(people.kai, id, hash, PNG)).rejects.toMatchObject({ status: 404 });
  await share.addPicture(people.sam, id, hash, PNG);
  expect(await talk(people.sam, id, { ...put, puts: { ...put.puts, 'f/f': hash } })).toMatchObject({ version: 3 });
});

it('refuses what is not a note, and the title of somebody else', async () => {
  const id = await begun('n1');
  await let_(id, 'sam', true);
  await expect(talk(people.sam, id, { version: 2, puts: { 'e/x': text('other') } })).rejects.toMatchObject({ status: 400 });
  await expect(talk(people.sam, id, { version: 2, puts: { 'e/x': { id: 'x', type: 'iframe' } } })).rejects.toMatchObject({ status: 400 });
  await talk(people.sam, id, { version: 2, title: 'Mine now' });
  expect((await share.readShared(people.maya, id))!.title).toBe('Plan');
});
