import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('next/server', async (original) => ({ ...(await original<object>()), after: (run: () => unknown) => void run() }));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: vi.fn() }));
import type { ChatDetails, ChatMessage, GroupAction, SendBody } from '../../../shared/chat';
import { openDatabase, somePeople, type People } from './database';

const load = async () => ({
  ...(await import('@/src/server/infrastructure/db/postgres/client')), ...(await import('../access')), ...(await import('../open')), ...(await import('../messages')), ...(await import('../actions')), ...(await import('../mine')),
  ...(await import('../groups')), ...(await import('../requests')), ...(await import('../sync')), ...(await import('../search')), ...(await import('../shelf')), ...(await import('../details')),
});
let chat: Awaited<ReturnType<typeof load>>;
let who: People;
let n = 0;
beforeAll(async () => { await openDatabase(); chat = await load(); }, 120_000);
beforeEach(async () => { who = await somePeople(); });

type Name = keyof People;
const say = async (name: Name, id: string, text: string, more: Partial<SendBody> = {}) => (await chat.send(who[name], id, { clientId: `client-${++n}`, text, ...more })) as ChatMessage;
/** Everybody says yes, except strangers. */
const owls = async (...people: Name[]) => {
  const { id } = (await chat.newGroup(who.maya, { clientId: `group-${++n}`, title: 'Night owls', people })).chat;
  for (const name of people) if (name !== 'lena') await comeIn(name);
  return id;
};
const comeIn = async (name: Name) => {
  const [{ id }] = (await chat.home(who[name])).requests.filter(({ kind }) => kind === 'GROUP');
  await chat.answerRequest(who[name], id, { kind: 'GROUP', answer: 'accept' });
};
const run = async (name: Name, id: string, action: GroupAction) => (await chat.runGroup(who[name], id, action)).details as ChatDetails;
const inside = async (name: Name, id: string) => (await chat.loadDetails(who[name], await chat.enter(who[name], id))).members.map(({ person, role }) => `${person.id} ${role}`).sort();
const lines = async (name: Name, id: string) => (await chat.page(who[name], id, {})).messages.map(({ text, service }) => (service ? `*${service.what}` : text));
const no = (work: Promise<unknown>, status = 403, words = /./) => expect(work).rejects.toMatchObject({ status, message: expect.stringMatching(words) });

const offered = async (name: Name) => (await chat.home(who[name])).requests.find(({ kind }) => kind === 'OWNER')!.id;

