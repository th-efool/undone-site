import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { openDatabase } from '@/src/modules/messaging/server/chat/__tests__/database';
import { DIMENSIONS } from '@/src/modules/cohort/shared/manage';
import { lessonsOf } from '@/src/modules/cohort/shared/lessons';
import type { Actor } from '../access';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: (work: unknown) => work, revalidateTag: () => {}, revalidatePath: () => {} }));
const store = vi.hoisted(() => ({ mails: [] as { to: string; text: string; html?: string; subject: string }[], hidden: [] as string[] }));
vi.mock('@/src/server/infrastructure/db/mongodb/client', () => ({ connectToMongoDB: async () => {} }));
vi.mock('@/src/server/database/mongo/models/UserChunkProgress', async () => ({ UserChunkProgress: (await import('./fakeMongo')).fakeProgress() }));
vi.mock('@/src/server/database/mongo/models/UserCohortConfig', () => ({ UserCohortConfig: { updateOne: ({ userId }: { userId: string }) => { store.hidden.push(userId); return { exec: async () => {} }; } } }));
vi.mock('@/src/server/database/mongo/models/CohortManage', async () => { const { fakeModel } = await import('./fakeMongo'); return { CohortHistory: fakeModel(), CohortDraft: fakeModel(), CohortRequest: fakeModel() }; });
vi.mock('@/src/server/infrastructure/email/mailer', () => ({ isEmailConfigured: () => true, sendTransactionalEmail: async (mail: (typeof store.mails)[number]) => { store.mails.push(mail); return { sent: true, provider: 'resend' }; } }));

type Fake = ReturnType<typeof import('./fakeMongo').fakeModel>;
let lite: PGlite;
let prisma: typeof import('@/src/server/infrastructure/db/postgres/client').prisma;
let m: typeof import('..');
let people: typeof import('../people');
let ways: typeof import('../overview');
let db: { history: Fake; draft: Fake; request: Fake; progress: Fake };

const web = (userId: string): Actor => ({ userId, via: 'web' });
const claude = (userId: string, can: ('look' | 'edit' | 'people')[] = ['look', 'edit', 'people'], cohorts: string[] | null = null): Actor => ({ userId, via: 'claude', keyName: 'Laptop', can, cohorts });
const code = async (work: () => Promise<unknown>) => { try { await work(); return 'ok'; } catch (error) { return (error as { code?: string }).code ?? String(error); } };
const vector = (value: number) => DIMENSIONS.map(() => value);
const piece = (id: string, order = 0, more = {}) => ({ id, order, title: `Piece ${id}`, text: 'Some words to read here.', startSeconds: 0, endSeconds: 120, vector: vector(0.5), isStrictlyLinear: false, isKeyConcept: false, ...more });
const learned = (userId: string, lessonId: string, chunkId: string, daysAgo = 1, status = 'COMPLETED', cohortId = 'co') =>
  db.progress.create({ _id: `${userId}:${chunkId}`, userId, cohortId, lessonId, chunkId, status, lastWatchedAt: new Date(Date.now() - daysAgo * 86_400_000), ...(status === 'COMPLETED' && { completedAt: new Date(Date.now() - daysAgo * 86_400_000) }) });

beforeAll(async () => {
  lite = await openDatabase();
  ({ prisma } = await import('@/src/server/infrastructure/db/postgres/client'));
  m = await import('..');
  people = await import('../people');
  ways = await import('../overview');
  const models = await import('@/src/server/database/mongo/models/CohortManage');
  const { UserChunkProgress } = await import('@/src/server/database/mongo/models/UserChunkProgress');
  db = { history: models.CohortHistory, draft: models.CohortDraft, request: models.CohortRequest, progress: UserChunkProgress } as unknown as typeof db;
}, 60_000);
afterAll(async () => { await prisma.$disconnect(); await lite.close(); });

const ids = ['own', 'co1', 'co2', 'mod', 'mod2', 'lea', 'leo', 'out', 'gone', 'other'];
beforeEach(async () => {
  store.mails.length = store.hidden.length = 0;
  for (const model of Object.values(db)) model.rows.length = 0;
  ways.forgetWays('co');
  await prisma.cohort.deleteMany();
  await prisma.rateLimitBucket.deleteMany();
  await prisma.user.deleteMany();
  await prisma.user.createMany({ data: [...ids.map((id) => ({ id, name: `${id} Last`, username: id, email: `${id}@x.dev` })), { id: 'guest', name: 'Guest', username: 'guest-undone', email: 'guest@undone.com' }] });
  const member = (userId: string, role: 'EXPLORER' | 'MODERATOR' | 'CREATOR' = 'EXPLORER') => ({ userId, role });
  await prisma.cohort.create({
    data: {
      id: 'co', title: 'Bread', creatorId: 'own', isPublished: true, visibility: 'PRIVATE', creationSettings: { deliveryVersion: 1 }, community: { create: { channels: { create: { name: 'general' } } } },
      members: { create: [member('own', 'CREATOR'), member('co1', 'CREATOR'), member('co2', 'CREATOR'), member('mod', 'MODERATOR'), member('mod2', 'MODERATOR'), member('lea'), member('leo'), member('guest', 'MODERATOR')] },
      removals: { create: { userId: 'gone' } },
      seasons: { create: [
        { id: 's1', title: 'Flour', order: 0, lessons: { create: [
          { id: 'l1', title: 'Wheat', order: 0, lessonType: 'ARTICLE', isPublished: true, duration: 240, chunks: [piece('p1'), piece('p2', 1)] },
          { id: 'l2', title: 'Rye', order: 1, lessonType: 'ARTICLE', isPublished: true, duration: 120, chunks: [piece('p3')] },
        ] } },
        { id: 's2', title: 'Heat', order: 1, lessons: { create: [{ id: 'l3', title: 'Oven', order: 0, lessonType: 'ARTICLE', isPublished: true, duration: 120, chunks: [piece('p4')] }] } },
      ] },
    },
  });
  await prisma.cohort.create({ data: { id: 'elsewhere', title: 'Not yours', creatorId: 'other', isPublished: true, seasons: { create: { id: 'sx', title: 'X', order: 0, lessons: { create: { id: 'lx', title: 'Secret', order: 0, isPublished: true, chunks: [piece('px')] } } } } } });
});

