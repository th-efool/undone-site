import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('next/server', async (original) => ({ ...(await original<object>()), after: (run: () => unknown) => void run() }));
const signedIn = vi.hoisted(() => ({ id: null as string | null }));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: async () => signedIn.id && { id: signedIn.id, email: `${signedIn.id}@test.dev`, username: signedIn.id } }));
import { openDatabase, somePeople } from '@/src/modules/messaging/server/chat/__tests__/database';

const load = async () => ({
  ...(await import('@/src/server/infrastructure/db/postgres/client')), ...(await import('../events.service')), ...(await import('../studyroom.service')), ...(await import('../sprint.service')),
  ...(await import('../room-discovery.service')), ...(await import('../room-management.service')),
});
let db: Awaited<ReturnType<typeof load>>;
const NOW = new Date('2026-12-26T18:00:00Z');
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const clock = (minutes: number) => vi.setSystemTime(at(minutes));
const no = (work: Promise<unknown>, status: number, words = /./) => expect(work).rejects.toMatchObject({ status, message: expect.stringMatching(words) });

beforeAll(async () => { await openDatabase(); db = await load(); }, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  await db.prisma.studyRoom.deleteMany();
  await db.prisma.cohort.deleteMany();
  await somePeople();
  await db.prisma.user.create({ data: { id: 'guest', username: 'guest-undone', email: 'guest@undone.com', name: 'Guest Explorer' } });
  // Kai made the cohort. Lena is not in it. Maya has blocked Arjun.
  for (const id of ['os', 'other']) {
    await db.prisma.cohort.create({ data: {
      id, title: id, description: '', creatorId: 'kai', members: { create: ['kai', 'maya', 'sam', 'nora', 'tom', 'arjun', 'guest'].map((userId) => ({ userId, role: userId === 'kai' ? 'CREATOR' as const : userId === 'tom' ? 'MODERATOR' as const : 'EXPLORER' as const })) },
    } });
  }
  await db.prisma.community.create({ data: { cohortId: 'os', channels: { create: { id: 'chat', name: 'general' } } } });
});
afterEach(() => { vi.useRealTimers(); });

const plan = (who = 'maya', start = 60, more: object = {}, cohort = 'os') => db.planEvent(who, cohort, { startsAt: at(start).toISOString(), minutes: 50, ...more });
const list = async (who = 'sam') => (await db.cohortEvents(who, 'os')).events;
const enter = (who: string, roomId: string) => db.studyRoomService.joinRoom({ userId: who, roomId, tabId: `tab-${who}` });
const beat = (who: string, roomId: string, generation: number) => db.studyRoomService.renewLease({ userId: who, roomId, tabId: `tab-${who}`, generation });
/** A room from one minute to another, with the page's sign of life every 30 seconds. */
const stay = async (who: string, roomId: string, from: number, to: number) => {
  clock(from);
  const { generation } = await enter(who, roomId);
  for (let minute = from + 0.5; minute <= to; minute += 0.5) { clock(minute); expect(await beat(who, roomId, generation)).toMatchObject({ success: true }); }
};

