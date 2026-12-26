import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { SHARED_GUEST_EMAILS } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { readFindable } from '@/src/modules/social/shared/people';
import type { ChatSearch } from '@/src/modules/messaging/shared/chat';
import { rateLimiterService } from '../messaging/rate-limiter.service';
import { asksMe, chatsOf, type Chat, type Me } from './access';
import { ChatError, peopleById, personSelect, tiesWith, toPerson } from './people';
import { listed, toRows } from './rows';

const PAGE = 50;
type Hit = { id: string; chatId: string; seq: number; authorId: string; text: string; at: Date; total: number };

/** Words anywhere in a message, in chats as far as I can see them. `before` is a place in the chat, so it only means something inside one. */
const messagesWith = (me: Me, chats: Chat[], q: string, before?: number) => prisma.$queryRaw<Hit[]>(Prisma.sql`
  WITH hits AS (
    SELECT m.id, m."channelId" AS "chatId", m."messageSequence" AS seq, m."authorId", m.content AS text, m."createdAt" AS at
    FROM unnest(${chats.map(({ id }) => id)}::text[], ${chats.map(({ floor }) => floor)}::int[]) AS v(id, floor)
    JOIN messages m ON m."channelId" = v.id AND m."messageSequence" > v.floor
    WHERE m."deletedAt" IS NULL AND m.kind <> 'SERVICE' AND m.content ILIKE ${`%${q.replace(/[\\%_]/g, '\\$&')}%`}
      AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h."messageId" = m.id AND h."userId" = ${me.id})
  )
  SELECT *, (SELECT count(*)::int FROM hits) AS total FROM hits ${before ? Prisma.sql`WHERE seq < ${before}` : Prisma.empty} ORDER BY at DESC, seq DESC LIMIT ${PAGE}`);

const FOUND = 8;
/** People by the start of a word in their name, or of their username. Whoever switched that off is only there for friends, and by the exact username. */
async function peopleNamed(me: Me, q: string) {
  const handle = q.replace(/^@/, '');
  const people = await prisma.user.findMany({
    where: {
      id: { not: me.id }, NOT: { email: { in: [...SHARED_GUEST_EMAILS] } }, blockedUsers: { none: { blockedId: me.id } }, blockedByUsers: { none: { blockerId: me.id } },
      OR: [{ username: { startsWith: handle, mode: 'insensitive' } }, { name: { startsWith: q, mode: 'insensitive' } }, { name: { contains: ` ${q}`, mode: 'insensitive' } }],
    },
    select: { ...personSelect, socialProfile: { select: { privacy: true } } }, orderBy: { name: 'asc' }, take: FOUND * 3,
  });
  const ties = await tiesWith(me.id, people.map(({ id }) => id));
  return people.filter(({ id, username, socialProfile }) => readFindable(socialProfile?.privacy) || ties.get(id)!.friend || username?.toLowerCase() === handle.toLowerCase()).slice(0, FOUND);
}

export async function search(me: Me, words: string, inside?: string, before?: number): Promise<ChatSearch> {
  const q = words.trim().slice(0, 100);
  if (!q) return { chats: [], people: [], messages: [], total: 0 };
  await rateLimiterService.enforce(`chat:search:${me.id}`, 90, 60);
  const chats = await chatsOf(me, inside ? [inside] : undefined);
  if (inside && !chats.length) throw new ChatError('This chat isn’t here any more.', 404);
  const [rows, people, hits] = await Promise.all([toRows(me, inside ? chats : chats.filter((chat) => !asksMe(chat))), inside || me.guest ? [] : peopleNamed(me, q), messagesWith(me, chats.filter((chat) => inside || !asksMe(chat)), q, before)]);
  const authors = await peopleById(hits.map(({ authorId }) => authorId));
  const titles = new Map(rows.map(({ id, title }) => [id, title]));
  const start = q.toLowerCase();
  return {
    chats: inside ? [] : rows.filter((row) => listed(chats.find(({ id }) => id === row.id)!, row) && ` ${row.title} ${row.person?.username ?? ''}`.toLowerCase().includes(` ${start}`)),
    people: people.map(toPerson),
    messages: hits.map(({ authorId, at, total: _, ...hit }) => ({ ...hit, title: titles.get(hit.chatId) ?? '', author: authors.get(authorId)!, at: at.toISOString() })),
    total: hits[0]?.total ?? 0,
  };
}