describe('making a group', () => {
  it('asks everybody, friends too, and never says who blocked whom', async () => {
    const body = { clientId: 'one-group-1', title: '  Night   owls ', people: ['sam', 'tom', 'lena', 'arjun', 'nobody'] };
    const [{ chat: row, invited }, again] = await Promise.all([chat.newGroup(who.maya, body), chat.newGroup(who.maya, body)]);
    expect(again.chat.id).toBe(row.id);
    expect(row).toMatchObject({ kind: 'GROUP', title: 'Night owls', canWrite: true, last: { service: { what: 'made', who: { id: 'maya' } } } });
    expect(invited.map(({ id }) => id).sort()).toEqual(['arjun', 'lena', 'sam', 'tom']);
    expect(await inside('maya', row.id)).toEqual(['maya OWNER']);
    expect((await chat.home(who.lena)).requests).toMatchObject([{ kind: 'GROUP', person: { id: 'maya' }, text: 'Night owls' }]);
    expect((await chat.home(who.arjun)).requests).toEqual([]);
    expect((await chat.home(who.sam)).chats).toEqual([]);
    await vi.waitFor(async () => expect((await chat.prisma.notification.findMany({ where: { type: 'group_invitation' }, orderBy: { userId: 'asc' } })).map(({ userId }) => userId)).toEqual(['lena', 'sam', 'tom']));
    await comeIn('sam');
    expect(await inside('maya', row.id)).toEqual(['maya OWNER', 'sam MEMBER']);
  });

  it('lets somebody who was asked come in, once, and see only what comes after', async () => {
    const id = await owls('sam', 'lena');
    await say('maya', id, 'Before Lena https://old.example/x');
    const [{ id: invitation }] = (await chat.home(who.lena)).requests;
    await no(chat.answerRequest(who.kai, invitation, { kind: 'GROUP', answer: 'accept' }), 404);
    const accept = () => chat.answerRequest(who.lena, invitation, { kind: 'GROUP', answer: 'accept' });
    await Promise.all([accept(), accept()]);
    await say('maya', id, 'After');
    expect(await lines('lena', id)).toEqual(['*joined', 'After']);
    expect((await chat.search(who.lena, 'before')).messages).toEqual([]);
    expect((await chat.loadShelf(who.lena, id, 'links')).items).toEqual([]);
    expect((await chat.loadShelf(who.sam, id, 'links')).items).toMatchObject([{ link: { host: 'old.example' } }]);
    expect((await chat.home(who.lena)).requests).toEqual([]);
    // What was written before does not come through in an answer to it, or as something pinned.
    const early = await chat.prisma.message.findFirstOrThrow({ where: { channelId: id, content: { startsWith: 'Before' } } });
    await say('sam', id, 'About that', { replyTo: early.id });
    await chat.act(who.maya, { action: 'pin', messageId: early.id, on: true });
    expect((await chat.page(who.lena, id, {})).messages.find(({ text }) => text === 'About that')!.replyTo).toMatchObject({ gone: true, text: '' });
    expect((await run('maya', id, { action: 'change', about: 'Up late' })).pins).toHaveLength(1);
    expect((await chat.loadDetails(who.lena, await chat.enter(who.lena, id))).pins).toEqual([]);
    await no(chat.act(who.lena, { action: 'react', messageId: early.id, emoji: '👍', on: true }), 404);
  });

  it('takes a no for a month, and the link still works', async () => {
    const id = await owls('sam', 'lena');
    const [{ id: invitation }] = (await chat.home(who.lena)).requests;
    await chat.answerRequest(who.lena, invitation, { kind: 'GROUP', answer: 'delete' });
    await run('maya', id, { action: 'add', people: ['lena'] });
    expect((await chat.home(who.lena)).requests).toEqual([]);
    await chat.prisma.$executeRaw`UPDATE conversation_invitations SET "updatedAt" = now() - interval '31 days'`;
    await run('maya', id, { action: 'add', people: ['lena'] });
    const [{ id: again }] = (await chat.home(who.lena)).requests;
    await chat.answerRequest(who.lena, again, { kind: 'GROUP', answer: 'delete' });
    const { link } = await run('maya', id, { action: 'link', hours: null, maxUses: null, approval: false });
    expect((await chat.join(who.lena, link!.code)).state).toBe('member');
    // Being in once ends the no.
    await run('lena', id, { action: 'leave' });
    await run('maya', id, { action: 'add', people: ['lena'] });
    expect((await chat.home(who.lena)).requests).toHaveLength(1);
  });

  it('stops asking after enough people in one day', async () => {
    const id = await owls('sam');
    const crowd = Array.from({ length: 200 }, (_, i) => `crowd-${i}`);
    await chat.prisma.user.createMany({ data: crowd.map((one) => ({ id: one, email: `${one}@test.dev` })) });
    await no(run('maya', id, { action: 'add', people: crowd }), 429, /one day/);
    expect(await chat.prisma.conversationInvitation.count({ where: { status: 'PENDING' } })).toBe(0);
  });

  it('forgets who a removed member asked in', async () => {
    const id = await owls('sam');
    await run('sam', id, { action: 'add', people: ['lena'] });
    const [{ id: invitation }] = (await chat.home(who.lena)).requests;
    await run('maya', id, { action: 'remove', userId: 'sam' });
    expect((await chat.home(who.lena)).requests).toEqual([]);
    await no(chat.answerRequest(who.lena, invitation, { kind: 'GROUP', answer: 'accept' }), 409);
  });
});

