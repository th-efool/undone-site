import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
vi.mock('next/server', async (original) => ({ ...(await original<object>()), after: (run: () => unknown) => void run() }));
vi.mock('@/src/server/infrastructure/auth/getUser', () => ({ getUser: vi.fn() }));
import type { ChatMessage, SendBody } from '../../../shared/chat';
import { openDatabase, somePeople, type People } from './database';

const load = async () => ({
  ...(await import('@/src/server/infrastructure/db/postgres/client')), ...(await import('@/src/server/infrastructure/db/postgres/repositories/chatCards.repo')),
  ...(await import('../open')), ...(await import('../messages')), ...(await import('../actions')), ...(await import('../mine')), ...(await import('../requests')), ...(await import('../sync')), ...(await import('../search')), ...(await import('../details')),
});
let chat: Awaited<ReturnType<typeof load>>;
let who: People;
let n = 0;
beforeAll(async () => { await openDatabase(); chat = await load(); }, 120_000);
beforeEach(async () => { who = await somePeople(); });

const say = async (name: keyof People, id: string, text: string, more: Partial<SendBody> = {}) => (await chat.send(who[name], id, { clientId: `client-${++n}`, text, ...more })) as ChatMessage;
const between = async (a: keyof People, b: keyof People) => (await chat.openChat(who[a], { userId: b })).chat.id;
const texts = async (name: keyof People, id: string) => (await chat.page(who[name], id, {})).messages.map(({ text }) => text);
const ids = async (name: keyof People) => (await chat.home(who[name])).chats.map(({ id }) => id);
const no = (work: Promise<unknown>, status = 403, words = /./) => expect(work).rejects.toMatchObject({ status, message: expect.stringMatching(words) });

describe('a chat with a friend', () => {
  it('is one chat, however it is opened, and on nobody’s list until somebody writes', async () => {
    const [a, b, c] = await Promise.all([between('maya', 'sam'), between('sam', 'maya'), between('maya', 'sam')]);
    expect(new Set([a, b, c]).size).toBe(1);
    expect(await ids('sam')).toEqual([]);
    expect((await chat.home(who.sam)).fresh.map(({ person }) => person.id)).toEqual(['maya']);
    await say('maya', a, 'Hey Sam');
    const { chats, fresh } = await chat.home(who.sam);
    expect(chats).toMatchObject([{ id: a, kind: 'DIRECT', title: 'Maya Test', unread: 1, canWrite: true, last: { text: 'Hey Sam', mine: false }, person: { friend: true } }]);
    expect(fresh).toEqual([]);
  });

  it('sends the same message once, even twice at the same moment', async () => {
    const id = await between('maya', 'sam');
    const body = { clientId: 'the-same-one', text: 'Only once' };
    const [one, two] = await Promise.all([chat.send(who.maya, id, body), chat.send(who.maya, id, body)]);
    const three = await chat.send(who.maya, id, body);
    expect(new Set([one, two, three].map((message) => (message as ChatMessage).id)).size).toBe(1);
    expect(await texts('sam', id)).toEqual(['Only once']);
  });

  it('shows my second tick once the other has read, and clears the note', async () => {
    const id = await between('maya', 'sam');
    const sent = await say('maya', id, 'Read me');
    expect(sent).toMatchObject({ read: false, mine: true, clientId: expect.any(String) });
    await vi.waitFor(async () => expect(await chat.prisma.notification.findMany({ where: { userId: 'sam' } })).toMatchObject([{ type: 'direct_message', scopeId: id, title: 'Maya Test', body: 'Maya: Read me', isRead: false }]));
    await chat.keep(who.sam, id, { readSeq: 999 });
    expect((await chat.page(who.maya, id, {})).messages[0].read).toBe(true);
    expect((await chat.page(who.sam, id, {})).messages[0]).toMatchObject({ clientId: null, mine: false, read: false });
    expect((await chat.home(who.sam)).chats[0].unread).toBe(0);
    expect(await chat.prisma.notification.count({ where: { userId: 'sam', isRead: false } })).toBe(0);
    // Reading never goes backwards.
    await chat.keep(who.sam, id, { readSeq: 0 });
    expect((await chat.home(who.sam)).chats[0].unread).toBe(0);
  });

  it('makes one note of many messages, and none when it is quiet, silent, or open in front of them', async () => {
    const id = await between('maya', 'sam');
    const notes = () => chat.prisma.notification.findMany({ where: { userId: 'sam' } });
    await say('maya', id, 'One');
    await vi.waitFor(async () => expect(await notes()).toHaveLength(1));
    await say('maya', id, 'The key is under the ||third|| pot');
    await vi.waitFor(async () => expect(await notes()).toMatchObject([{ body: 'Maya: The key is under the … pot' }]));
    await chat.prisma.notification.deleteMany();
    await say('maya', id, 'Quietly', { silent: true });
    await chat.keep(who.sam, id, { mutedUntil: 'forever' });
    await say('maya', id, 'Anybody?');
    await chat.keep(who.sam, id, { mutedUntil: null, readSeq: 99 });
    await chat.prisma.socialProfile.update({ where: { userId: 'sam' }, data: { hereAt: new Date() } });
    await say('maya', id, 'You see this one');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await notes()).toEqual([]);
  });
});