describe('who may do what', () => {
  /** One of each kind, as cheap as it gets. */
  const tries: Record<string, (actor: Actor) => Promise<unknown>> = {
    look: (a) => m.readOverview(a, 'co'), people: (a) => m.listPeople(a, 'co'), lessons: (a) => m.readLessons(a, 'co'), scores: (a) => m.readScores(a, 'co'), history: (a) => m.listHistory(a, 'co'), settings: (a) => m.readSettings(a, 'co'),
    removed: (a) => m.listRemoved(a, 'co'), remove: (a) => m.removePeople(a, 'co', ['lea'], { dryRun: true }), allow: (a) => m.allowBack(a, 'co', ['gone'], { dryRun: true }),
    details: (a) => m.editDetails(a, 'co', { title: 'Better bread' }, { dryRun: true }), step: (a) => m.stepLessons(a, 'co', [{ do: 'hide-lesson', lessonId: 'l2' }], { dryRun: true }), score: (a) => m.editScores(a, 'co', [{ lessonId: 'l1', pieceId: 'p1', key: true }], { dryRun: true }),
    chat: (a) => m.setChat(a, 'co', false, { dryRun: true }), studio: (a) => m.readStudio(a, 'co'),
    invite: (a) => m.inviteByEmail(a, 'co', ['x@y.dev'], 'http://x', { dryRun: true }), invites: (a) => m.listInvites(a, 'co'), role: (a) => m.setRole(a, 'co', ['lea'], 'moderator', { dryRun: true }),
    export: (a) => m.exportPeople(a, 'co'), door: (a) => m.setDoor(a, 'co', 'everybody', { dryRun: true }), offline: (a) => m.setOnline(a, 'co', false, { dryRun: true }),
    comanager: (a) => m.setRole(a, 'co', ['lea'], 'co-manager', { dryRun: true }), archive: (a) => m.setArchived(a, 'co', true, { dryRun: true }), offer: (a) => m.offerCohort(a, 'co', 'co1'),
  };
  const all = Object.keys(tries);
  const moderator = ['look', 'people', 'lessons', 'scores', 'history', 'settings', 'removed', 'remove', 'allow'];
  const comanager = [...moderator, 'details', 'step', 'score', 'chat', 'studio', 'invite', 'invites', 'role', 'export', 'door', 'offline'];
  const outcome = async (actor: Actor) => Object.fromEntries(await Promise.all(all.map(async (name) => [name, await code(() => tries[name](actor))])));
  const expected = (yes: string[], no: string) => Object.fromEntries(all.map((name) => [name, yes.includes(name) ? 'ok' : no]));

  it('lets each role do its own and nothing above', async () => {
    expect(await outcome(web('mod'))).toEqual(expected(moderator, 'not_allowed'));
    expect(await outcome(web('co1'))).toEqual(expected(comanager, 'not_allowed'));
    expect(await outcome(web('own'))).toEqual(expected(all, ''));
  });
  it('shows a learner, a removed person, an outsider, another cohort’s creator, the shared guest and nobody at all the same closed door', async () => {
    for (const who of ['lea', 'gone', 'out', 'other', 'guest', '', 'nobody']) expect(await outcome(web(who)), who).toEqual(expected([], 'not_found'));
    expect(await code(() => m.readOverview(web('own'), 'made-up'))).toBe('not_found');
    expect(await code(() => m.readOverview(web('own'), 'elsewhere'))).toBe('not_found');
  });
  it('forgets somebody the moment they stop being a manager', async () => {
    await m.setRole(web('own'), 'co', ['co1'], 'learner');
    expect(await code(() => m.editDetails(web('co1'), 'co', { title: 'Mine now' }))).toBe('not_found');
    await m.removePeople(web('own'), 'co', ['mod']);
    expect(await code(() => m.listPeople(web('mod'), 'co'))).toBe('not_found');
  });
  it('gives a key no more than it was made for, and never more than its person may', async () => {
    const key = await outcome(claude('own'));
    for (const name of ['door', 'offline', 'export', 'comanager', 'archive', 'offer']) expect(key[name], name).toBe('not_allowed');
    for (const name of [...moderator, 'details', 'step', 'score', 'chat', 'studio', 'invite', 'invites', 'role']) expect(key[name], name).toBe('ok');
    const looks = await outcome(claude('own', ['look']));
    expect(Object.keys(looks).filter((name) => looks[name] === 'ok')).toEqual(['look', 'people', 'lessons', 'scores', 'history', 'settings']);
    expect((await outcome(claude('mod'))).details).toBe('not_allowed');
    expect(await outcome(claude('own', ['look', 'edit', 'people'], ['elsewhere']))).toEqual(expected([], 'not_found'));
    expect(await outcome(claude('lea'))).toEqual(expected([], 'not_found'));
  });
  it('never lets ids of another cohort in through its own', async () => {
    expect(await code(() => m.editScores(web('own'), 'co', [{ lessonId: 'lx', pieceId: 'px', key: true }]))).toBe('not_found');
    expect(await code(() => m.readLesson(web('own'), 'co', 'lx'))).toBe('not_found');
    expect(await code(() => m.stepLessons(web('own'), 'co', [{ do: 'edit-lesson', lessonId: 'lx', title: 'Taken' }]))).toBe('invalid');
    expect(await code(() => m.stepLessons(web('own'), 'co', [{ do: 'move-lesson', lessonId: 'l1', seasonId: 'sx' }]))).toBe('invalid');
    await prisma.cohortInvitation.create({ data: { id: 'theirs', cohortId: 'elsewhere', inviterId: 'other', email: 'a@b.dev', tokenHash: 'h', expiresAt: new Date(Date.now() + 1e6) } });
    expect(await code(() => m.revokeInvite(web('own'), 'co', 'theirs'))).toBe('not_found');
    expect(await code(() => m.resendInvite(web('own'), 'co', 'theirs', 'http://x'))).toBe('not_found');
    await m.editDetails(web('own'), 'co', { title: 'Better bread' });
    await prisma.cohort.update({ where: { id: 'elsewhere' }, data: { members: { create: { userId: 'own', role: 'CREATOR' } } } });
    expect(await code(() => m.undoChange(web('own'), 'elsewhere', db.history.rows[0]._id as string))).toBe('not_found');
  });
  it('lists only the cohorts somebody runs', async () => {
    const list = async (actor: Actor) => (await m.listMine(actor)).map((cohort) => `${cohort.id}:${cohort.role}`);
    expect([await list(web('own')), await list(web('mod')), await list(web('lea')), await list(web('guest')), await list(claude('own', ['look'], []))]).toEqual([['co:owner'], ['co:moderator'], [], [], []]);
  });
  it('says something waits only to whoever may decide it', async () => {
    const waits = async () => Promise.all(['own', 'co1', 'mod'].map(async (who) => (await m.listMine(web(who)))[0].waiting));
    const one = 'Your AI is waiting for your yes on 1 thing';
    const ask = (kind: string) => db.request.create({ _id: kind, cohortId: 'co', kind, data: {}, by: 'own', key: 'Laptop', forUser: null, at: new Date(), until: new Date(Date.now() + 60_000), state: 'open' });
    await ask('archive');
    expect(await waits()).toEqual([one, null, null]);
    db.request.rows.length = 0;
    await ask('remove-people');
    expect(await waits()).toEqual([one, one, one]);
  });
  it('counts somebody who learns in two cohorts once', async () => {
    await prisma.cohort.create({ data: { id: 'two', title: 'Cake', creatorId: 'own', isPublished: true, visibility: 'PUBLIC', members: { create: [{ userId: 'lea' }] } } });
    for (const cohortId of ['co', 'two']) await learned('lea', 'x', `p-${cohortId}`, 1, 'COMPLETED', cohortId);
    expect((await m.readMine(web('own'))).learning).toBe(1);
  });
  it('asks for the first people only while nobody can come in', async () => {
    await prisma.cohort.create({ data: { id: 'new', title: 'New', creatorId: 'out', isPublished: true, visibility: 'PRIVATE', seasons: { create: { title: 'S', order: 1, lessons: { create: { title: 'L', order: 1, isPublished: true } } } } } });
    const waits = async () => (await m.listMine(web('out')))[0].waiting;
    expect(await waits()).toBe('Invite the first people');
    await prisma.cohort.update({ where: { id: 'new' }, data: { inviteCode: 'abc', visibility: 'INVITE_ONLY' } });
    expect(await waits()).toBeNull();
  });
});