describe('running a group', () => {
  it('asks for the right role each time', async () => {
    const id = await owls('sam', 'kai');
    for (const action of [
      { action: 'change', rules: { write: false } }, { action: 'remove', userId: 'kai' }, { action: 'role', userId: 'kai', role: 'ADMIN' }, { action: 'owner', userId: 'sam' },
      { action: 'link', hours: null, maxUses: null, approval: false }, { action: 'end-link' }, { action: 'answer-join', userId: 'lena', accept: true }, { action: 'delete' },
    ] satisfies GroupAction[]) await no(run('sam', id, action));
    for (const action of [{ action: 'leave' }, { action: 'change', title: 'Mine' }, { action: 'add', people: ['lena'] }] satisfies GroupAction[]) await no(run('lena', id, action), 404);
    await run('maya', id, { action: 'change', rules: { write: false, change: false, add: false } });
    await no(say('sam', id, 'x'));
    await no(run('sam', id, { action: 'change', title: 'Mine' }));
    await no(run('sam', id, { action: 'add', people: ['tom'] }));
    await run('maya', id, { action: 'role', userId: 'sam', role: 'ADMIN' });
    await say('sam', id, 'I may');
    await run('sam', id, { action: 'change', title: 'Early birds', place: 'beach' });
    await no(run('sam', id, { action: 'remove', userId: 'maya' }), 403, /owner/);
    await no(run('maya', id, { action: 'change', photo: 'https://evil.example/x.png' }), 400);
    await run('sam', id, { action: 'remove', userId: 'kai' });
    await no(chat.page(who.kai, id, {}), 404);
    await no(say('kai', id, 'x'), 404);
    expect((await chat.home(who.kai)).chats).toEqual([]);
    expect(await lines('maya', id)).toEqual(['*made', '*joined', '*joined', 'I may', '*renamed', '*place', '*removed']);
  });

  it('lets people who run it take down what others said, and shows who read what', async () => {
    const id = await owls('sam', 'kai');
    const said = await say('sam', id, 'Oops @kai');
    expect((await chat.home(who.kai)).chats[0]).toMatchObject({ unread: 1, mentioned: true });
    expect((await chat.home(who.maya)).chats[0]).toMatchObject({ unread: 1, mentioned: false });
    await chat.keep(who.kai, id, { readSeq: said.seq });
    expect((await chat.seenBy(who.sam, id, said.id)).people.map(({ person }) => person.id)).toEqual(['kai']);
    await no(chat.seenBy(who.kai, id, said.id));
    await no(chat.act(who.kai, { action: 'delete', messageIds: [said.id], everyone: true }));
    expect((await chat.act(who.maya, { action: 'delete', messageIds: [said.id], everyone: true })).messages).toMatchObject([{ gone: true }]);
  });

  it('notes only those who are named or answered', async () => {
    const id = await owls('sam', 'kai', 'nora');
    await vi.waitFor(async () => expect(await chat.prisma.notification.count({ where: { type: 'group_invitation' } })).toBe(3));
    await chat.prisma.notification.deleteMany();
    // Nobody is looking at the chat right now.
    await chat.prisma.socialProfile.updateMany({ data: { hereAt: null } });
    const first = await say('nora', id, 'Anyone awake?');
    await say('maya', id, 'Hello @sam', { replyTo: first.id });
    await vi.waitFor(async () => expect((await chat.prisma.notification.findMany({ orderBy: { userId: 'asc' } })).map(({ userId, type }) => `${userId} ${type}`)).toEqual(['nora reply', 'sam mention']));
    // Somebody who left hears nothing of what is said since.
    await run('nora', id, { action: 'leave' });
    await chat.prisma.notification.deleteMany();
    await say('maya', id, 'Too late @nora', { replyTo: first.id });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await chat.prisma.notification.count()).toBe(0);
  });

  it('is handed on when the owner goes, and ends with the last one', async () => {
    const id = await owls('sam', 'kai');
    await run('maya', id, { action: 'role', userId: 'kai', role: 'ADMIN' });
    expect(await run('maya', id, { action: 'leave' })).toBeNull();
    expect(await inside('sam', id)).toEqual(['kai OWNER', 'sam MEMBER']);
    await no(chat.enter(who.maya, id), 404);
    // The other one is asked first, and may say no.
    await run('kai', id, { action: 'owner', userId: 'sam' });
    expect(await inside('sam', id)).toEqual(['kai OWNER', 'sam MEMBER']);
    await chat.answerRequest(who.sam, await offered('sam'), { kind: 'OWNER', answer: 'delete' });
    expect((await chat.home(who.sam)).requests).toEqual([]);
    await run('kai', id, { action: 'owner', userId: 'sam' });
    const offer = await offered('sam');
    await no(chat.answerRequest(who.maya, offer, { kind: 'OWNER', answer: 'accept' }), 409);
    await chat.answerRequest(who.sam, offer, { kind: 'OWNER', answer: 'accept' });
    expect(await inside('sam', id)).toEqual(['kai ADMIN', 'sam OWNER']);
    await no(chat.answerRequest(who.sam, offer, { kind: 'OWNER', answer: 'accept' }), 409);
    // An admin may stop, but not start again.
    await run('kai', id, { action: 'role', userId: 'kai', role: 'MEMBER' });
    await no(run('kai', id, { action: 'role', userId: 'kai', role: 'ADMIN' }));
    await run('kai', id, { action: 'leave' });
    await run('sam', id, { action: 'leave' });
    expect(await chat.prisma.message.count({ where: { channelId: id } })).toBe(0);
    const other = await owls('sam');
    await run('maya', other, { action: 'delete' });
    expect((await chat.home(who.sam)).chats).toEqual([]);
  });
});