describe('writing to somebody who does not follow me', () => {
  it('is one question in words; saying yes opens it for both', async () => {
    const id = await between('lena', 'maya');
    await no(say('lena', id, '', { poll: { question: 'Hm?', options: ['a', 'b'], hidden: false, many: false } }), 403, /only be words/);
    const first = await say('lena', id, 'Is that your goose?');
    await no(say('lena', id, 'Hello?'), 403, /once they say yes/);
    await no(chat.act(who.lena, { action: 'react', messageId: first.id, emoji: '👍', on: true }));
    expect((await chat.home(who.lena)).chats).toMatchObject([{ id, waiting: true, canWrite: false, person: { here: false } }]);
    const maya = await chat.home(who.maya);
    expect(maya.chats).toEqual([]);
    expect(maya.requests).toMatchObject([{ kind: 'CHAT', id, person: { id: 'lena' }, text: 'Is that your goose?', mutual: 0 }]);
    // Looking, reading and typing tell her nothing.
    await chat.page(who.maya, id, {});
    await chat.keep(who.maya, id, { readSeq: 1, typing: true });
    expect((await chat.home(who.lena)).chats[0]).toMatchObject({ typing: [], last: { read: false } });

    const { chat: row } = await chat.answerRequest(who.maya, id, { kind: 'CHAT', answer: 'accept' });
    expect(row).toMatchObject({ canWrite: true, waiting: false });
    expect((await chat.home(who.maya)).requests).toEqual([]);
    await say('lena', id, 'Thank you!');
    expect(await texts('maya', id)).toEqual(['Is that your goose?', 'Thank you!']);
  });

  it('says nothing about a no', async () => {
    const id = await between('lena', 'maya');
    await say('lena', id, 'Hello');
    const before = (await chat.home(who.lena)).chats;
    expect(await chat.answerRequest(who.maya, id, { kind: 'CHAT', answer: 'delete' })).toEqual({ chat: null });
    expect(await chat.home(who.maya)).toMatchObject({ chats: [], requests: [] });
    expect((await chat.home(who.lena)).chats).toEqual(before);
    await no(say('lena', id, 'Hello again'), 403, /once they say yes/);
  });

  it('is also answered by writing back, or by following each other', async () => {
    const id = await between('lena', 'maya');
    await say('lena', id, 'Hello');
    await say('maya', id, 'Hello yourself');
    await say('lena', id, 'Nice');
    const other = await between('lena', 'sam');
    await say('lena', other, 'And you?');
    await chat.prisma.follow.create({ data: { followerId: 'sam', followeeId: 'lena', acceptedAt: new Date() } });
    expect((await chat.home(who.sam)).chats.map(({ id: one }) => one)).toEqual([other]);
    await say('lena', other, 'Oh, hi');
  });

  it('needs no asking when they follow me, and lets only one of two quick first messages through', async () => {
    const id = await between('maya', 'tom');
    await say('maya', id, 'One');
    await say('maya', id, 'Two');
    const ask = await between('lena', 'maya');
    const both = await Promise.allSettled([say('lena', ask, 'A'), say('lena', ask, 'B')]);
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
  });
});