describe('details', () => {
  it('saves, writes history, and takes back', async () => {
    const { seen } = await m.readDetails(web('co1'), 'co');
    const { changeId } = await m.editDetails(web('co1'), 'co', { title: 'Good bread', tags: ['Dough', 'dough', ''], subtitle: '' }, { seen });
    expect(await prisma.cohort.findUnique({ where: { id: 'co' }, select: { title: true, tags: true } })).toEqual({ title: 'Good bread', tags: ['Dough'] });
    expect((await m.listHistory(web('mod'), 'co')).lines).toMatchObject([{ what: 'changed the title and the search words', via: 'web', undo: 'no', by: { id: 'co1' } }]);
    await m.undoChange(web('own'), 'co', changeId!);
    expect((await m.readDetails(web('own'), 'co')).details).toMatchObject({ title: 'Bread', tags: [] });
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('stale');
  });
  it('refuses a stale editor, a wrong value and an undo under a newer change', async () => {
    const { seen } = await m.readDetails(web('own'), 'co');
    const { changeId } = await m.editDetails(web('co1'), 'co', { title: 'First' }, { seen });
    expect(await code(() => m.editDetails(web('own'), 'co', { title: 'Second' }, { seen }))).toBe('stale');
    await m.editDetails(web('own'), 'co', { title: 'Second' });
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('stale');
    for (const patch of [{ title: 'ab' }, { coverImage: 'javascript:alert(1)' }, { coverImage: 'https://x.dev/a" onerror="x' }, { creatorId: 'co1' }, { isPublished: false }, { difficulty: 'HARD' }]) expect(await code(() => m.editDetails(web('own'), 'co', patch)), JSON.stringify(patch)).toBe('invalid');
  });
  it('shows a dry run and changes nothing', async () => {
    expect((await m.editDetails(claude('own'), 'co', { title: 'Tried' }, { dryRun: true }))).toMatchObject({ changeId: null, result: { before: { title: 'Bread' }, after: { title: 'Tried' } } });
    expect([await prisma.cohort.count({ where: { title: 'Bread' } }), db.history.rows.length]).toEqual([1, 0]);
  });
});

