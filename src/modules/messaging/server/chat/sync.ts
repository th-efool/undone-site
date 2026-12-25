import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { TYPING_MS } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import type { ChatHome, ChatSync } from '@/src/modules/messaging/shared/chat';
import { asksMe, chatsOf, cohortsOf, type Chat, type Me } from './access';
import { deliverDue } from './messages';
import { HERE_MS, friendsSql, peopleById, presence, tiesWith } from './people';
import { freshFriends, requestsFor } from './requests';
import { listed, toRows, typingIn } from './rows';
import { loadMessages, readByOthers, toMessages, visible } from './view';

/** A change is stamped before its transaction ends, so each question looks back this far again. What was sent already is left out by its mark in the cursor. */
const OVERLAP_MS = 5000;
/** Changed messages in one answer; the next question goes on from there. */
const BATCH = 200;
const MINUTE = 60_000;

/** One thing that moved: which, and what makes this move different from the last one. */
interface News { what: 'now' | 'me' | 'chat' | 'shape' | 'mine' | 'read' | 'left' | 'lost' | 'invite' | 'tie' | 'message' | 'due' | 'typing' | 'here'; id: string; at: Date; mark: string }

/** Everything that moved for me since then, in one question. Every part of it reads an index of mine; when nothing moved, this is all a sync does. */
const newsSince = (me: Me, since: Date, open: string | null) => prisma.$queryRaw<News[]>(Prisma.sql`
  WITH clock AS (SELECT (now() AT TIME ZONE 'UTC')::timestamp(3) AS now),
  mine AS (
    SELECT c.id, c."updatedAt", v.id AS talk, v."updatedAt" AS shaped, v."askedId" AS asked FROM conversation_participants p JOIN conversations v ON v.id = p."conversationId" JOIN channels c ON c."conversationId" = v.id WHERE p."userId" = ${me.id} AND p."leftAt" IS NULL
    UNION ALL SELECT c.id, c."updatedAt", NULL, NULL, NULL FROM communities m JOIN channels c ON c."communityId" = m.id WHERE m."chatEnabled" AND m."cohortId" IN (${cohortsOf(me)})
  ),
  news AS (
    SELECT 'chat' AS what, id, "updatedAt" AS at, "updatedAt"::text AS mark FROM mine WHERE "updatedAt" > ${since}
    UNION ALL SELECT 'shape', id, shaped, shaped::text FROM mine WHERE shaped > ${since}
    UNION ALL SELECT 'mine', s."channelId", s."updatedAt", s."updatedAt"::text FROM mine JOIN channel_user_states s ON s."channelId" = mine.id AND s."userId" = ${me.id} WHERE s."updatedAt" > ${since}
    UNION ALL SELECT 'read', s."channelId", s."updatedAt", s."userId" || s."lastReadSequence" FROM mine JOIN channel_user_states s ON s."channelId" = mine.id WHERE mine.asked IS NULL AND (mine.talk IS NOT NULL OR mine.id = ${open}::text) AND s."userId" <> ${me.id} AND s."updatedAt" > ${since}
    UNION ALL SELECT 'typing', s."channelId", s."typingAt", s."userId" || (s."typingAt" > clock.now - ${TYPING_MS} * interval '1 ms') FROM clock, mine JOIN channel_user_states s ON s."channelId" = mine.id WHERE mine.asked IS NULL AND (mine.talk IS NOT NULL OR mine.id = ${open}::text) AND s."userId" <> ${me.id} AND s."typingAt" > ${new Date(since.getTime() - TYPING_MS)}
    UNION ALL SELECT 'left', c.id, p."leftAt", p."leftAt"::text FROM conversation_participants p JOIN channels c ON c."conversationId" = p."conversationId" WHERE p."userId" = ${me.id} AND p."leftAt" > ${since}
    UNION ALL SELECT 'lost', ${open}::text, clock.now, '' FROM clock WHERE ${open}::text IS NOT NULL AND NOT EXISTS (SELECT 1 FROM mine WHERE id = ${open}::text)
    UNION ALL SELECT 'invite', id, "updatedAt", "updatedAt"::text FROM conversation_invitations WHERE "inviteeId" = ${me.id} AND "updatedAt" > ${since}
    UNION ALL SELECT 'tie', CASE WHEN "followerId" = ${me.id} THEN "followeeId" ELSE "followerId" END, "acceptedAt", 'follow' || "acceptedAt" FROM follows WHERE (("followerId" = ${me.id}) OR ("followeeId" = ${me.id})) AND "acceptedAt" > ${since}
    UNION ALL SELECT 'tie', CASE WHEN "lowId" = ${me.id} THEN "highId" ELSE "lowId" END, "acceptedAt", 'friend' || "acceptedAt" FROM friendships WHERE (("lowId" = ${me.id}) OR ("highId" = ${me.id})) AND "acceptedAt" > ${since}
    UNION ALL SELECT 'tie', CASE WHEN "blockerId" = ${me.id} THEN "blockedId" ELSE "blockerId" END, "createdAt", 'block' || "createdAt" FROM user_blocks WHERE (("blockerId" = ${me.id}) OR ("blockedId" = ${me.id})) AND "createdAt" > ${since}
    UNION ALL (SELECT 'message', m.id, m."updatedAt", m."updatedAt"::text FROM messages m WHERE m."channelId" = ${open}::text AND m."updatedAt" > ${since} ORDER BY m."updatedAt" LIMIT ${BATCH})
    UNION ALL SELECT 'due', d."channelId", d."sendAt", d.id FROM clock, mine JOIN scheduled_messages d ON d."channelId" = mine.id WHERE d."sendAt" <= clock.now
    UNION ALL SELECT 'here', h."userId", h."hereAt", (h."hereAt" > clock.now - ${HERE_MS} * interval '1 ms')::text FROM clock, social_profiles h WHERE h."hereAt" > ${new Date(since.getTime() - HERE_MS)} AND h."userId" IN (
      ${friendsSql(me.id)} UNION SELECT q."userId" FROM mine JOIN conversations v ON v.id = mine.talk AND v.kind = 'DIRECT' AND v."askedId" IS NULL JOIN conversation_participants q ON q."conversationId" = v.id AND q."userId" <> ${me.id})
  )
  SELECT 'now' AS what, '' AS id, now AS at, '' AS mark FROM clock
  UNION ALL SELECT 'me', "userId", COALESCE("hereAt", 'epoch'::timestamp), '' FROM social_profiles WHERE "userId" = ${me.id}
  UNION ALL SELECT * FROM news`);