describe('coming in by a link', () => {
  const link = async (id: string, more: object = {}) => (await run('maya', id, { action: 'link', hours: null, maxUses: null, approval: false, ...more })).link!.code;

  it('shows the group first, lets each person in once, and stops at its last use', async () => {
    const id = await owls('sam');
    const code = await link(id, { maxUses: 1 });
    expect(await chat.preview(who.kai, code)).toMatchObject({ title: 'Night owls', members: 2, state: 'open', chatId: null, friends: [{ id: 'maya' }] });
    const [a, b] = await Promise.all([chat.join(who.kai, code), chat.join(who.lena, code)]);
    expect([a.state, b.state].sort()).toEqual(['member', 'over']);
    const [inn, out] = a.state === 'member' ? [who.kai, who.lena] : [who.lena, who.kai];
    expect(await chat.preview(inn, code)).toMatchObject({ state: 'member', chatId: id });
    expect(await chat.preview(out, code)).toMatchObject({ state: 'over', title: '', members: 0 });
    expect((await chat.loadDetails(who.maya, await chat.enter(who.maya, id))).link).toMatchObject({ uses: 1 });
  });

  it('ends with its time, with a new one, by hand, and for somebody the owner blocked', async () => {
    const id = await owls('sam');
    const code = await link(id, { hours: 1 });
    expect((await chat.join(who.arjun, code)).state).toBe('over');
    await chat.prisma.conversation.updateMany({ data: { inviteExpiresAt: new Date(Date.now() - 1000) } });
    expect((await chat.join(who.kai, code)).state).toBe('over');
    const next = await link(id);
    expect((await chat.join(who.kai, code)).state).toBe('over');
    await run('maya', id, { action: 'end-link' });
    expect((await chat.join(who.kai, next)).state).toBe('over');
  });

  it('asks first when the group wants that', async () => {
    const id = await owls('sam');
    const code = await link(id, { approval: true });
    expect((await chat.join(who.lena, code)).state).toBe('asked');
    expect((await chat.join(who.lena, code)).state).toBe('asked');
    await no(chat.page(who.lena, id, {}), 404);
    expect((await chat.home(who.sam)).requests).toEqual([]);
    expect((await chat.home(who.maya)).requests).toMatchObject([{ kind: 'JOIN', id, person: { id: 'lena' } }]);
    await run('maya', id, { action: 'answer-join', userId: 'lena', accept: false });
    expect((await chat.preview(who.lena, code)).state).toBe('approval');
    await chat.join(who.lena, code);
    expect((await chat.answerRequest(who.maya, id, { kind: 'JOIN', userId: 'lena', answer: 'accept' })).chat).toMatchObject({ id });
    expect(await lines('lena', id)).toEqual(['*added']);
  });

  it('also asks first for whoever a plain member brings', async () => {
    const id = await owls('sam');
    await link(id, { approval: true });
    await run('sam', id, { action: 'add', people: ['lena'] });
    const [{ id: invitation }] = (await chat.home(who.lena)).requests;
    expect(await chat.answerRequest(who.lena, invitation, { kind: 'GROUP', answer: 'accept' })).toEqual({ chat: null, waits: true });
    await no(chat.page(who.lena, id, {}), 404);
    expect((await chat.home(who.maya)).requests).toMatchObject([{ kind: 'JOIN', id, person: { id: 'lena' } }]);
    await run('maya', id, { action: 'add', people: ['kai'] });
    await comeIn('kai');
    expect(await inside('maya', id)).toEqual(['kai MEMBER', 'maya OWNER', 'sam MEMBER']);
  });

  it('stays closed to somebody who was taken out, until the people who run it ask them back', async () => {
    const id = await owls('sam', 'kai');
    const code = await link(id);
    await run('maya', id, { action: 'remove', userId: 'kai' });
    expect(await chat.preview(who.kai, code)).toMatchObject({ state: 'over', title: '' });
    expect((await chat.join(who.kai, code)).state).toBe('over');
    // Another member cannot bring them back, and is not told why.
    await run('sam', id, { action: 'add', people: ['kai'] });
    expect((await chat.home(who.kai)).requests).toEqual([]);
    await run('maya', id, { action: 'add', people: ['kai'] });
    await comeIn('kai');
    expect(await inside('maya', id)).toEqual(['kai MEMBER', 'maya OWNER', 'sam MEMBER']);
    // Whoever left by themselves may use the link again.
    await run('kai', id, { action: 'leave' });
    expect((await chat.join(who.kai, code)).state).toBe('member');
  });

  it('says when the group is full', async () => {
    const id = await owls('sam');
    const code = await link(id);
    const { conversationId } = await chat.enter(who.maya, id);
    await chat.prisma.user.createMany({ data: Array.from({ length: 198 }, (_, i) => ({ id: `extra-${i}`, email: `extra-${i}@test.dev` })) });
    await chat.prisma.conversationParticipant.createMany({ data: Array.from({ length: 198 }, (_, i) => ({ conversationId: conversationId!, userId: `extra-${i}` })) });
    expect((await chat.join(who.kai, code)).state).toBe('full');
    await no(run('maya', id, { action: 'add', people: ['kai'] }), 409, /room for 200/);
  });
});

