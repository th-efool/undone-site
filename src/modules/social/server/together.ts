import 'server-only';
import { after } from 'next/server';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { changeCard, directKey, postCard } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { PLACES, SOCIAL_PATH, type Place as Scene } from '@/src/modules/messaging/shared/chat';
import { TOGETHER, type Running, type Seat, type SocialCard, type TogetherAction } from '@/src/modules/social/shared/cards';
import { addDays, dayIn } from '@/src/modules/social/shared/rules';
import { checkBadgesLater } from './badges';
import { chatLink } from './cards';
import { showUp, thank } from './days';
import { SocialError, blockedWith, firstName, friendOf, lockProfile, pair, personSelect, tell, wasHere, wornBy, type Tx } from './people';

const MINUTE = 60_000;
/** Later than this nobody sits down any more. */
const LAST_CALL = 2 * MINUTE;
/** This long at the same clock, and two friends have spent an evening side by side. */
export const BESIDE = 5 * MINUTE;
/** Whoever is back this soon after it rang was there all along: a phone next to the washing up gives no sign of life. */
const BACK = 30 * MINUTE;
/** For this long a clock that rang still asks how it went. */
const ASKS = 180 * MINUTE;
const STARTS_AN_HOUR = 10;

type Of<A extends TogetherAction['action']> = Extract<TogetherAction, { action: A }>;

const withSeats = (now: Date) => {
  // What a friend picked for them to wear today, whatever day it is where they are.
  const today = now.toISOString().slice(0, 10);
  return {
    seats: {
      orderBy: { joinedAt: 'asc' },
      include: {
        user: {
          select: {
            ...personSelect, socialProfile: { select: { look: true, timezone: true } },
            parcels: { where: { kind: 'OUTFIT', day: { gte: addDays(today, -1), lte: addDays(today, 1) } }, orderBy: { createdAt: 'desc' }, select: { item: true, day: true } },
          },
        },
      },
    },
  } satisfies Prisma.TogetherInclude;
};
type Clock = Prisma.TogetherGetPayload<{ include: ReturnType<typeof withSeats> }>;
const read = (db: Tx, id: string, now = new Date()): Promise<Clock | null> => db.together.findUnique({ where: { id }, include: withSeats(now) });

type Times = { joinedAt: Date; seenAt: Date; leftAt: Date | null };
/** From when to when somebody was there: until it rang, they stood up, or the last sign of life of whoever just went silent. */
export function stay(endsAt: Date, { joinedAt, seenAt, leftAt }: Times): { from: number; to: number; long: number } {
  const silent = endsAt.getTime() - seenAt.getTime() > TOGETHER.goneMs;
  const from = joinedAt.getTime();
  const to = Math.min(endsAt.getTime(), (leftAt ?? (silent ? seenAt : endsAt)).getTime());
  return { from, to, long: Math.max(0, to - from) };
}

function toSeat({ endsAt }: Clock, { user, doing, went, leftAt, seenAt }: Clock['seats'][number], now: Date): Seat {
  const { look, timezone = 'UTC' } = user.socialProfile ?? {};
  const gone = (leftAt !== null && leftAt < endsAt) || Math.min(now.getTime(), endsAt.getTime()) - (leftAt ?? seenAt).getTime() > TOGETHER.goneMs;
  return {
    userId: user.id, name: firstName(user), look: wornBy(user.id, look, user.parcels.find(({ day }) => day === dayIn(timezone, now))?.item),
    doing, left: gone && !went, went: went as Seat['went'],
  };
}
const facts = (clock: Clock, now: Date) => ({
  id: clock.id, minutes: clock.minutes, place: clock.place as Scene, startedAt: clock.startedAt.toISOString(), endsAt: clock.endsAt.toISOString(), seats: clock.seats.map((seat) => toSeat(clock, seat, now)),
});
const cardOf = (clock: Clock, now = new Date()): SocialCard => ({ card: 'together', ...facts(clock, now), over: clock.closedAt !== null });
const lineOf = ({ minutes }: { minutes: number }) => `${minutes} minutes together`;
export const toRunning = (clock: Clock, userId: string, now = new Date()): Running => ({
  ...facts(clock, now), hostId: clock.hostId, chatId: clock.channelId, mine: clock.seats.some((seat) => seat.userId === userId && !seat.leftAt),
});
/** The clock for somebody at it, also after they said how it went. Whoever left has none. */
const mineOf = (clock: Clock | null, userId: string) => {
  const seat = clock?.seats.find((one) => one.userId === userId);
  return clock && seat && (!seat.leftAt || seat.went) ? toRunning(clock, userId) : null;
};