describe('after a friendship', () => {
  it('is a question again, and only until the other one says yes', async () => {
    const { part } = await import('@/src/modules/social/server/follows');
    const id = await between('maya', 'sam');
    await say('maya', id, 'Hey');
    await say('sam', id, 'Hey you');
    await part('maya', 'sam');
    expect((await chat.home(who.sam)).chats).toMatchObject([{ id, canWrite: true }]);
    await no(chat.send(who.sam, id, { clientId: 'after-later', text: 'x', sendAt: new Date(Date.now() + 60_000).toISOString() }), 403, /Say hello first/);
    await say('sam', id, 'Why?');
    await no(say('sam', id, 'Answer me'), 403, /once they say yes/);
    expect((await chat.home(who.maya)).requests).toMatchObject([{ kind: 'CHAT', id, text: 'Why?' }]);
    await chat.answerRequest(who.maya, id, { kind: 'CHAT', answer: 'accept' });
    await say('sam', id, 'Thanks');
    await say('sam', id, 'Really');
  });
});

describe('blocking', () => {
  it('shuts a chat both ways, and hides somebody who blocked me', async () => {
    await no(between('maya', 'arjun'), 403, /You blocked them/);
    await no(between('arjun', 'maya'), 404, /couldn’t find/);
    const id = await between('maya', 'sam');
    const { id: messageId } = await say('maya', id, 'Bye');
    await chat.prisma.userBlock.create({ data: { blockerId: 'maya', blockedId: 'sam' } });
    await no(say('maya', id, 'x'), 403, /Unblock/);
    await no(say('sam', id, 'x'), 403, /You can’t write to them any more/);
    await no(chat.act(who.sam, { action: 'react', messageId, emoji: '😢', on: true }));
    expect((await chat.home(who.sam)).chats[0]).toMatchObject({ canWrite: false, person: { blocked: false, here: false, lastHere: null } });
    expect((await chat.home(who.maya)).chats[0]).toMatchObject({ canWrite: false, person: { blocked: true } });
  });

  it('from a request ends every tie', async () => {
    const id = await between('lena', 'maya');
    await say('lena', id, 'Buy my course');
    await chat.answerRequest(who.maya, id, { kind: 'CHAT', answer: 'block' });
    expect(await chat.prisma.userBlock.count({ where: { blockerId: 'maya', blockedId: 'lena' } })).toBe(1);
    await no(between('lena', 'maya').then(() => say('lena', id, 'Hello?')));
  });
});