describe('lessons', () => {
  const live = async () => (await prisma.season.findMany({ where: { cohortId: 'co' }, orderBy: { order: 'asc' }, select: { title: true, lessons: { orderBy: { order: 'asc' }, select: { title: true, isPublished: true } } } })).map((season) => `${season.title}: ${season.lessons.map((lesson) => (lesson.isPublished ? lesson.title : `(${lesson.title})`)).join(', ')}`);
  const step = (steps: unknown[], revision?: number, who = 'own') => m.stepLessons(web(who), 'co', steps, { revision });

  it('keeps steps in a draft until somebody publishes them, and keeps every id', async () => {
    await learned('lea', 'l1', 'p1');
    const { revision, ids: made } = await step([
      { do: 'edit-lesson', lessonId: 'l1', title: 'All about wheat' }, { do: 'move-lesson', lessonId: 'l2', seasonId: 's2', at: 0 }, { do: 'hide-lesson', lessonId: 'l3' }, { do: 'add-season', title: 'Salt', at: 0, id: 'salt' },
      { do: 'add-reading', seasonId: 'salt', title: 'Sea salt', text: 'Salt comes from the sea and it makes dough strong.' }, { do: 'edit-piece', lessonId: 'l1', pieceId: 'p2', text: 'New words about wheat.' },
    ]);
    expect(await live()).toEqual(['Flour: Wheat, Rye', 'Heat: Oven']);
    const page = await m.readLessons(web('own'), 'co');
    expect(page.draft?.changes.map((change) => change.kind).sort()).toEqual(['added', 'added', 'hidden', 'moved', 'renamed', 'rewritten']);
    expect(page.used).toEqual(['l1']);
    // Moderators see what is live, not what is being prepared.
    expect((await m.readLessons(web('mod'), 'co')).draft).toBeNull();
    const { changeId } = await m.publishLessons(web('own'), 'co', { revision, tell: true });
    expect(await live()).toEqual(['Salt: Sea salt', 'Flour: All about wheat', 'Heat: Rye, (Oven)']);
    expect((await prisma.message.findMany({ select: { content: true } }))[0].content).toBe('New in Bread: “Sea salt”');
    const wheat = await prisma.lesson.findUniqueOrThrow({ where: { id: 'l1' } });
    expect((wheat.chunks as { id: string; text: string }[]).map(({ id, text }) => [id, text])).toEqual([['p1', 'Some words to read here.'], ['p2', 'New words about wheat.']]);
    expect(db.draft.rows).toHaveLength(0);
    // Somebody starts the new lesson: taking the publish back hides it instead of throwing their work away.
    await learned('leo', made.find((id) => id.startsWith('l_'))!, 'x');
    await m.undoChange(web('own'), 'co', changeId!);
    expect(await live()).toEqual(['Flour: Wheat, Rye', 'Heat: Oven', 'Salt: (Sea salt)']);
    expect(((await prisma.lesson.findUniqueOrThrow({ where: { id: 'l1' } })).chunks as { text: string }[])[1].text).toBe('Some words to read here.');
  });
  it('deletes only what nobody learned from, and brings it back whole', async () => {
    await learned('lea', 'l1', 'p1', 1, 'IN_PROGRESS');
    expect(await code(() => step([{ do: 'delete-lesson', lessonId: 'l1' }]))).toBe('invalid');
    expect(await code(() => step([{ do: 'remove-season', seasonId: 's1' }]))).toBe('invalid');
    const { revision } = await step([{ do: 'remove-season', seasonId: 's2' }]);
    const { changeId } = await m.publishLessons(web('co1'), 'co', { revision });
    expect(await live()).toEqual(['Flour: Wheat, Rye']);
    await m.undoChange(web('own'), 'co', changeId!);
    expect(await live()).toEqual(['Flour: Wheat, Rye', 'Heat: Oven']);
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: 'l3' } })).chunks).toEqual([piece('p4')]);
  });
  it('refuses to delete a lesson somebody opened while the draft waited', async () => {
    const { revision } = await step([{ do: 'delete-lesson', lessonId: 'l3' }]);
    await learned('lea', 'l3', 'p4');
    expect(await code(() => m.publishLessons(web('own'), 'co', { revision }))).toBe('stale');
    expect(await prisma.lesson.count({ where: { id: 'l3' } })).toBe(1);
  });
  it('notices two people, a stale look, and an empty cohort', async () => {
    const first = await step([{ do: 'hide-lesson', lessonId: 'l2' }]);
    expect(await code(() => step([{ do: 'hide-lesson', lessonId: 'l3' }], 0, 'co1'))).toBe('stale');
    const { revision } = await step([{ do: 'hide-lesson', lessonId: 'l3' }], first.revision, 'co1');
    expect(await code(() => m.publishLessons(web('own'), 'co', { revision: first.revision }))).toBe('stale');
    const last = await step([{ do: 'hide-lesson', lessonId: 'l1' }], revision);
    expect(await code(() => m.publishLessons(web('own'), 'co', { revision: last.revision }))).toBe('invalid');
    await prisma.lesson.update({ where: { id: 'l1' }, data: { title: 'Changed elsewhere' } });
    expect(await code(() => m.publishLessons(web('own'), 'co', { revision: last.revision }))).toBe('stale');
    expect((await m.readLessons(web('own'), 'co')).draft?.stale).toBe(true);
    await m.dropDraft(web('own'), 'co');
    expect((await m.readLessons(web('own'), 'co')).draft).toBeNull();
  });
  it('never takes a new draft for one that was thrown away', async () => {
    const { revision } = await step([{ do: 'hide-lesson', lessonId: 'l2' }]);
    expect(await code(() => m.dropDraft(web('own'), 'co', revision - 1))).toBe('stale');
    await m.dropDraft(web('co1'), 'co', revision);
    await new Promise((done) => { setTimeout(done, 5); });
    await step([{ do: 'hide-lesson', lessonId: 'l3' }], 0, 'co1');
    expect(await code(() => m.publishLessons(web('own'), 'co', { revision }))).toBe('stale');
  });
  it('makes season ids itself, so one used elsewhere stands in nobody’s way', async () => {
    const { revision } = await step([{ do: 'add-season', title: 'Again', id: 'sx' }, { do: 'add-reading', seasonId: 'sx', title: 'Yeast', text: 'Yeast is alive and it makes the dough rise.' }]);
    await m.publishLessons(web('own'), 'co', { revision });
    expect(await live()).toEqual(['Flour: Wheat, Rye', 'Heat: Oven', 'Again: Yeast']);
    expect((await prisma.season.findUniqueOrThrow({ where: { id: 'sx' } })).cohortId).toBe('elsewhere');
  });
  it('does not take back a publish over newer work on its pieces', async () => {
    const { revision, ids: made } = await step([{ do: 'add-reading', seasonId: 's1', title: 'Yeast', text: 'Yeast is alive and it makes the dough rise.' }]);
    const { changeId } = await m.publishLessons(web('own'), 'co', { revision });
    const { changeId: scoring } = await m.editScores(web('own'), 'co', [{ lessonId: made[0], pieceId: `${made[0]}_p1`, rating: 5 }]);
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('stale');
    await m.undoChange(web('own'), 'co', scoring!);
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('ok');
  });
  it('is never published by Claude, only prepared', async () => {
    const { revision } = await m.stepLessons(claude('own'), 'co', [{ do: 'hide-lesson', lessonId: 'l2' }]);
    expect(await code(() => m.publishLessons(claude('own'), 'co', { revision }))).toBe('not_allowed');
    const { id } = await m.askPerson(claude('own'), 'co', 'publish-lessons', { note: 'Rye is off topic' });
    expect(await m.listRequests(web('co1'), 'co')).toMatchObject([{ kind: 'publish-lessons', key: 'Laptop', note: 'Rye is off topic' }]);
    expect(await m.listRequests(web('mod'), 'co')).toEqual([]);
    expect(await code(() => m.decide(web('mod'), 'co', id, true))).toBe('not_found');
    expect(await code(() => m.decide(claude('own'), 'co', id, true))).toBe('not_allowed');
    await m.decide(web('co1'), 'co', id, true);
    expect(await live()).toEqual(['Flour: Wheat, (Rye)', 'Heat: Oven']);
    expect(await code(() => m.decide(web('co1'), 'co', id, true))).toBe('not_found');
  });
  it('takes a YouTube address and nothing that only looks like one', async () => {
    const add = (url: string) => code(() => m.stepLessons(web('own'), 'co', [{ do: 'add-video', seasonId: 's1', title: 'V', url, start: 5, end: 65 }], { dryRun: true }));
    expect([await add('https://youtu.be/aircAruvnKk?t=3'), await add('https://www.youtube.com/watch?list=x&v=aircAruvnKk'), await add('https://evil.dev/watch?v=aircAruvnKk'), await add('javascript:youtu.be/aircAruvnKk')]).toEqual(['ok', 'ok', 'invalid', 'invalid']);
  });
});