/** Short enough to travel in the address. */
const hash = ({ what, id, mark }: News) => {
  let sum = 0x811c9dc5;
  for (const letter of what + id + mark) sum = Math.imul(sum ^ letter.charCodeAt(0), 0x01000193) >>> 0;
  return sum.toString(36);
};
/** `<database time>~<marks of what lies in the overlap and was sent>`. */
const readCursor = (cursor: string) => {
  const [at, marks = ''] = cursor.split('~');
  const time = new Date(at);
  return { since: new Date((Number.isNaN(time.getTime()) ? Date.now() : time.getTime()) - OVERLAP_MS), sent: new Set(marks.split('.')) };
};

/** At most one write a minute per person. */
async function signOfLife(me: Me, news: News[]) {
  const [now, mine] = [news.find(({ what }) => what === 'now')!, news.find(({ what }) => what === 'me')];
  if (!me.guest && mine && now.at.getTime() - mine.at.getTime() > MINUTE) await prisma.socialProfile.updateMany({ where: { userId: me.id }, data: { hereAt: now.at } });
}

export async function home(me: Me): Promise<ChatHome> {
  const news = await newsSince(me, new Date(), null);
  await signOfLife(me, news);
  const due = news.filter(({ what }) => what === 'due').map(({ id }) => id);
  if (due.length) await deliverDue(due);
  const chats = await settled(await chatsOf(me));
  const [people, rows, fresh, requests] = await Promise.all([peopleById([me.id]), toRows(me, chats.filter((chat) => !asksMe(chat))), freshFriends(me, chats), requestsFor(me, chats)]);
  const byId = new Map(chats.map((chat) => [chat.id, chat]));
  return { me: people.get(me.id)!, guest: me.guest, chats: rows.filter((row) => listed(byId.get(row.id)!, row)), fresh, requests, cursor: news.find(({ what }) => what === 'now')!.at.toISOString() };
}

/** Somebody who asked and is followed back needs no answer any more: writes that down once. */
async function settled(chats: Chat[]): Promise<Chat[]> {
  const over = chats.filter((chat) => chat.askedId && (chat.friend || (chat.askedId === chat.other ? chat.followsMe : chat.following)));
  if (over.length) await prisma.conversation.updateMany({ where: { id: { in: over.map(({ conversationId }) => conversationId!) } }, data: { askedId: null, declinedAt: null } });
  return chats.map((chat) => (over.includes(chat) ? { ...chat, askedId: null, declinedAt: null } : chat));
}