describe('who may do what', () => {
  it('keeps strangers, guests and restricted people out', async () => {
    const id = await between('maya', 'sam');
    const { id: messageId } = await say('maya', id, 'Ours');
    for (const work of [
      () => chat.page(who.kai, id, {}), () => say('kai', id, 'x'), () => chat.keep(who.kai, id, { pinned: true }), () => chat.search(who.kai, 'ours', id), () => chat.seenBy(who.kai, id, messageId),
      () => chat.act(who.kai, { action: 'react', messageId, emoji: '👍', on: true }), () => chat.act(who.kai, { action: 'delete', messageIds: [messageId], everyone: false }), () => chat.act(who.kai, { action: 'pin', messageId, on: true }),
      () => chat.act(who.kai, { action: 'forward', messageIds: [messageId], chatIds: [id], clientId: 'forward-1' }), () => chat.act(who.kai, { action: 'report', messageId, reason: 'mean' }),
    ]) await no(work(), 404);
    await no(chat.send({ id: 'maya', guest: true }, id, { clientId: 'guest-sends', text: 'x' }), 403, /account/);
    await chat.prisma.userRestriction.create({ data: { userId: 'sam' } });
    await no(say('sam', id, 'x'), 403, /at the moment/);
    await no(chat.act(who.sam, { action: 'react', messageId, emoji: '👍', on: true }));
  });

  it('changes and takes back only my own, and not for ever', async () => {
    const id = await between('maya', 'sam');
    const { id: messageId } = await say('maya', id, 'Teh key', { silent: true });
    const answer = await say('sam', id, 'Which key?', { replyTo: messageId });
    expect(answer.replyTo).toMatchObject({ id: messageId, text: 'Teh key', gone: false, author: { id: 'maya' } });
    await no(chat.act(who.sam, { action: 'edit', messageId, text: 'Mine now' }));
    await no(chat.act(who.sam, { action: 'delete', messageIds: [messageId], everyone: true }));
    expect((await chat.act(who.maya, { action: 'edit', messageId, text: 'The key @sam' })).messages).toMatchObject([{ text: 'The key @sam', editedAt: expect.any(String), mentions: [{ id: 'sam' }] }]);
    await chat.prisma.message.update({ where: { id: messageId }, data: { createdAt: new Date(Date.now() - 49 * 3_600_000) } });
    await no(chat.act(who.maya, { action: 'edit', messageId, text: 'Late' }), 403, /too old/);
    await no(chat.act(who.maya, { action: 'delete', messageIds: [messageId], everyone: true }), 403, /too old/);
    await chat.prisma.message.update({ where: { id: messageId }, data: { createdAt: new Date() } });
    expect((await chat.act(who.maya, { action: 'delete', messageIds: [messageId], everyone: true })).messages).toMatchObject([{ gone: true, text: '', reactions: [] }]);
    // What answered it keeps its place, without the words.
    expect((await chat.page(who.sam, id, {})).messages[1].replyTo).toMatchObject({ gone: true, text: '' });
    await no(chat.act(who.sam, { action: 'react', messageId, emoji: '👍', on: true }), 404);
    await no(say('sam', id, 'x', { replyTo: messageId }), 409);
  });

  it('deletes for me alone, and empties a chat for me alone', async () => {
    const id = await between('maya', 'sam');
    const one = await say('sam', id, 'One');
    await say('sam', id, 'Two');
    await chat.act(who.maya, { action: 'delete', messageIds: [one.id], everyone: false });
    expect(await texts('maya', id)).toEqual(['Two']);
    expect((await chat.home(who.maya)).chats[0].unread).toBe(1);
    expect(await texts('sam', id)).toEqual(['One', 'Two']);
    expect((await chat.keep(who.maya, id, { clear: true })).chat).toMatchObject({ last: null, unread: 0 });
    expect(await texts('maya', id)).toEqual([]);
    expect((await chat.search(who.maya, 'two')).messages).toEqual([]);
    // Emptied and put away is deleted, until somebody writes again.
    expect(await chat.keep(who.maya, id, { clear: true, archived: true })).toEqual({ chat: null });
    expect(await ids('maya')).toEqual([]);
    await say('sam', id, 'Still there?');
    expect((await chat.home(who.maya)).chats).toMatchObject([{ id, archived: false, unread: 1 }]);
    expect(await texts('sam', id)).toHaveLength(3);
  });

  it('takes back what the pinned line says, too', async () => {
    const id = await between('maya', 'sam');
    const { id: messageId } = await say('maya', id, 'The code is 4711');
    await chat.act(who.sam, { action: 'pin', messageId, on: true });
    await chat.act(who.maya, { action: 'edit', messageId, text: 'Never mind' });
    await chat.act(who.maya, { action: 'delete', messageIds: [messageId], everyone: true });
    expect(JSON.stringify(await chat.page(who.sam, id, {}))).not.toContain('4711');
    expect(JSON.stringify((await chat.home(who.sam)).chats)).not.toContain('4711');
  });

  it('reacts once per emoji, and pins five at most', async () => {
    const id = await between('maya', 'sam');
    const { id: messageId } = await say('maya', id, 'Pancakes?');
    const like = (name: keyof People, on = true) => chat.act(who[name], { action: 'react', messageId, emoji: '❤️', on });
    await like('sam');
    await like('sam');
    expect((await like('maya')).messages![0].reactions).toMatchObject([{ emoji: '❤️', count: 2, mine: true, who: [{ id: 'sam' }, { id: 'maya' }] }]);
    expect((await like('maya', false)).messages![0].reactions).toMatchObject([{ count: 1, mine: false }]);
    await no(chat.act(who.sam, { action: 'react', messageId, emoji: 'lol', on: true }), 400);
    const pin = (one: string, on = true) => chat.act(who.sam, { action: 'pin', messageId: one, on });
    expect((await pin(messageId)).messages).toMatchObject([{ id: messageId, pinned: true }, { kind: 'SERVICE', service: { what: 'pinned', who: { id: 'sam' }, text: 'Pancakes?' } }]);
    for (let i = 0; i < 4; i++) await pin((await say('maya', id, `Pin ${i}`)).id);
    const sixth = await say('maya', id, 'Too many');
    await no(pin(sixth.id), 409, /Take one down/);
    await pin(messageId, false);
    await pin(sixth.id);
    expect((await chat.loadDetails(who.maya, (await import('../access').then(({ enter }) => enter(who.maya, id))))).pins).toHaveLength(5);
  });
});