describe('planning', () => {
  it('lets every member plan, with the host already going and one silent card in the chat', async () => {
    const event = await plan('maya', 60, { title: '  Bring your   chapter 3 questions ' });
    expect(event).toMatchObject({ title: 'Bring your chapter 3 questions', mine: true, iAmGoing: true, live: false, going: { count: 1 } });
    await plan('sam', 200);
    expect(await list('sam')).toMatchObject([
      { id: event.id, title: 'Bring your chapter 3 questions', host: { id: 'maya', name: 'Maya' }, startsAt: at(60).toISOString(), endsAt: at(110).toISOString(), going: { count: 1, faces: [{ id: 'maya' }] }, iAmGoing: false, mine: false, mayRemove: false, path: event.path },
      { title: null, host: { name: 'Sam' }, mine: true, mayRemove: true },
    ]);
    const messages = await db.prisma.message.findMany({ where: { channelId: 'chat' }, orderBy: { messageSequence: 'asc' } });
    expect(messages).toMatchObject([
      { kind: 'CARD', silent: true, authorId: 'maya', data: { card: 'event', id: event.id, cohortId: 'os', title: 'Bring your chapter 3 questions', host: 'Maya', off: false } }, { content: 'Study with Sam', data: { title: null } },
    ]);
  });

  it('posts nothing where the cohort has no chat', async () => {
    await plan('maya', 60, {}, 'other');
    expect(await db.prisma.message.count()).toBe(0);
  });

  it('is for people in the cohort with an account of their own', async () => {
    await no(plan('lena'), 403, /in this cohort/);
    await no(plan('guest'), 403, /own account/);
    await no(db.cohortEvents('lena', 'os'), 403);
    const { id } = await plan();
    expect(await db.cohortEvents('guest', 'os')).toMatchObject({ guest: true, events: [{ id, mayRemove: false }] });
    await no(db.setGoing('guest', 'os', id, true), 403);
    await no(db.setGoing('lena', 'os', id, true), 403);
  });

  it('keeps members out of ordinary cohort rooms as before', async () => {
    const room = { requestId: 'q', title: 'Mine', scopeKind: 'COHORT' as const, cohortId: 'os', publishImmediately: true };
    await no(db.roomManagementService.createRoom(room, 'maya'), 403, /creator or moderator/);
    // Times in the body of the ordinary route mean nothing.
    await no(db.roomManagementService.createRoom({ ...room, startsAt: at(9), endsAt: at(90) } as never, 'maya'), 403);
    expect(await db.roomManagementService.createRoom(room, 'tom')).toMatchObject({ status: 'OPEN' });
  });

  it('keeps to its limits, also when two come at once', async () => {
    await no(plan('maya', -5), 400, /passed/);
    await no(plan('maya', 31 * 1440), 400, /30 days/);
    const both = await Promise.allSettled([plan('maya', 60), plan('maya', 65)]);
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    await no(plan('maya', 70, {}, 'other'), 409, /at that time/);
    await plan('maya', 200);
    await no(plan('maya', 400), 429, /two planned/);
    await plan('maya', 400, {}, 'other');
    await db.prisma.userRestriction.create({ data: { userId: 'sam' } });
    await no(plan('sam', 60), 403, /write/);
  });
});

describe('coming, and calling it off', () => {
  it('says it once however often it is said', async () => {
    const { id } = await plan();
    await db.setGoing('sam', 'os', id, true);
    await db.setGoing('sam', 'os', id, true);
    expect(await list()).toMatchObject([{ iAmGoing: true, going: { count: 2, faces: [{ id: 'maya' }, { id: 'sam' }] } }]);
    await db.setGoing('sam', 'os', id, false);
    await db.setGoing('sam', 'os', id, false);
    expect(await list()).toMatchObject([{ iAmGoing: false, going: { count: 1 } }]);
  });

  it('is for the host and whoever runs the cohort, and tells the chat', async () => {
    const { id } = await plan();
    await no(db.removeEvent('sam', 'os', id), 403);
    await no(db.removeEvent('tom', 'other', id), 404);
    await db.removeEvent('tom', 'os', id);
    expect(await list()).toEqual([]);
    expect(await db.prisma.message.findFirst()).toMatchObject({ data: { id, off: true }, revision: 2 });
    clock(55);
    await no(enter('sam', id), 403, /closed/);
    await no(db.setGoing('sam', 'os', id, true), 404);
    const second = await plan('maya', 90);
    await db.removeEvent('maya', 'os', second.id);
    const { revision } = await db.prisma.studyRoom.findUniqueOrThrow({ where: { id } });
    await no(db.roomManagementService.transitionLifecycle(id, { action: 'REOPEN', expectedRevision: revision } as never, 'maya'), 400, /over/);
  });

  it('tells whoever said they would come, and not whoever called it off', async () => {
    const { id } = await plan('maya', 60);
    await db.setGoing('sam', 'os', id, true);
    await db.removeEvent('tom', 'os', id);
    expect(await db.prisma.notification.findMany({ where: { type: 'event_off' }, orderBy: { userId: 'asc' } })).toMatchObject([
      { userId: 'maya', title: '“Study with Maya” is off', body: 'It was called off before it started.', entityId: '/cohort/os/events' }, { userId: 'sam' },
    ]);
  });

  it('hides events and faces across a block, both ways, and the room with them', async () => {
    const hers = await plan('maya', 60);
    const his = await plan('arjun', 60);
    const kais = await plan('kai', 120);
    for (const who of ['maya', 'arjun']) await db.setGoing(who, 'os', kais.id, true);
    expect(await list('arjun')).toMatchObject([{ id: his.id }, { id: kais.id, going: { count: 2, faces: [{ id: 'kai' }, { id: 'arjun' }] } }]);
    expect(await list('maya')).toMatchObject([{ id: hers.id }, { id: kais.id, going: { count: 2 } }]);
    await no(db.setGoing('arjun', 'os', hers.id, true), 404);
    clock(61);
    await no(enter('arjun', hers.id), 404);
    await no(db.roomManagementService.getRoomBootstrap(hers.id, 'arjun'), 404);
    await enter('maya', hers.id);
    expect((await db.roomDiscoveryService.discoverRooms({ tab: 'discover' }, 'arjun')).rooms.map(({ id }) => id)).toEqual([his.id]);
  });
});