it('lights the dot for invitations, offers and people at the door', async () => {
  const { loadPulse } = await import('@/src/modules/social/server/load');
  const dot = async (name: Name) => (await loadPulse(name)).unread;
  const id = await owls('sam', 'lena');
  expect([await dot('lena'), await dot('maya')]).toEqual([1, 0]);
  await chat.answerRequest(who.lena, (await chat.home(who.lena)).requests[0].id, { kind: 'GROUP', answer: 'delete' });
  expect(await dot('lena')).toBe(0);
  await run('maya', id, { action: 'owner', userId: 'sam' });
  expect(await dot('sam')).toBe(1);
  const { link } = await run('maya', id, { action: 'link', hours: null, maxUses: null, approval: true });
  await chat.join(who.kai, link!.code);
  expect([await dot('maya'), await dot('sam')]).toEqual([1, 1]);
});

it('does not call somebody for a person they blocked', async () => {
  const id = await owls('sam', 'kai');
  await vi.waitFor(async () => expect(await chat.prisma.notification.count()).toBe(2));
  await chat.prisma.notification.deleteMany();
  await chat.prisma.socialProfile.updateMany({ data: { hereAt: null } });
  await chat.prisma.userBlock.create({ data: { blockerId: 'sam', blockedId: 'kai' } });
  await say('kai', id, 'Hey @sam @maya');
  await vi.waitFor(async () => expect((await chat.prisma.notification.findMany()).map(({ userId }) => userId)).toEqual(['maya']));
});