describe('polls', () => {
  const ask = async (more: object = {}) => {
    const id = await between('maya', 'sam');
    return { id, message: await say('maya', id, '', { poll: { question: 'Pizza?', options: ['Yes', 'No', 'Always'], hidden: false, many: false, ...more } }) };
  };
  const vote = (name: keyof People, messageId: string, options: number[]) => chat.act(who[name], { action: 'vote', messageId, options }).then(({ messages }) => messages![0].poll!);

  it('lets people change their mind until it is closed', async () => {
    const { id, message } = await ask();
    expect(await vote('sam', message.id, [0])).toMatchObject({ total: 1, options: [{ votes: 1, mine: true, who: [{ id: 'sam' }] }, { votes: 0 }, { votes: 0 }] });
    expect(await vote('sam', message.id, [2])).toMatchObject({ total: 1, options: [{ votes: 0 }, { votes: 0 }, { votes: 1 }] });
    expect(await vote('sam', message.id, [])).toMatchObject({ total: 0 });
    await no(vote('sam', message.id, [0, 1]), 400);
    await no(vote('sam', message.id, [7]), 400);
    await no(chat.act(who.sam, { action: 'close-poll', messageId: message.id }));
    await chat.act(who.maya, { action: 'close-poll', messageId: message.id });
    await no(vote('sam', message.id, [0]), 409, /closed/);
    expect((await chat.home(who.sam)).chats.find((row) => row.id === id)!.last).toMatchObject({ kind: 'POLL', text: 'Pizza?' });
  });

  it('keeps hidden votes hidden, and a quiz’s answer until I gave mine', async () => {
    const { message } = await ask({ hidden: true, many: true });
    expect((await vote('sam', message.id, [0, 1])).options).toMatchObject([{ votes: 1, who: [] }, { votes: 1, who: [] }, { votes: 0 }]);
    const quiz = (await ask({ quiz: { right: 2, why: 'Obviously.' } })).message;
    expect(quiz.poll!.quiz).toEqual({ right: null, why: null });
    await vote('maya', quiz.id, [0]);
    const seen = (await chat.page(who.sam, quiz.chatId, {})).messages.at(-1)!.poll!;
    expect(seen).toMatchObject({ total: 1, quiz: { right: null, why: null }, options: [{ votes: 0, who: [] }, { votes: 0 }, { votes: 0 }] });
    expect(await vote('sam', quiz.id, [2])).toMatchObject({ quiz: { right: 2, why: 'Obviously.' }, options: [{ votes: 1 }, {}, { votes: 1 }] });
    await no(vote('sam', quiz.id, [0]), 409, /answered/);
  });
});