describe('scores', () => {
  const read = async (id = 'p1') => (await m.readScores(web('own'), 'co')).lessons.flatMap((lesson) => lesson.pieces).find((item) => item.id === id)!;
  it('keeps the automatic values beside the new ones, and goes back to them', async () => {
    const { mark } = await read();
    const { changeId, result } = await m.editScores(claude('co1', ['look', 'edit']), 'co', [{ lessonId: 'l1', pieceId: 'p1', scores: { rigor_formality: 0.9 }, rating: 5, key: true, summary: 'Why wheat rises', mark }]);
    expect(result.changed[0].what).toEqual(['Precision 50 → 90', 'Summary', 'Rating 5', 'Key idea']);
    expect(await read()).toMatchObject({ rating: 5, key: true, scores: { rigor_formality: 0.9, cognitive_load: 0.5 }, auto: { rating: null, key: false, scores: { rigor_formality: 0.5 } } });
    expect(((await prisma.lesson.findUniqueOrThrow({ where: { id: 'l1' } })).chunks as { vector: number[]; rating: number; text: string }[])[0]).toMatchObject({ text: 'Some words to read here.', rating: 5, isKeyConcept: true, vector: DIMENSIONS.map((key) => (key === 'rigor_formality' ? 0.9 : 0.5)) });
    expect((await m.listHistory(web('own'), 'co', { via: 'claude' })).lines).toMatchObject([{ via: 'claude', key: 'Laptop', undo: 'can' }]);
    expect(await code(() => m.editScores(web('own'), 'co', [{ lessonId: 'l1', pieceId: 'p1', key: false, mark }]))).toBe('stale');
    await m.editScores(web('own'), 'co', [{ lessonId: 'l1', pieceId: 'p1', reset: true }]);
    expect(await read()).toMatchObject({ rating: null, key: false, auto: null, mark });
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('stale');
  });
  it('changes many at once, all or none, and undoes them together', async () => {
    const edits = ['p1', 'p2'].map((pieceId) => ({ lessonId: 'l1', pieceId, rating: 4 }));
    expect(await code(() => m.editScores(web('own'), 'co', [...edits, { lessonId: 'l2', pieceId: 'nope', rating: 1 }]))).toBe('not_found');
    expect((await read()).rating).toBeNull();
    const { changeId } = await m.editScores(web('own'), 'co', edits);
    expect((await m.readScores(web('own'), 'co')).changed).toBe(2);
    await m.editScores(web('own'), 'co', [{ lessonId: 'l1', pieceId: 'p2', rating: 1 }]);
    await m.undoChange(web('own'), 'co', changeId!);
    expect([(await read('p1')).rating, (await read('p2')).rating]).toEqual([null, 1]);
  });
  it('refuses numbers that would break the feed', async () => {
    for (const bad of [{ scores: { rigor_formality: 1.2 } }, { scores: { rigor_formality: Number.NaN } }, { scores: { made_up: 0.5 } }, { rating: 9 }, { vector: vector(1) }]) expect(await code(() => m.editScores(web('own'), 'co', [{ lessonId: 'l1', pieceId: 'p1', ...bad }])), JSON.stringify(bad)).toBe('invalid');
    expect(await code(() => m.editScores(web('own'), 'co', Array.from({ length: 201 }, () => ({ lessonId: 'l1', pieceId: 'p1' }))))).toBe('invalid');
  });
  it('does not make a waiting lesson draft stale', async () => {
    const { revision } = await m.stepLessons(web('own'), 'co', [{ do: 'hide-lesson', lessonId: 'l2' }]);
    await m.editScores(web('own'), 'co', [{ lessonId: 'l1', pieceId: 'p1', rating: 5 }]);
    expect(await code(() => m.publishLessons(web('own'), 'co', { revision }))).toBe('ok');
    expect((await read()).rating).toBe(5);
  });
});

describe('people', () => {
  it('shows progress but never an address, and keeps private days private', async () => {
    for (const id of ['p1', 'p2']) await learned('lea', 'l1', id);
    await learned('leo', 'l1', 'p1');
    await prisma.socialProfile.create({ data: { userId: 'leo', friendCode: 'x', privacy: { days: 'me' } } });
    const page = await m.listPeople(web('mod'), 'co', { group: 'learners' });
    expect(Object.fromEntries(page.people.map((person) => [person.id, [person.done, person.state, person.mine]]))).toEqual({ lea: [50, 'learning', true], leo: [25, null, true] });
    expect(JSON.stringify(page)).not.toContain('@x.dev');
    expect((await m.listPeople(web('mod'), 'co', { state: 'learning' })).people.map((person) => person.id)).toEqual(['lea']);
    expect((await m.listPeople(web('mod'), 'co', { q: 'le' })).matching).toBe(2);
    expect(await m.exportPeople(web('own'), 'co')).not.toContain('@');
  });
  it('pages through many people without losing or repeating one', async () => {
    await prisma.user.createMany({ data: Array.from({ length: 130 }, (_, index) => ({ id: `u${index}`, name: `=U${index}` })) });
    const joinedAt = new Date('2026-01-01');
    await prisma.cohortMember.createMany({ data: Array.from({ length: 130 }, (_, index) => ({ cohortId: 'co', userId: `u${index}`, joinedAt })) });
    const seen: string[] = [];
    let cursor: string | undefined;
    do { const page = await m.listPeople(web('own'), 'co', { cursor }); seen.push(...page.people.map((person) => person.id)); cursor = page.next ?? undefined; } while (cursor);
    expect([seen.length, new Set(seen).size]).toEqual([138, 138]);
    expect(await m.exportPeople(web('own'), 'co')).toContain(`"'=U1"`);
  });
  it('removes for good until let back, and undo puts them where they were', async () => {
    expect([await code(() => m.removePeople(web('mod'), 'co', ['mod2'])), await code(() => m.removePeople(web('mod'), 'co', ['mod'])), await code(() => m.removePeople(web('co1'), 'co', ['co2'])), await code(() => m.removePeople(web('co1'), 'co', ['own'])), await code(() => m.removePeople(web('own'), 'co', ['lea', 'out']))]).toEqual(['not_allowed', 'not_allowed', 'not_allowed', 'not_allowed', 'not_found']);
    const { changeId } = await m.removePeople(web('own'), 'co', ['mod2', 'lea']);
    const { turnedAway } = await import('@/src/server/infrastructure/db/postgres/repositories/cohortDoor.repo');
    expect(await turnedAway(prisma, 'co', 'lea')).toBe(true);
    // A moderator can't bring back another moderator.
    expect(await code(() => m.undoChange(web('mod'), 'co', changeId!))).toBe('not_allowed');
    await m.undoChange(web('co1'), 'co', changeId!);
    expect((await m.listPeople(web('own'), 'co', { group: 'team' })).people.map((person) => person.id)).toContain('mod2');
    await m.removePeople(web('mod'), 'co', ['lea']);
    await m.allowBack(web('mod'), 'co', ['lea']);
    expect([await turnedAway(prisma, 'co', 'lea'), (await m.listRemoved(web('mod'), 'co')).map((person) => person.id)]).toEqual([false, ['gone']]);
  });
  it('takes back that one removal, never a later one or somebody’s own leaving', async () => {
    const { changeId } = await m.removePeople(web('own'), 'co', ['lea']);
    await m.allowBack(web('own'), 'co', ['lea']);
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('stale');
    await prisma.cohortMember.create({ data: { cohortId: 'co', userId: 'lea' } });
    await new Promise((done) => { setTimeout(done, 5); });
    await m.removePeople(web('own'), 'co', ['lea']);
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('stale');
    expect(await prisma.cohortMember.count({ where: { cohortId: 'co', userId: 'lea' } })).toBe(0);
  });
  it('keeps co-managers out of Claude’s hands, going and coming back', async () => {
    expect(await code(() => m.removePeople(claude('own'), 'co', ['co1']))).toBe('not_allowed');
    const { changeId } = await m.removePeople(web('own'), 'co', ['co1']);
    expect(await code(() => m.undoChange(claude('own'), 'co', changeId!))).toBe('not_allowed');
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('ok');
  });
  it('lets only the owner touch co-managers, and nobody touch the owner or themselves', async () => {
    expect([await code(() => m.setRole(web('co1'), 'co', ['co2'], 'learner')), await code(() => m.setRole(web('co1'), 'co', ['own'], 'learner')), await code(() => m.setRole(web('co1'), 'co', ['co1'], 'moderator')), await code(() => m.setRole(web('co1'), 'co', ['lea'], 'co-manager')), await code(() => m.setRole(web('own'), 'co', ['own'], 'learner')), await code(() => m.setRole(claude('own'), 'co', ['co1'], 'learner')), await code(() => m.setRole(web('own'), 'co', ['lea'], 'owner' as never))])
      .toEqual(['not_allowed', 'not_allowed', 'not_allowed', 'not_allowed', 'not_allowed', 'not_allowed', 'invalid']);
    const { changeId } = await m.setRole(web('own'), 'co', ['lea'], 'co-manager');
    expect(await code(() => m.undoChange(web('co1'), 'co', changeId!))).toBe('not_allowed');
    await m.undoChange(web('own'), 'co', changeId!);
    expect(await code(() => m.readOverview(web('lea'), 'co'))).toBe('not_found');
  });
  it('lets Claude remove five in an hour, and no more', async () => {
    await prisma.user.createMany({ data: Array.from({ length: 7 }, (_, index) => ({ id: `u${index}` })) });
    await prisma.cohortMember.createMany({ data: Array.from({ length: 7 }, (_, index) => ({ cohortId: 'co', userId: `u${index}` })) });
    expect(await code(() => m.removePeople(claude('own'), 'co', ['u0', 'u1', 'u2', 'u3', 'u4', 'u5']))).toBe('not_allowed');
    expect(await code(() => m.removePeople(claude('own'), 'co', ['u0', 'u1', 'u2']))).toBe('ok');
    expect(await code(() => m.removePeople(claude('own'), 'co', ['u3', 'u4', 'u5']))).toBe('not_allowed');
    const { id } = await m.askPerson(claude('own'), 'co', 'remove-people', { userIds: ['u3', 'u4', 'u5', 'u6'] });
    await m.decide(web('mod'), 'co', id, true);
    expect(await prisma.cohortMember.count({ where: { cohortId: 'co', userId: { startsWith: 'u' } } })).toBe(0);
  });
});