export async function sync(me: Me, cursor: string, open: string | null): Promise<ChatSync> {
  const { since, sent } = readCursor(cursor);
  let all = await newsSince(me, since, open);
  await signOfLife(me, all);
  const due = all.filter(({ what }) => what === 'due').map(({ id }) => id);
  if (due.length) {
    await deliverDue(due);
    all = await newsSince(me, since, open);
  }
  const found = all.filter(({ what }) => what !== 'now' && what !== 'me' && what !== 'due');
  const messages = found.filter(({ what }) => what === 'message');
  const at = messages.length === BATCH ? messages.at(-1)!.at : all.find(({ what }) => what === 'now')!.at;
  const answer: ChatSync = { cursor: `${at.toISOString()}${found.length ? `~${found.map(hash).join('.')}` : ''}` };

  const news = found.filter((one) => !sent.has(hash(one)));
  if (!news.length) return answer;
  const ids = (...kinds: News['what'][]) => new Set(news.filter(({ what }) => kinds.includes(what)).map(({ id }) => id));
  const moved = ids('chat', 'shape', 'mine', 'read');
  const ties = ids('tie');
  const reshaped = ties.size > 0 || ids('shape', 'invite', 'left').size > 0;
  const typing = ids('typing');

  // Who asks and who is new depends on every chat; anything else only on the ones that moved.
  const chats = await settled(await chatsOf(me, reshaped ? undefined : [...new Set([...moved, ...typing, ...(open ? [open] : [])])]));
  let gone = [...ids('left', 'lost')].filter((id) => !chats.some((chat) => chat.id === id));
  const touched = chats.filter((chat) => moved.has(chat.id) || (chat.other && ties.has(chat.other)));
  if (touched.length) {
    const rows = await toRows(me, touched);
    const inList = (id: string) => listed(chats.find((chat) => chat.id === id)!, rows.find((row) => row.id === id)!);
    const shown = rows.filter(({ id }) => inList(id));
    if (shown.length) answer.chats = shown;
    // Deleted on another device. Somebody asking to talk waits elsewhere, and a chat nobody has written in yet is not listed either; both may be open.
    gone = [...gone, ...touched.filter((chat) => chat.counter > 0 && !asksMe(chat) && !inList(chat.id)).map(({ id }) => id)];
  }
  if (gone.length) answer.goneChats = gone;
  if (reshaped) [answer.fresh, answer.requests] = await Promise.all([freshFriends(me, chats), requestsFor(me, chats)]);
  if (typing.size) {
    const now = await typingIn(me, [...typing]);
    answer.typing = [...typing].map((chatId) => ({ chatId, people: now.get(chatId) ?? [] }));
  }
  const here = [...ids('here')];
  if (here.length) {
    const [profiles, standing] = await Promise.all([prisma.socialProfile.findMany({ where: { userId: { in: here } }, select: { userId: true, hereAt: true, privacy: true } }), tiesWith(me.id, here)]);
    answer.here = profiles.map((profile) => ({ id: profile.userId, ...presence(standing.get(profile.userId), profile) }));
  }
  const room = chats.find(({ id }) => id === open);
  if (room) await intoRoom(me, room, answer, news);
  return answer;
}

/** What changed in the chat I am looking at. */
async function intoRoom(me: Me, chat: Chat, answer: ChatSync, news: News[]) {
  const changed = news.filter(({ what }) => what === 'message').map(({ id }) => id);
  if (news.some(({ what, id }) => what === 'read' && id === chat.id)) {
    // Somebody read on: my last messages get their second tick.
    const read = (await readByOthers(me, [chat])).get(chat.id) ?? 0;
    changed.push(...(await prisma.message.findMany({ where: { channelId: chat.id, authorId: me.id, messageSequence: { lte: read }, kind: { not: 'SERVICE' } }, orderBy: { messageSequence: 'desc' }, take: 40, select: { id: true } })).map(({ id }) => id));
  }
  if (changed.length) {
    const rows = await loadMessages(me, { where: { ...visible(me, chat), id: { in: changed } }, orderBy: { messageSequence: 'asc' } });
    if (rows.length) answer.messages = await toMessages(me, chat, rows);
  }
  if (news.some(({ what, id }) => what === 'mine' && id === chat.id)) {
    const hidden = await prisma.messageHidden.findMany({ where: { userId: me.id, message: { channelId: chat.id } }, orderBy: { message: { messageSequence: 'desc' } }, take: BATCH, select: { messageId: true } });
    if (hidden.length) answer.hidden = hidden.map(({ messageId }) => messageId);
  }
}