describe('later, onward and for myself', () => {
  it('sends what was meant for later exactly once, whoever looks first', async () => {
    const id = await between('maya', 'sam');
    await say('maya', id, 'Now');
    const { scheduled } = (await chat.send(who.maya, id, { clientId: 'for-later-1', text: 'Happy birthday', sendAt: new Date(Date.now() + 60_000).toISOString() })) as { scheduled: { id: string } };
    await no(chat.send(who.maya, id, { clientId: 'for-later-2', text: 'x', sendAt: new Date(Date.now() - 60_000).toISOString() }), 400);
    expect(await texts('sam', id)).toEqual(['Now']);
    await no(chat.act(who.sam, { action: 'send-now', scheduledId: scheduled.id }), 404);
    const { cursor } = await chat.home(who.sam);
    await chat.prisma.scheduledMessage.update({ where: { id: scheduled.id }, data: { sendAt: new Date(Date.now() - 1000) } });
    const [news] = await Promise.all([chat.sync(who.sam, cursor, id), chat.sync(who.maya, cursor, id), chat.page(who.sam, id, {}), chat.home(who.maya), chat.deliverDue([id])]);
    expect(await texts('sam', id)).toEqual(['Now', 'Happy birthday']);
    expect((await chat.sync(who.sam, news.cursor, id)).messages ?? news.messages).toBeDefined();
    expect(await chat.prisma.scheduledMessage.count()).toBe(0);
  });

  it('does not send for somebody who may not write there any more, and can be sent or dropped early', async () => {
    const id = await between('maya', 'sam');
    await say('maya', id, 'Now');
    const later = async (text: string) => ((await chat.send(who.maya, id, { clientId: `later-${text}`, text, sendAt: new Date(Date.now() + 60_000).toISOString() })) as { scheduled: { id: string } }).scheduled.id;
    expect((await chat.act(who.maya, { action: 'send-now', scheduledId: await later('Early') })).messages).toMatchObject([{ text: 'Early', mine: true }]);
    await chat.act(who.maya, { action: 'unschedule', scheduledId: await later('Never') });
    await later('Blocked');
    await chat.prisma.scheduledMessage.updateMany({ data: { sendAt: new Date(0) } });
    await chat.prisma.userBlock.create({ data: { blockerId: 'sam', blockedId: 'maya' } });
    expect(await texts('sam', id)).toEqual(['Now', 'Early']);
    expect(await chat.prisma.scheduledMessage.count()).toBe(0);
    // The words are not lost, and she hears of it.
    const notes = (await chat.openChat(who.maya, { saved: true })).chat.id;
    expect(await texts('maya', notes)).toEqual(['Blocked']);
    expect(await chat.prisma.notification.findMany({ where: { type: 'not_sent' } })).toMatchObject([{ userId: 'maya', scopeType: 'social', isRead: false }]);
  });

  it('passes messages on under their writer’s name, with a line, once', async () => {
    const from = await between('maya', 'sam');
    const first = await say('sam', from, 'Soup is ready');
    const poll = await say('maya', from, '', { poll: { question: 'Spoon?', options: ['Yes', 'No'], hidden: false, many: false } });
    await chat.act(who.sam, { action: 'vote', messageId: poll.id, options: [0] });
    const to = await between('maya', 'kai');
    const notes = (await chat.openChat(who.maya, { saved: true })).chat.id;
    const action = { action: 'forward' as const, messageIds: [first.id, poll.id], chatIds: [to, notes], text: 'Look', clientId: 'forward-2' };
    const { sent } = await chat.act(who.maya, action);
    await chat.act(who.maya, action);
    expect(sent).toHaveLength(6);
    const got = (await chat.page(who.kai, to, {})).messages;
    expect(got).toMatchObject([{ text: 'Look', forwardedFrom: null }, { text: 'Soup is ready', forwardedFrom: { id: 'sam' }, author: { id: 'maya' } }, { kind: 'POLL', poll: { total: 0 }, forwardedFrom: { id: 'maya' } }]);
    await no(chat.act(who.maya, { ...action, chatIds: [await between('maya', 'lena')], clientId: 'forward-3' }), 403, /hello/);
  });

  it('keeps my notes to myself', async () => {
    const [a, b] = await Promise.all([chat.openChat(who.maya, { saved: true }), chat.openChat(who.maya, { userId: 'maya' })]);
    expect(a.chat.id).toBe(b.chat.id);
    expect(await say('maya', a.chat.id, 'Milk')).toMatchObject({ read: true });
    expect((await chat.home(who.maya)).chats).toMatchObject([{ kind: 'SAVED', title: 'My notes', person: null, unread: 0 }]);
  });
});