describe('invites by email', () => {
  const tokenOf = (index = 0) => /invite\/(\S+)/.exec(store.mails[index].text)![1];
  it('sends a link for one person, renews and ends it', async () => {
    const { invites } = await m.inviteByEmail(web('co1'), 'co', ['New@Person.dev', 'lea@x.dev'], 'http://site');
    expect(invites).toMatchObject([{ email: 'new@person.dev', sent: true }]);
    const first = tokenOf();
    expect(await people.cohortOfInvite(first)).toBe('co');
    await m.resendInvite(web('co1'), 'co', invites[0].id, 'http://site');
    expect([await people.cohortOfInvite(first), await people.cohortOfInvite(tokenOf(1))]).toEqual([null, 'co']);
    expect(await people.useInvite(tokenOf(1), 'elsewhere', 'out')).toBeNull();
    const both = await Promise.all(['out', 'other'].map((userId) => people.useInvite(tokenOf(1), 'co', userId)));
    expect(both.filter(Boolean)).toEqual([{ inviterId: 'co1' }]);
    expect(await m.listInvites(web('own'), 'co')).toMatchObject([{ email: 'new@person.dev', state: 'joined' }]);
  });
  it('ends with the door, with an undo, and while offline', async () => {
    const { changeId } = await m.inviteByEmail(claude('own'), 'co', ['a@b.dev'], 'http://site');
    expect((await m.listInvites(claude('own'), 'co'))[0].email).toBe('a…@b.dev');
    await m.setOnline(web('own'), 'co', false);
    expect(await people.cohortOfInvite(tokenOf())).toBeNull();
    await m.setOnline(web('own'), 'co', true);
    expect(await people.cohortOfInvite(tokenOf())).toBe('co');
    await m.undoChange(claude('own'), 'co', changeId!);
    expect(await people.cohortOfInvite(tokenOf())).toBeNull();
    await m.inviteByEmail(web('own'), 'co', ['c@d.dev'], 'http://site');
    await m.setDoor(web('own'), 'co', 'nobody');
    expect(await people.cohortOfInvite(tokenOf(1))).toBeNull();
  });
  it('puts no markup of a title or name into a mail', async () => {
    await prisma.cohort.update({ where: { id: 'co' }, data: { title: '<img src=x>\nBcc: all@x.dev' } });
    await m.inviteByEmail(web('own'), 'co', ['a@b.dev'], 'http://site');
    expect(store.mails[0].html).not.toContain('<img');
    expect(store.mails[0].subject).not.toContain('\n');
  });
});

describe('doors, archive, handing over, deleting', () => {
  it('opens and closes, and takes it back', async () => {
    await m.setDoor(web('co1'), 'co', 'invited');
    const link = (await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).inviteCode;
    const { changeId } = await m.setDoor(web('co1'), 'co', 'everybody');
    expect((await m.readSettings(web('own'), 'co')).door).toBe('everybody');
    await m.undoChange(web('co1'), 'co', changeId!);
    expect(await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).toMatchObject({ visibility: 'INVITE_ONLY', inviteCode: link });
  });
  it('keeps private sources out of public cohorts', async () => {
    await prisma.lesson.update({ where: { id: 'l2' }, data: { chunks: [piece('p3', 0, { restricted: true })] } });
    expect(await code(() => m.setDoor(web('own'), 'co', 'everybody'))).toBe('invalid');
    await prisma.lesson.update({ where: { id: 'l2' }, data: { isPublished: false } });
    expect(await code(() => m.setDoor(web('own'), 'co', 'everybody'))).toBe('ok');
    const { revision } = await m.stepLessons(web('own'), 'co', [{ do: 'show-lesson', lessonId: 'l2' }]);
    expect(await code(() => m.publishLessons(web('own'), 'co', { revision }))).toBe('invalid');
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: 'l2' } })).isPublished).toBe(false);
  });
  it('does not bring a private source into a public cohort by an undo', async () => {
    await prisma.lesson.update({ where: { id: 'l2' }, data: { chunks: [piece('p3', 0, { restricted: true })] } });
    const { revision } = await m.stepLessons(web('own'), 'co', [{ do: 'hide-lesson', lessonId: 'l2' }]);
    const { changeId } = await m.publishLessons(web('own'), 'co', { revision });
    await m.setDoor(web('own'), 'co', 'everybody');
    expect(await code(() => m.undoChange(web('own'), 'co', changeId!))).toBe('invalid');
  });
  it('hands over with a yes from a co-manager only', async () => {
    expect(await code(() => m.offerCohort(web('own'), 'co', 'lea'))).toBe('invalid');
    const { id } = await m.offerCohort(web('own'), 'co', 'co1');
    expect(await m.listRequests(web('co2'), 'co')).toEqual([]);
    expect(await code(() => m.decide(web('co2'), 'co', id, true))).toBe('not_found');
    expect(await code(() => m.decide(web('own'), 'co', id, true))).toBe('not_found');
    await m.decide(web('co1'), 'co', id, true);
    expect([(await m.readOverview(web('co1'), 'co')).role, (await m.readOverview(web('own'), 'co')).role]).toEqual(['owner', 'co-manager']);
  });
  it('lets an offer lapse when the person is no co-manager any more', async () => {
    const { id } = await m.offerCohort(web('own'), 'co', 'co1');
    await m.setRole(web('own'), 'co', ['co1'], 'moderator');
    expect(await code(() => m.decide(web('co1'), 'co', id, true))).not.toBe('ok');
    expect((await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).creatorId).toBe('own');
  });
  it('deletes only from the archive with the title typed', async () => {
    expect(await code(() => m.deleteCohort(web('own'), 'co', 'Bread'))).toBe('invalid');
    await m.setArchived(web('own'), 'co', true);
    expect(await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).toMatchObject({ isPublished: false });
    expect([await code(() => m.setOnline(web('own'), 'co', true)), await code(() => m.deleteCohort(web('own'), 'co', 'bred')), await code(() => m.deleteCohort(web('co1'), 'co', 'Bread')), await code(() => m.deleteCohort(claude('own'), 'co', 'Bread'))]).toEqual(['invalid', 'invalid', 'not_allowed', 'not_allowed']);
    await m.setArchived(web('own'), 'co', false);
    expect(await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).toMatchObject({ isPublished: true });
    await m.setArchived(web('own'), 'co', true);
    await m.deleteCohort(web('own'), 'co', 'Bread');
    expect([await prisma.cohort.count(), db.history.rows.length]).toEqual([1, 0]);
  });
});