/** Changes a clock while nobody else can, and its card with it. */
const change = (id: string, how: (tx: Tx, clock: Clock) => Promise<unknown>) => prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM togethers WHERE id = ${id} FOR UPDATE`;
  const before = await read(tx, id);
  if (!before) throw new SocialError('That one is gone.', 404);
  await how(tx, before);
  const now = (await read(tx, id))!;
  if (now.messageId) await changeCard(tx, now.messageId, cardOf(now));
  return now;
});

/**
 * Ends a clock that rang, or that everybody has left. Whoever asks first after that does it, and only one of them: days, evenings
 * side by side and the card go through together or not at all. True when it was us.
 */
export async function close(id: string, now = new Date()): Promise<boolean> {
  const counted = await prisma.$transaction(async (tx) => {
    const { count } = await tx.together.updateMany({ where: { id, closedAt: null, OR: [{ endsAt: { lte: now } }, { seats: { none: { leftAt: null } } }] }, data: { closedAt: now } });
    if (!count) return null;
    const clock = (await read(tx, id, now))!;
    const stays = clock.seats.map((seat) => ({ userId: seat.userId, zone: seat.user.socialProfile?.timezone ?? 'UTC', ...stay(clock.endsAt, seat) }))
      // Always the same order, so that two clocks with the same people cannot block each other.
      .sort((a, b) => (a.userId < b.userId ? -1 : 1));
    const days = [];
    for (const { userId, from, to, long } of stays) if (long >= TOGETHER.counts * MINUTE) days.push(await showUp(tx, userId, from, to));

    const pairs = stays.flatMap((low, index) => stays.slice(index + 1).flatMap((high) => {
      const until = Math.min(low.to, high.to);
      return until - Math.max(low.from, high.from) >= BESIDE ? [{ ...pair(low.userId, high.userId), day: dayIn(low.zone, new Date(until)) }] : [];
    }));
    const friends = pairs.length ? await tx.friendship.findMany({ where: { acceptedAt: { not: null }, OR: pairs.map(({ lowId, highId }) => ({ lowId, highId })) }, select: { lowId: true, highId: true } }) : [];
    const evenings = pairs.filter(({ lowId, highId }) => friends.some((row) => row.lowId === lowId && row.highId === highId));
    await tx.sideBySide.createMany({ data: evenings, skipDuplicates: true });

    if (clock.messageId) await changeCard(tx, clock.messageId, cardOf(clock, now));
    else if (clock.seats.length === 2 && evenings.length) {
      // It was open to everybody and one friend came: the print belongs in the chat of the two.
      const { lowId, highId } = evenings[0];
      const { messageId, channelId } = await postCard(tx, { fromId: clock.hostId, toId: clock.hostId === lowId ? highId : lowId, line: lineOf(clock), card: cardOf(clock, now), silent: true });
      await tx.together.update({ where: { id }, data: { messageId, channelId } });
    }
    return { days, beside: evenings.flatMap(({ lowId, highId }) => [lowId, highId]) };
  });
  if (!counted) return false;
  for (const day of counted.days) await thank(day);
  if (counted.beside.length) checkBadgesLater(...counted.beside);
  return true;
}
/** Somebody stood up: the clock ends if they were the last one, otherwise its card says so. */
const afterLeaving = async (id: string) => { if (!(await close(id))) await change(id, async () => undefined); };

/** Whoever sits down somewhere stands up everywhere else. Their profile is held, so that two starts at once take turns. */
async function standUpElsewhere(tx: Tx, userId: string, now: Date, here?: string) {
  await lockProfile(tx, userId);
  const left = await tx.togetherSeat.updateManyAndReturn({
    where: { userId, leftAt: null, together: { closedAt: null, endsAt: { gt: now } }, ...(here && { togetherId: { not: here } }) }, data: { leftAt: now }, select: { togetherId: true },
  });
  return left.map(({ togetherId }) => togetherId);
}

const tidy = (doing?: string) => doing?.replace(/\s+/g, ' ').trim().slice(0, TOGETHER.doing) || null;
/** Somebody with an account of their own, whose words others may read. */
async function writer(userId: string, words: string | null) {
  const me = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ...personSelect, email: true, restriction: { select: { expiresAt: true } } } });
  if (isSharedGuestAccount(me)) throw new SocialError('Sign in with your own account first. Everybody shares this one.', 403);
  if (words && me.restriction && (!me.restriction.expiresAt || me.restriction.expiresAt > new Date())) throw new SocialError('You can’t write at the moment.', 403);
  return me;
}

/** Who a clock is started with: a friend, a group I may write in, or nobody in particular. */
async function company(userId: string, { userId: friendId, chatId }: Of<'start'>) {
  if (!friendId && !chatId) return { others: [] as string[], to: null, title: null, place: null };
  const chat = await prisma.conversation.findFirst({
    where: chatId ? { channel: { id: chatId }, participants: { some: { userId, leftAt: null } } } : { directKey: directKey(userId, friendId!) },
    select: { kind: true, title: true, place: true, rules: true, participants: { select: { userId: true, role: true, leftAt: true } } },
  });
  if (chatId && !chat) throw new SocialError('This chat isn’t here any more.', 404);
  if (chat?.kind === 'GROUP') {
    const inside = chat.participants.filter(({ leftAt }) => !leftAt);
    if ((chat.rules as { write?: boolean } | null)?.write === false && inside.find((one) => one.userId === userId)?.role === 'MEMBER') throw new SocialError('Only the people who run this group write here.', 403);
    return { others: inside.map((one) => one.userId).filter((id) => id !== userId), to: { channelId: chatId! }, title: chat.title, place: chat.place };
  }
  const other = friendId ?? chat?.participants.find((one) => one.userId !== userId)?.userId;
  if (!other || other === userId) throw new SocialError('Pick a friend or a group.');
  await friendOf(userId, other);
  return { others: [other], to: { toId: other }, title: null, place: chat?.place };
}

async function start(userId: string, input: Of<'start'>): Promise<Running> {
  const doing = tidy(input.doing);
  const me = await writer(userId, doing);
  const { others, to, title, place } = await company(userId, input);
  const now = new Date();
  if (await prisma.together.count({ where: { hostId: userId, endsAt: { gt: now }, startedAt: { gt: new Date(now.getTime() - 60 * MINUTE) } } }) >= STARTS_AN_HOUR) throw new SocialError('That’s a lot of starts. Finish one first.', 429);

  const { clock, left } = await prisma.$transaction(async (tx) => {
    const left = await standUpElsewhere(tx, userId, now);
    const { id } = await tx.together.create({
      data: {
        hostId: userId, minutes: input.minutes, place: input.place ?? PLACES.find((one) => one === place) ?? PLACES[0], startedAt: now, endsAt: new Date(now.getTime() + input.minutes * MINUTE),
        seats: { create: { userId, doing, joinedAt: now, seenAt: now } },
      },
    });
    const clock = (await read(tx, id, now))!;
    if (!to) return { clock, left };
    const { messageId, channelId } = await postCard(tx, { fromId: userId, ...to, line: lineOf(input), card: cardOf(clock, now) });
    await tx.together.update({ where: { id }, data: { messageId, channelId } });
    return { clock: { ...clock, messageId, channelId }, left };
  });
  for (const id of left) await afterLeaving(id);
  if (clock.channelId) {
    after(() => invite(others, clock.channelId!, { actorId: userId, title: `${firstName(me)} started ${input.minutes} minutes`, body: title ? `In ${title}. Keep them company?` : 'Keep them company?' })
      .catch((error) => console.error('[social] nobody was asked along', error)));
  }
  return toRunning(clock, userId, now);
}
/** Asks a friend or a group along: not who keeps the chat quiet, and nobody twice within the hour. */
async function invite(others: string[], channelId: string, note: { actorId: string; title: string; body: string }) {
  const now = Date.now();
  const [told, quiet, blocked] = await Promise.all([
    prisma.notification.findMany({ where: { userId: { in: others }, actorId: note.actorId, type: 'together', createdAt: { gt: new Date(now - 60 * MINUTE) } }, select: { userId: true } }),
    prisma.channelUserState.findMany({ where: { channelId, userId: { in: others }, mutedUntil: { gt: new Date(now) } }, select: { userId: true } }),
    blockedWith(note.actorId),
  ]);
  const not = new Set([...told, ...quiet].map(({ userId }) => userId));
  for (const id of others) if (!not.has(id) && !blocked.has(id)) await tell(id, { type: 'together', ...note, ref: chatLink(channelId) });
}

async function join(userId: string, { id, doing: words }: Of<'join'>): Promise<Running | null> {
  const doing = tidy(words);
  const me = await writer(userId, doing);
  const wanted = await read(prisma, id);
  if (!wanted) throw new SocialError('That one is gone.', 404);
  await mayJoin(userId, wanted);

  let left: string[] = [];
  let came = false;
  const now = new Date();
  const clock = await change(id, async (tx, { closedAt, endsAt, seats }) => {
    if (closedAt || endsAt.getTime() - now.getTime() < LAST_CALL) throw new SocialError('That one is almost over. Start a new one together.', 409);
    const seat = seats.find((one) => one.userId === userId);
    if (!seat && seats.length >= TOGETHER.seats) throw new SocialError('Every place is taken.', 409);
    left = await standUpElsewhere(tx, userId, now, id);
    came = !seat;
    if (!seat) await tx.togetherSeat.create({ data: { togetherId: id, userId, doing, joinedAt: now, seenAt: now } });
    else {
      await tx.togetherSeat.update({
        where: { togetherId_userId: { togetherId: id, userId } },
        // Back again: the time from before still counts, the time in between does not.
        data: { seenAt: now, ...(doing && { doing }), ...(seat.leftAt && { leftAt: null, went: null, joinedAt: new Date(now.getTime() - (seat.leftAt.getTime() - seat.joinedAt.getTime())) }) },
      });
    }
  });
  for (const other of left) await afterLeaving(other);
  const host = clock.seats.find((seat) => seat.userId === clock.hostId);
  if (came && host && !host.leftAt) {
    await tell(clock.hostId, { type: 'together_joined', actorId: userId, title: `${firstName(me)} joined you`, body: `${Math.round((clock.endsAt.getTime() - now.getTime()) / MINUTE)} minutes to go, side by side.`, ref: clock.channelId ? chatLink(clock.channelId) : SOCIAL_PATH });
  }
  return mineOf(clock, userId);
}
/** Friends of whoever started it, or the people of its group. Nobody ends up next to somebody they blocked. */
async function mayJoin(userId: string, { hostId, channelId, seats }: Clock) {
  const chat = channelId ? await prisma.conversation.findFirst({ where: { channel: { id: channelId }, participants: { some: { userId, leftAt: null } } }, select: { kind: true } }) : null;
  if (channelId && !chat) throw new SocialError('That one is gone.', 404);
  if (chat?.kind !== 'GROUP' && hostId !== userId) await friendOf(userId, hostId);
  if (chat) return;
  const blocked = await blockedWith(userId);
  if (seats.some((seat) => blocked.has(seat.userId))) throw new SocialError('That one is gone.', 404);
}

async function say(userId: string, { id, doing: words }: Of<'say'>) {
  const doing = tidy(words);
  await writer(userId, doing);
  return mineOf(await change(id, (tx, { closedAt }) => {
    if (closedAt) throw new SocialError('That one is over.', 409);
    return tx.togetherSeat.updateMany({ where: { togetherId: id, userId, leftAt: null }, data: { doing } });
  }), userId);
}

async function finish(userId: string, { id, went }: Of<'finish'>) {
  // Counts them as there first, and ends the clock if it has rung.
  await here(userId, id);
  await change(id, (tx, { closedAt, endsAt, seats }) => {
    const seat = seats.find((one) => one.userId === userId);
    if (!seat || (seat.leftAt && seat.leftAt < endsAt && !seat.went)) throw new SocialError('You left this one already.', 409);
    return tx.togetherSeat.update({ where: { togetherId_userId: { togetherId: id, userId } }, data: { went, ...(!closedAt && !seat.leftAt && { leftAt: new Date() }) } });
  });
  await close(id);
  return mineOf(await read(prisma, id), userId);
}

/** Quietly: nobody is told. Once it has rung it means not wanting to say how it went. */
async function leave(userId: string, id: string) {
  const { count } = await prisma.togetherSeat.updateMany({ where: { togetherId: id, userId, leftAt: null }, data: { leftAt: new Date() } });
  if (count) await afterLeaving(id);
  return null;
}

/** A sign of life. Ends the clock when it has rung. */
async function here(userId: string, id: string): Promise<Running | null> {
  const now = new Date();
  await Promise.all([
    prisma.togetherSeat.updateMany({ where: { togetherId: id, userId, leftAt: null, together: { closedAt: null, endsAt: { gt: new Date(now.getTime() - BACK) } } }, data: { seenAt: now } }),
    wasHere(userId, now),
  ]);
  const clock = await read(prisma, id, now);
  const rang = clock && !clock.closedAt && clock.endsAt <= now && await close(id, now);
  return mineOf(rang ? await read(prisma, id) : clock, userId);
}

export function act(userId: string, input: TogetherAction): Promise<Running | null> {
  switch (input.action) {
    case 'start': return start(userId, input);
    case 'join': return join(userId, input);
    case 'say': return say(userId, input);
    case 'finish': return finish(userId, input);
    case 'leave': return leave(userId, input.id);
    case 'here': return here(userId, input.id);
  }
}

/** The clock I sit at, or my newest one that rang and that I have not answered. One small query when there is neither; every page asks. */
export async function myClock(userId: string): Promise<Running | null> {
  const now = Date.now();
  const seats = await prisma.togetherSeat.findMany({
    // Older ones only when nobody has settled them.
    where: { userId, leftAt: null, went: null, joinedAt: { gt: new Date(now - 7 * 24 * 60 * MINUTE) }, together: { OR: [{ closedAt: null }, { endsAt: { gt: new Date(now - ASKS) } }] } },
    orderBy: { joinedAt: 'desc' }, select: { together: { select: { id: true, endsAt: true } } },
  });
  let mine: Running | null = null;
  // The oldest first, so that days are counted in the order they happened. The newest one is the answer.
  for (const { together: { id, endsAt } } of seats.reverse()) {
    if (endsAt.getTime() > now - ASKS) mine = await here(userId, id);
    else await close(id);
  }
  return mine;
}

/** Clocks I sit at or could join: in my chats, and those of friends that are open to everybody. Ends the ones that rang on the way. */
export async function clocksAround(userId: string, friendIds: string[], blocked: ReadonlySet<string>): Promise<Running[]> {
  const now = new Date();
  const known = [userId, ...friendIds];
  const open = await prisma.$queryRaw<{ id: string; rang: boolean }[]>`
    SELECT t.id, t."endsAt" <= ${now} AS rang FROM togethers t LEFT JOIN channels c ON c.id = t."channelId" LEFT JOIN conversations v ON v.id = c."conversationId"
    WHERE t."closedAt" IS NULL AND t."endsAt" > ${new Date(now.getTime() - 7 * 24 * 60 * MINUTE)} AND (
      EXISTS (SELECT 1 FROM together_seats s WHERE s."togetherId" = t.id AND s."userId" = ${userId})
      OR (t."channelId" IS NULL AND t."hostId" = ANY(${known}::text[]))
      OR (EXISTS (SELECT 1 FROM conversation_participants p WHERE p."conversationId" = v.id AND p."userId" = ${userId} AND p."leftAt" IS NULL) AND (v.kind = 'GROUP' OR t."hostId" = ANY(${known}::text[]))))`;
  for (const { id, rang } of open) if (rang) await close(id, now);
  const running = open.filter(({ rang }) => !rang).map(({ id }) => id);
  if (!running.length) return [];
  const clocks = await prisma.together.findMany({ where: { id: { in: running }, closedAt: null }, orderBy: { endsAt: 'asc' }, include: withSeats(now) });
  return clocks.filter(({ channelId, seats }) => channelId || !seats.some((seat) => blocked.has(seat.userId))).map((clock) => toRunning(clock, userId, now));
}