describe('sync', () => {
  const start = async (name: Name) => (await chat.home(who[name])).cursor;

  it('says nothing when nothing happened, and one small question is all it asks', async () => {
    const id = (await chat.openChat(who.maya, { userId: 'sam' })).chat.id;
    await say('maya', id, 'Hey');
    const first = await chat.sync(who.sam, await start('sam'), id);
    const second = await chat.sync(who.sam, first.cursor, id);
    const spy = vi.spyOn(chat.prisma, '$queryRaw');
    expect(Object.keys(await chat.sync(who.sam, second.cursor, id))).toEqual(['cursor']);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('brings each thing once, whatever it was', async () => {
    const id = (await chat.openChat(who.maya, { userId: 'sam' })).chat.id;
    const hey = await say('maya', id, 'Hey');
    let cursor = await start('sam');
    const next = async (open: string | null = id) => { const news = await chat.sync(who.sam, cursor, open); ({ cursor } = news); return news; };
    await next();
    await say('maya', id, 'You there?');
    const news = await next();
    expect(news.messages!.map(({ text }) => text)).toContain('You there?');
    expect(news.chats).toMatchObject([{ id, unread: 2, last: { text: 'You there?' } }]);
    expect(Object.keys(await next())).toEqual(['cursor']);
    // Changed, reacted to, taken back.
    await chat.act(who.maya, { action: 'edit', messageId: hey.id, text: 'Hey!' });
    expect((await next()).messages).toMatchObject([{ id: hey.id, text: 'Hey!' }]);
    await chat.act(who.maya, { action: 'react', messageId: hey.id, emoji: '👍', on: true });
    expect((await next()).messages).toMatchObject([{ id: hey.id, reactions: [{ emoji: '👍' }] }]);
    await chat.act(who.maya, { action: 'delete', messageIds: [hey.id], everyone: true });
    expect((await next()).messages).toMatchObject([{ id: hey.id, gone: true }]);
    // Typing comes and goes.
    await chat.keep(who.maya, id, { typing: true });
    expect((await next(null)).typing).toMatchObject([{ chatId: id, people: [{ id: 'maya' }] }]);
    await chat.prisma.channelUserState.updateMany({ where: { userId: 'maya' }, data: { typingAt: new Date(Date.now() - 7000) } });
    expect((await next(null)).typing).toEqual([{ chatId: id, people: [] }]);
    // Read by the other one: my ticks.
    const mine = await say('sam', id, 'Here');
    await next();
    await chat.keep(who.maya, id, { readSeq: mine.seq });
    expect((await next()).messages).toEqual(expect.arrayContaining([expect.objectContaining({ id: mine.id, read: true })]));
    // Put away for myself, on another device.
    await chat.act(who.sam, { action: 'delete', messageIds: [mine.id], everyone: false });
    expect((await next()).hidden).toEqual([mine.id]);
    await chat.keep(who.sam, id, { clear: true, archived: true });
    expect((await next(null)).goneChats).toEqual([id]);
  });

  it('brings new chats, requests, new friends, and takes away what I lost', async () => {
    let cursor = await start('sam');
    const next = async (open: string | null = null) => { const news = await chat.sync(who.sam, cursor, open); ({ cursor } = news); return news; };
    const id = await owls('sam', 'kai');
    expect((await next()).chats).toMatchObject([{ id, kind: 'GROUP' }]);
    const ask = (await chat.openChat(who.lena, { userId: 'sam' })).chat.id;
    await say('lena', ask, 'Hello Sam');
    const asked = await next();
    expect(asked.requests).toMatchObject([{ kind: 'CHAT', id: ask }]);
    expect(asked.chats?.some((row) => row.id === ask) ?? false).toBe(false);
    await chat.prisma.friendship.create({ data: { lowId: 'kai', highId: 'sam', requesterId: 'kai', acceptedAt: new Date() } });
    expect((await next()).fresh!.map(({ person }) => person.id).sort()).toEqual(['kai', 'maya']);
    await run('maya', id, { action: 'remove', userId: 'sam' });
    expect((await next(id)).goneChats).toContain(id);
  });

  it('writes a sign of life once a minute at most', async () => {
    let cursor = await start('sam');
    const at = async () => (await chat.prisma.socialProfile.findUniqueOrThrow({ where: { userId: 'sam' } })).hereAt!.getTime();
    const first = await at();
    ({ cursor } = await chat.sync(who.sam, cursor, null));
    expect(await at()).toBe(first);
    await chat.prisma.socialProfile.update({ where: { userId: 'sam' }, data: { hereAt: new Date(Date.now() - 61_000) } });
    await chat.sync(who.sam, cursor, null);
    expect(await at()).toBeGreaterThan(Date.now() - 5000);
  });
});

it('lists the talk of a cohort for whoever is in it', async () => {
  await chat.prisma.cohort.create({ data: { id: 'c1', title: 'Bread club', creatorId: 'maya', members: { create: { userId: 'sam' } }, community: { create: { id: 'm1', chatEnabled: true, channels: { create: { id: 'ch1', name: 'general' } } } } } as never });
  expect((await chat.home(who.sam)).chats).toMatchObject([{ id: 'ch1', kind: 'COHORT', title: 'Bread club', canWrite: true }]);
  await say('sam', 'ch1', 'Rye?');
  expect((await chat.home(who.maya)).chats).toMatchObject([{ id: 'ch1', unread: 1 }]);
  await no(say('kai', 'ch1', 'x'), 404);
  await no(run('maya', 'ch1', { action: 'leave' }), 400);
  // A link from the cohort's page finds the same talk; nobody else gets in.
  expect((await chat.openChat(who.sam, { cohortId: 'c1' })).chat.id).toBe((await chat.home(who.sam)).chats.find(({ kind }) => kind === 'COHORT')!.id);
  await expect(chat.openChat(who.kai, { cohortId: 'c1' })).rejects.toMatchObject({ status: 404 });
  await expect(chat.openChat(who.sam, { cohortId: 'nowhere' })).rejects.toMatchObject({ status: 404 });
  // Whoever comes later reads from the day they came; whoever made it reads everything.
  await chat.prisma.message.updateMany({ where: { channelId: 'ch1' }, data: { createdAt: new Date(Date.now() - 60_000) } });
  await chat.prisma.cohortMember.create({ data: { cohortId: 'c1', userId: 'kai' } });
  expect((await chat.home(who.kai)).chats).toMatchObject([{ id: 'ch1', unread: 0, last: null }]);
  await say('sam', 'ch1', 'Wheat, then');
  expect((await chat.home(who.kai)).chats).toMatchObject([{ id: 'ch1', unread: 1, last: { text: 'Wheat, then' } }]);
  expect((await chat.home(who.maya)).chats).toMatchObject([{ id: 'ch1', unread: 2 }]);
  await chat.prisma.community.update({ where: { id: 'm1' }, data: { chatEnabled: false } });
  expect((await chat.home(who.sam)).chats).toEqual([]);
});