describe('numbers', () => {
  it('counts learners only, and finds where people stop', async () => {
    for (const [lesson, id] of [['l1', 'p1'], ['l1', 'p2'], ['l2', 'p3'], ['l3', 'p4']]) await learned('lea', lesson, id);
    await learned('leo', 'l1', 'p1', 20);
    await learned('own', 'l1', 'p1');
    const { numbers, next } = await m.readOverview(web('own'), 'co');
    expect(numbers).toMatchObject({ joined: 2, joinedWeek: 2, learning: 1, started: 2, finished: 1 });
    expect(numbers.lessons.map((lesson) => lesson.stopped)).toEqual([1, 0, 0]);
    expect(next.map((step) => step.key)).toEqual(['about']);
    expect([numbers.states, numbers.weeks]).toEqual([{ new: 0, learning: 0, quiet: 1, finished: 1, private: 0 }, [0, 0, 0, 0, 0, 1, 0, 1]]);
  });
  it('counts apart whoever keeps their days to themselves, as the list of people does', async () => {
    await prisma.socialProfile.create({ data: { userId: 'leo', friendCode: 'leo-code', privacy: { days: 'me' } } });
    await learned('leo', 'l1', 'p1', 2);
    const { numbers } = await m.readOverview(web('own'), 'co');
    expect(numbers.states).toEqual({ new: 1, learning: 0, quiet: 0, finished: 0, private: 1 });
    expect((await m.listPeople(web('own'), 'co', { state: 'learning' })).matching).toBe(0);
  });
  it('does not say people stopped where the lessons ended before one was added', async () => {
    await prisma.lesson.updateMany({ where: { id: { in: ['l1', 'l2'] } }, data: { createdAt: new Date(Date.now() - 90 * 86_400_000) } });
    for (const [lesson, id] of [['l1', 'p1'], ['l1', 'p2'], ['l2', 'p3']]) await learned('lea', lesson, id, 20);
    expect((await m.readOverview(web('own'), 'co')).numbers.lessons.map((lesson) => lesson.stopped)).toEqual([0, 0, 0]);
  });
});
it('holds the outline together', async () => { expect(lessonsOf((await m.readLessons(web('own'), 'co')).outline)).toHaveLength(3); });