describe('the doors', () => {
  it('open ten minutes before, close at the end, and leave whoever is inside alone', async () => {
    const { id } = await plan('maya', 60);
    clock(49);
    await no(enter('sam', id), 403, /doors open in 1 min/);
    expect(await db.roomManagementService.getRoomBootstrap(id, 'sam')).toMatchObject({ capabilities: { canJoin: false, eligibilityReason: 'EVENT_NOT_OPEN' }, room: { startsAt: at(60).toISOString() } });
    await no(db.roomManagementService.getRoomBootstrap(id, 'lena'), 404);
    clock(50);
    await no(enter('lena', id), 403, /enrollment/);
    await enter('nora', id);
    clock(109);
    const { generation } = await enter('sam', id);
    clock(110);
    expect(await beat('sam', id, generation)).toMatchObject({ success: true });
    await no(enter('kai', id), 403, /over/);
    // Coming back in while still inside, from a reloaded page.
    await enter('sam', id);
    expect(await db.studyRoomService.syncRoomEvents({ roomIdOrSlug: id, userId: 'sam' })).toMatchObject({ mode: 'SNAPSHOT' });
    expect(await list()).toEqual([]);
    expect((await db.prisma.studyRoom.findUniqueOrThrow({ where: { id } })).status).toBe('OPEN');
    clock(115);
    await list();
    expect(await db.prisma.studyRoom.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CLOSED', onlineCount: 0 });
    expect(await db.roomManagementService.getRoomBootstrap(id, 'kai')).toMatchObject({ capabilities: { canJoin: false, eligibilityReason: 'EVENT_OVER' } });
  });

  it('shows who is inside once it runs', async () => {
    const { id } = await plan('maya', 60);
    clock(55);
    await enter('sam', id);
    expect(await list()).toMatchObject([{ live: false, going: { faces: [{ id: 'maya' }] } }]);
    clock(56);
    await enter('sam', id);
    clock(57);
    vi.setSystemTime(at(60));
    await enter('nora', id);
    expect(await list('maya')).toMatchObject([{ live: true, going: { count: 1, faces: [{ id: 'nora' }] } }]);
  });

  it('keeps events off every list of rooms until the doors open and once they are over; ordinary rooms stay', async () => {
    const open = { title: 'Den', scopeKind: 'STANDALONE' as const, publishImmediately: true };
    const { id: den } = await db.roomManagementService.createRoom({ ...open, requestId: 'a' }, 'maya');
    const { id: cohortRoom } = await db.roomManagementService.createRoom({ requestId: 'b', title: 'Cohort room', scopeKind: 'COHORT', cohortId: 'os', publishImmediately: true }, 'kai');
    const { id } = await plan('maya', 60);
    const shown = async (tab: 'discover' | 'cohorts' | 'my-rooms' | 'recent', who = 'maya') => (await db.roomDiscoveryService.discoverRooms({ tab }, who)).rooms.map((room) => room.id).sort();
    const without = async () => {
      expect(await shown('discover')).toEqual([den, cohortRoom].sort());
      expect(await shown('cohorts')).toEqual([cohortRoom]);
      expect(await shown('my-rooms')).toEqual([den]);
    };
    await without();
    clock(50);
    await enter('maya', id);
    expect(await shown('discover')).toEqual([den, cohortRoom, id].sort());
    expect(await shown('recent')).toEqual([id]);
    expect(await shown('discover', 'lena')).toEqual([den]);
    clock(110);
    await without();
    expect(await shown('recent')).toEqual([]);
    expect((await db.studyRoomService.getRoomCatalog()).rooms.map((room) => room.id).sort()).toEqual([den, cohortRoom].sort());
  });

  it('tells Home about today and now', async () => {
    const soon = await plan('maya', 60);
    await plan('sam', 3 * 1440);
    expect(await db.myEvents('nora')).toEqual([]);
    expect(await db.myEvents('maya')).toMatchObject([{ id: soon.id, title: 'Study with Maya', path: '/cohort/os/events' }]);
    clock(61);
    expect(await db.myEvents('nora')).toMatchObject([{ id: soon.id, path: soon.path }]);
    expect(await db.myEvents('arjun')).toEqual([]);
    expect(await db.myEvents('lena')).toEqual([]);
  });
});

describe('the timer', () => {
  it('starts by itself for the first one there, once, and ends on time', async () => {
    const { id } = await plan('maya', 60);
    clock(55);
    await Promise.all([enter('maya', id), enter('sam', id)]);
    await db.sprintService.joinEventSprint(id, 'sam');
    expect(await db.prisma.roomSprint.count()).toBe(0);
    await expect(db.sprintService.startSprint({ userId: 'maya', roomId: id })).rejects.toThrow(/by itself/);
    clock(60.5);
    await Promise.all(['maya', 'sam', 'maya', 'sam'].map((who) => db.sprintService.joinEventSprint(id, who)));
    expect(await db.prisma.roomSprint.count()).toBe(1);
    clock(90);
    await enter('nora', id);
    await db.sprintService.joinEventSprint(id, 'nora');
    const sprint = (await db.sprintService.getCurrentRoomSprint(id))!;
    expect(sprint).toMatchObject({ status: 'ACTIVE', startedAt: at(60).toISOString(), deadline: at(110).toISOString(), targetDurationSeconds: 3000, remainingSeconds: 1200, participantCount: 3 });
    // Whoever steps off the timer stays off it.
    await db.sprintService.leaveSprint('sam', sprint.id);
    await db.sprintService.joinEventSprint(id, 'sam');
    expect((await db.sprintService.getCurrentRoomSprint(id))!.participantCount).toBe(2);
    clock(110);
    expect(await db.sprintService.getCurrentRoomSprint(id)).toMatchObject({ status: 'COMPLETED' });
    await db.sprintService.joinEventSprint(id, 'maya');
    expect(await db.prisma.roomSprint.count()).toBe(1);
  });

  it('stays stopped when a host stopped it', async () => {
    const { id } = await plan('maya', 60);
    clock(60);
    await enter('maya', id);
    await db.sprintService.joinEventSprint(id, 'maya');
    const { id: sprintId, revision } = (await db.sprintService.getCurrentRoomSprint(id))!;
    await db.sprintService.stopSprint({ userId: 'maya', sprintId, expectedRevision: revision });
    await db.sprintService.joinEventSprint(id, 'maya');
    expect(await db.prisma.roomSprint.count()).toBe(1);
  });
});

describe('what it brings', () => {
  const notes = () => db.prisma.notification.findMany({ where: { type: 'event_open' }, orderBy: { userId: 'asc' } });

  it('tells whoever said they would come that somebody is in, once', async () => {
    const { id, path } = await plan('maya', 60);
    for (const who of ['sam', 'nora']) await db.setGoing(who, 'os', id, true);
    clock(54);
    await Promise.all([enter('sam', id), enter('kai', id)]);
    expect(await notes()).toHaveLength(2);
    const [first] = await notes();
    expect(first).toMatchObject({ body: 'Starts in 6 minutes.', entityId: path });
    await db.studyRoomService.leaveRoom({ userId: 'sam', global: true });
    clock(70);
    await enter('sam', id);
    expect(await notes()).toHaveLength(2);
  });

  it('says how much is left when the first one is late', async () => {
    const { id } = await plan('maya', 60);
    clock(78);
    await enter('sam', id);
    expect(await notes()).toMatchObject([{ userId: 'maya', actorId: 'sam', title: 'Sam is in', body: '32 minutes left.' }]);
  });

  const days = async () => (await db.prisma.activityDay.findMany({ where: { done: true }, orderBy: { userId: 'asc' } })).map(({ userId }) => userId);
  it('counts the day after ten minutes on end, from the start', async () => {
    const { id } = await plan('maya', 60);
    await stay('sam', id, 52, 69.5);
    expect(await days()).toEqual([]);
    await stay('nora', id, 62, 72);
    expect(await days()).toEqual(['nora']);
    expect(await db.prisma.socialProfile.findUniqueOrThrow({ where: { userId: 'nora' } })).toMatchObject({ streak: 1 });
    // Five minutes, a laptop that slept, five more.
    await stay('kai', id, 73, 78);
    await stay('kai', id, 86, 91);
    // Too late for ten.
    await stay('tom', id, 101, 115);
    expect(await days()).toEqual(['nora']);
    await stay('maya', id, 86, 100);
    expect(await days()).toEqual(['maya', 'nora']);
    expect(await db.prisma.socialProfile.findUniqueOrThrow({ where: { userId: 'nora' } })).toMatchObject({ streak: 1 });
  });

  it('counts nothing in an ordinary room', async () => {
    const { id } = await db.roomManagementService.createRoom({ requestId: 'a', title: 'Den', scopeKind: 'STANDALONE', publishImmediately: true }, 'maya');
    await stay('maya', id, 0, 20);
    expect(await days()).toEqual([]);
    expect(await notes()).toEqual([]);
  });
});

describe('the routes', () => {
  const ask = async (who: string | null, method: 'GET' | 'POST' | 'PUT' | 'DELETE', body?: object, eventId = '') => {
    signedIn.id = who;
    const request = new Request(`http://localhost/api/cohort/os/events/${eventId}`, { method, headers: { origin: 'http://localhost' }, ...(body && { body: JSON.stringify(body) }) });
    const params = Promise.resolve({ id: 'os', eventId });
    const routes = { ...(await import('@/src/app/api/cohort/[id]/events/route')), ...(await import('@/src/app/api/cohort/[id]/events/[eventId]/route')) };
    return routes[method](request, { params });
  };

  it('answers', async () => {
    expect((await ask(null, 'GET')).status).toBe(401);
    expect((await ask('lena', 'GET')).status).toBe(403);
    for (const bad of [{}, { startsAt: 'soon', minutes: 25 }, { startsAt: at(60).toISOString(), minutes: 30 }, { startsAt: at(60).toISOString(), minutes: 25, title: 'x'.repeat(81) }]) expect((await ask('maya', 'POST', bad)).status).toBe(400);
    const made = await ask('maya', 'POST', { startsAt: '2026-12-27T00:30:00+05:30', minutes: 25 });
    expect(made.status).toBe(201);
    const { id, startsAt } = await made.json();
    expect(startsAt).toBe(at(60).toISOString());
    expect((await ask('sam', 'PUT', { going: 'yes' }, id)).status).toBe(400);
    expect(await (await ask('sam', 'PUT', { going: true }, id)).json()).toEqual({ going: true });
    expect(await (await ask('sam', 'GET')).json()).toMatchObject({ guest: false, events: [{ id, iAmGoing: true }] });
    expect((await ask('sam', 'DELETE', undefined, id)).status).toBe(403);
    expect((await ask('maya', 'DELETE', undefined, id)).status).toBe(204);
    expect(await (await ask('sam', 'GET')).json()).toEqual({ guest: false, events: [] });
  });
});