describe('cards from the social module', () => {
  it('are messages like any other, except that nobody can change or pass them on', async () => {
    const { messageId, channelId } = await chat.prisma.$transaction((tx) => chat.postCard(tx, { fromId: 'sam', toId: 'maya', line: 'Sam nudged you', card: { card: 'nudge', id: 'n1' } }));
    expect(channelId).toBe(await between('maya', 'sam'));
    expect((await chat.home(who.maya)).chats).toMatchObject([{ id: channelId, unread: 1, last: { kind: 'CARD', text: 'Sam nudged you' } }]);
    expect((await chat.page(who.maya, channelId, {})).messages).toMatchObject([{ kind: 'CARD', text: 'Sam nudged you', card: { card: 'nudge', id: 'n1' } }]);
    expect((await chat.search(who.maya, 'nudged')).messages).toHaveLength(1);
    const { cursor } = await chat.home(who.maya);
    await chat.prisma.$transaction((tx) => chat.changeCard(tx, messageId, { card: 'nudge', id: 'n1', answer: 'The dog ate it' }));
    expect((await chat.sync(who.maya, cursor, channelId)).messages).toMatchObject([{ id: messageId, card: { answer: 'The dog ate it' } }]);
    await no(chat.act(who.sam, { action: 'edit', messageId, text: 'x' }));
    await no(chat.act(who.sam, { action: 'delete', messageIds: [messageId], everyone: true }));
    await no(chat.act(who.sam, { action: 'pin', messageId, on: true }), 400);
    await no(chat.act(who.sam, { action: 'forward', messageIds: [messageId], chatIds: [channelId], clientId: 'forward-4' }), 400);
    await chat.act(who.maya, { action: 'react', messageId, emoji: '😂', on: true });
    await chat.act(who.maya, { action: 'delete', messageIds: [messageId], everyone: false });
    expect(await texts('maya', channelId)).toEqual([]);
  });

  it('settle a question that was still open', async () => {
    const id = await between('lena', 'maya');
    await say('lena', id, 'Hello');
    await chat.prisma.$transaction((tx) => chat.postCard(tx, { fromId: 'maya', toId: 'lena', line: 'Flowers', card: { card: 'cheer' } }));
    await say('lena', id, 'Oh!');
  });
});

it('pages through a long chat both ways and around a place', async () => {
  const id = await between('maya', 'sam');
  await chat.prisma.message.createMany({ data: Array.from({ length: 100 }, (_, i) => ({ channelId: id, authorId: 'sam', content: `m${i + 1}`, messageSequence: i + 1 })) });
  await chat.prisma.channel.update({ where: { id }, data: { messageCounter: 100 } });
  const seqs = async (where: object) => { const page = await chat.page(who.maya, id, where); return [page.messages[0].seq, page.messages.at(-1)!.seq, page.messages.length, page.older, page.newer]; };
  expect(await seqs({})).toEqual([61, 100, 40, true, false]);
  expect(await seqs({ before: 61 })).toEqual([21, 60, 40, true, true]);
  expect(await seqs({ before: 21 })).toEqual([1, 20, 20, false, true]);
  expect(await seqs({ after: 20 })).toEqual([21, 60, 40, true, true]);
  expect(await seqs({ after: 80 })).toEqual([81, 100, 20, true, false]);
  expect(await seqs({ around: 50 })).toEqual([31, 70, 40, true, true]);
  const found = await chat.search(who.maya, 'm9', id);
  expect([found.total, found.messages[0].seq]).toEqual([11, 99]);
  expect((await chat.search(who.maya, '%')).messages).toEqual([]);
});