describe('through Claude', () => {
  type Can = ('look' | 'edit' | 'people')[];
  const call = async (userId: string, name: string, args: unknown = {}, can: Can | null = ['look', 'edit', 'people'], cohorts: string[] | null = null) => {
    const { runLiveTool } = await import('../mcp');
    return runLiveTool({ userId, keyName: 'Laptop', access: can && { can, cohorts } }, name as Parameters<typeof runLiveTool>[1], args, 'https://undone.test') as Promise<{ ok: boolean; result: Record<string, never>; error: string; code: string }>;
  };
  const args: Record<string, object> = {
    list_my_cohorts: {}, get_live_cohort: { cohortId: 'co' }, get_cohort_stats: { cohortId: 'co' }, read_teaching_scores: { cohortId: 'co' }, get_cohort_history: { cohortId: 'co' }, list_cohort_people: { cohortId: 'co' },
    edit_cohort_details: { cohortId: 'co', changes: { title: 'Rolls' } }, edit_cohort_lessons: { cohortId: 'co', steps: [{ do: 'edit-lesson', lessonId: 'l1', title: 'Spelt' }] }, score_cohort_pieces: { cohortId: 'co', edits: [{ lessonId: 'l1', pieceId: 'p1', rating: 5 }] },
    undo_cohort_change: { cohortId: 'co', changeId: 'none' }, manage_cohort_people: { cohortId: 'co', action: 'set_role', people: ['lea'], role: 'moderator' }, manage_cohort_events: { cohortId: 'co', action: 'plan', startsAt: new Date(Date.now() + 3_600_000).toISOString() },
    ask_owner_to_confirm: { cohortId: 'co', what: 'archive' },
  };

  it('has a way to run every tool it lists, and lists every one it can run', async () => {
    const { LIVE_COHORT_NEEDS, LIVE_COHORT_TOOLS } = await import('@undone/notes-mcp');
    const { isLiveTool } = await import('../mcp');
    expect(Object.keys(args).sort()).toEqual(Object.keys(LIVE_COHORT_NEEDS).sort());
    expect(LIVE_COHORT_TOOLS.every((tool) => isLiveTool(tool.name))).toBe(true);
    expect([isLiveTool('constructor'), isLiveTool('delete_cohort')]).toEqual([false, false]);
  });
  it('opens nothing with an old key, for outsiders, removed people, learners, other cohorts’ managers or guessed ids', async () => {
    for (const [name, input] of Object.entries(args)) {
      expect((await call('own', name, input, null)).code, name).toBe('not_allowed');
      if (name === 'list_my_cohorts') continue;
      for (const who of ['out', 'gone', 'lea', 'other']) expect((await call(who, name, input)).ok, `${name} as ${who}`).toBe(false);
      expect((await call('own', name, { ...input, cohortId: 'nope' })).ok, name).toBe(false);
      expect((await call('own', name, input, ['look', 'edit', 'people'], ['elsewhere'])).ok, name).toBe(false);
    }
    expect((await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).title).toBe('Bread');
    expect(db.history.rows).toHaveLength(0);
  });
  it('holds a key to what it was made for', async () => {
    const { LIVE_COHORT_NEEDS } = await import('@undone/notes-mcp');
    for (const [name, need] of Object.entries(LIVE_COHORT_NEEDS)) {
      if (need === 'look' || name === 'undo_cohort_change') continue;
      expect((await call('own', name, args[name], need === 'edit' ? ['look', 'people'] : ['look', 'edit'])).code, name).toBe('not_allowed');
    }
    const { changeId } = await m.setRole(web('own'), 'co', ['lea'], 'moderator');
    expect((await call('own', 'undo_cohort_change', { cohortId: 'co', changeId }, ['look', 'edit'])).code).toBe('not_allowed');
    expect((await call('own', 'undo_cohort_change', { cohortId: 'co', changeId }, ['look', 'people'])).ok).toBe(true);
  });
  it('shows a dry run without changing anything, then changes, marks it as Claude and takes it back', async () => {
    const dry = await call('own', 'edit_cohort_details', { ...args.edit_cohort_details, dryRun: true });
    expect(dry).toMatchObject({ ok: true, result: { dryRun: true, changeId: null } });
    expect(db.history.rows).toHaveLength(0);
    const done = await call('own', 'edit_cohort_details', args.edit_cohort_details);
    expect(db.history.rows[0]).toMatchObject({ via: 'claude', key: 'Laptop', by: 'own' });
    expect((await call('own', 'undo_cohort_change', { cohortId: 'co', changeId: done.result.changeId })).ok).toBe(true);
    expect((await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).title).toBe('Bread');
  });
  it('gives a mark with every piece and refuses an old one', async () => {
    const read = await call('own', 'read_teaching_scores', { cohortId: 'co', lessonIds: ['l1'] });
    const [first] = (read.result as unknown as { lessons: { pieces: { id: string; mark: string }[] }[] }).lessons[0].pieces;
    const edit = { lessonId: 'l1', pieceId: first.id, mark: first.mark, scores: { [DIMENSIONS[0]]: 0.9 }, summary: 'Better words' };
    expect(await call('own', 'score_cohort_pieces', { cohortId: 'co', edits: [edit] })).toMatchObject({ ok: true, result: { changed: [{ pieceId: first.id }] } });
    expect((await call('own', 'score_cohort_pieces', { cohortId: 'co', edits: [{ ...edit, summary: 'Older' }] })).code).toBe('stale');
    expect((await call('own', 'score_cohort_pieces', { cohortId: 'co', edits: [{ lessonId: 'l1', pieceId: first.id, scores: { [DIMENSIONS[0]]: 7 } }] })).code).toBe('invalid');
  });
  it('leaves lesson changes in the draft and only asks for the big steps', async () => {
    expect(await call('own', 'edit_cohort_lessons', args.edit_cohort_lessons)).toMatchObject({ ok: true, result: { live: false } });
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: 'l1' } })).title).toBe('Wheat');
    expect(await call('own', 'ask_owner_to_confirm', { cohortId: 'co', what: 'publish-lessons' })).toMatchObject({ ok: true, result: { waiting: true } });
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id: 'l1' } })).title).toBe('Wheat');
    expect((await call('own', 'ask_owner_to_confirm', args.ask_owner_to_confirm)).ok).toBe(true);
    expect((await prisma.cohort.findUniqueOrThrow({ where: { id: 'co' } })).isPublished).toBe(true);
    expect((await call('own', 'manage_cohort_people', { cohortId: 'co', action: 'remove', people: ['lea', 'leo', 'mod', 'mod2', 'co1', 'co2'] })).ok).toBe(false);
    expect(await prisma.cohortMember.count({ where: { cohortId: 'co' } })).toBe(8);
  });
  it('closes a question once somebody settled it by hand', async () => {
    const { revision } = (await call('own', 'edit_cohort_lessons', args.edit_cohort_lessons)).result as unknown as { revision: number };
    await call('own', 'ask_owner_to_confirm', { cohortId: 'co', what: 'publish-lessons' });
    await call('own', 'ask_owner_to_confirm', { cohortId: 'co', what: 'go-offline' });
    expect((await call('own', 'edit_cohort_lessons', { cohortId: 'co', discardDraft: true, revision: 9 })).code).toBe('stale');
    expect(await m.listRequests(web('own'), 'co')).toHaveLength(2);
    await m.publishLessons(web('own'), 'co', { revision });
    expect((await m.listRequests(web('own'), 'co')).map((line) => line.kind)).toEqual(['go-offline']);
    await m.setOnline(web('own'), 'co', false);
    expect(await m.listRequests(web('own'), 'co')).toHaveLength(0);
  });
  it('never hands out an email address or an invite link', async () => {
    await call('own', 'manage_cohort_people', { cohortId: 'co', action: 'invite', emails: ['someone.new@x.dev'] });
    const seen = JSON.stringify(await Promise.all([call('own', 'list_cohort_people', args.list_cohort_people), call('own', 'list_cohort_people', { cohortId: 'co', show: 'invites' }), call('own', 'list_cohort_people', { cohortId: 'co', show: 'removed' }), call('own', 'get_cohort_history', args.get_cohort_history)]));
    expect(store.mails).toHaveLength(1);
    const [invite] = await m.listInvites(web('own'), 'co');
    const again = await call('own', 'manage_cohort_people', { cohortId: 'co', action: 'resend_invite', inviteId: invite.id });
    expect(again.result).toEqual({ id: invite.id, sent: true });
    expect(seen).not.toMatch(/someone\.new@x\.dev|lea@x\.dev|\/invite\//);
  });
  it('keeps a key for one cohort out of the studio drafts, and does one thing per details call', async () => {
    const steps = [{ do: 'add-from-studio', workspaceId: 'w', seasonId: 's1', lessonIds: ['x'] }];
    expect((await call('own', 'edit_cohort_lessons', { cohortId: 'co', steps }, ['look', 'edit'], ['co'])).code).toBe('not_allowed');
    expect((await call('own', 'edit_cohort_details', { cohortId: 'co', changes: { title: 'Rolls' }, groupChat: false })).code).toBe('invalid');
  });
  it('says what is wrong with the input', async () => {
    expect(await call('own', 'get_cohort_stats', {})).toMatchObject({ ok: false, code: 'invalid' });
    expect(await call('own', 'edit_cohort_details', { cohortId: 'co', changes: { creatorId: 'out' } })).toMatchObject({ ok: false, code: 'invalid' });
    expect(await call('own', 'get_cohort_stats', { cohortId: 'co', sneaky: 1 })).toMatchObject({ ok: false, code: 'invalid' });
  });
});
