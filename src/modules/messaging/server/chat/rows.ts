import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { TYPING_MS } from '@/src/server/infrastructure/db/postgres/repositories/chatCards.repo';
import { PLACES, type ChatMessage, type ChatPerson, type ChatRow, type Place } from '@/src/modules/messaging/shared/chat';
import { asksMe, closed, pending, type Chat, type Me } from './access';
import { AWAY, peopleById, personSelect, presence, toPerson, type PersonRow } from './people';
import { isImage, readByOthers, toFile, toService, type ServiceData } from './view';

const FACES = 4;
/** Nobody counts further than this. */
const UNREAD = 999;
const group = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]));

interface Tail { id: string; last: string | null; unread: number; mentioned: boolean }
/** The last words and what is new, for all of them at once. */
const tails = (me: Me, chats: Chat[]) => prisma.$queryRaw<Tail[]>`
  SELECT v.id, l.id AS last, n.unread, n.mentioned
  FROM unnest(${chats.map(({ id }) => id)}::text[], ${chats.map(({ floor }) => floor)}::int[], ${chats.map(({ floor, read }) => Math.max(floor, read))}::int[]) AS v(id, floor, read)
  LEFT JOIN LATERAL (
    SELECT m.id FROM messages m WHERE m."channelId" = v.id AND m."messageSequence" > v.floor AND m."deletedAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h."messageId" = m.id AND h."userId" = ${me.id})
    ORDER BY m."messageSequence" DESC LIMIT 1
  ) l ON true
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS unread, COALESCE(bool_or(${me.id} = ANY(x.mentions)), false) AS mentioned FROM (
      SELECT m.mentions FROM messages m WHERE m."channelId" = v.id AND m."messageSequence" > v.read AND m."authorId" <> ${me.id} AND m.kind <> 'SERVICE' AND m."deletedAt" IS NULL
        AND NOT EXISTS (SELECT 1 FROM message_hidden h WHERE h."messageId" = m.id AND h."userId" = ${me.id})
      ORDER BY m."messageSequence" DESC LIMIT ${UNREAD}
    ) x
  ) n`;

type Member = PersonRow & { chat: string; total: number };
/** The first few of each group, me last. */
const facesOf = (me: Me, conversationIds: string[]) => conversationIds.length ? prisma.$queryRaw<Member[]>`
  SELECT q."conversationId" AS chat, q.total, u.id, u.name, u.username, u.image FROM (
    SELECT p."conversationId", p."userId", row_number() OVER (PARTITION BY p."conversationId" ORDER BY p."userId" = ${me.id}, p."joinedAt", p."userId") AS n, (count(*) OVER (PARTITION BY p."conversationId"))::int AS total
    FROM conversation_participants p WHERE p."conversationId" = ANY(${conversationIds}::text[]) AND p."leftAt" IS NULL
  ) q JOIN users u ON u.id = q."userId" WHERE q.n <= ${FACES} ORDER BY q.n` : [];

/** Who is writing right now, by chat. */
export async function typingIn(me: Me, chatIds: string[]): Promise<Map<string, ChatPerson[]>> {
  const all = new Map<string, ChatPerson[]>();
  if (!chatIds.length) return all;
  const rows = await prisma.channelUserState.findMany({ where: { channelId: { in: chatIds }, userId: { not: me.id }, typingAt: { gt: new Date(Date.now() - TYPING_MS) } }, select: { channelId: true, user: { select: personSelect } }, take: 50 });
  for (const { channelId, user } of rows) all.set(channelId, [...(all.get(channelId) ?? []), toPerson(user)]);
  return all;
}

/** Whether a chat belongs in my list: not one nobody wrote in, one I deleted, or one that still asks me. */
export const listed = (chat: Chat, row: ChatRow) =>
  chat.kind === 'GROUP' || chat.kind === 'COHORT' || (chat.counter > 0 && !asksMe(chat) && !(row.archived && !row.last));

export async function toRows(me: Me, chats: Chat[]): Promise<ChatRow[]> {
  if (!chats.length) return [];
  const quiet = new Set(chats.filter(pending).map(({ id }) => id));
  const [ends, read, faces, others, cohorts, typing] = await Promise.all([
    tails(me, chats).then(group),
    readByOthers(me, chats),
    facesOf(me, chats.flatMap(({ kind, conversationId }) => (kind === 'GROUP' ? conversationId! : []))),
    prisma.user.findMany({ where: { id: { in: chats.flatMap(({ other }) => other ?? []) } }, select: { ...personSelect, socialProfile: { select: { hereAt: true, privacy: true } } } }).then(group),
    prisma.cohortMember.groupBy({ by: ['cohortId'], where: { cohortId: { in: chats.flatMap(({ cohortId }) => cohortId ?? []) } }, _count: true }).then((rows) => new Map(rows.map((row) => [row.cohortId, row._count]))),
    typingIn(me, chats.filter(({ id }) => !quiet.has(id)).map(({ id }) => id)),
  ]);
  const lasts = group(await prisma.message.findMany({ where: { id: { in: [...ends.values()].flatMap(({ last }) => last ?? []) } }, include: { author: { select: personSelect }, attachments: { where: { status: 'READY' }, orderBy: { createdAt: 'asc' } } } }));
  const named = await peopleById([...lasts.values()].flatMap(({ kind, data }) => (kind === 'SERVICE' && data ? (data as unknown as ServiceData).whom ?? [] : [])));

  return chats.map((chat): ChatRow => {
    const end = ends.get(chat.id)!;
    const last = end.last ? lasts.get(end.last) : undefined;
    const other = chat.other ? others.get(chat.other) : undefined;
    const members = faces.filter((face) => face.chat === chat.conversationId);
    const waiting = pending(chat) && !asksMe(chat);
    const why = closed(me, chat);
    const kind = last?.kind as ChatMessage['kind'];
    const author = last && toPerson(last.author);
    const place = [chat.myPlace, chat.place].find((one): one is Place => PLACES.includes(one as Place));
    return {
      id: chat.id, kind: chat.kind,
      title: chat.kind === 'SAVED' ? 'My notes' : chat.kind === 'DIRECT' ? (other ? toPerson(other).fullName : 'Somebody who left') : chat.title || 'Group',
      image: chat.kind === 'DIRECT' ? other?.image ?? null : chat.image,
      person: other ? { ...toPerson(other), ...(quiet.has(chat.id) ? AWAY : presence(chat, other.socialProfile)), friend: chat.friend, blocked: chat.blocked } : null,
      faces: members.filter(({ id }) => id !== me.id).map(toPerson),
      members: chat.kind === 'GROUP' ? members[0]?.total ?? 1 : chat.cohortId ? cohorts.get(chat.cohortId) ?? 1 : chat.kind === 'SAVED' ? 1 : 2,
      last: last && author ? {
        id: last.id, kind, author, mine: last.authorId === me.id, at: last.createdAt.toISOString(), read: last.authorId === me.id && last.messageSequence <= (read.get(chat.id) ?? 0),
        text: kind === 'SERVICE' ? '' : last.content.slice(0, 200), service: kind === 'SERVICE' ? toService(last.data, author, named) : null,
        files: last.attachments.length, image: last.attachments.filter(({ mediaType }) => isImage(mediaType)).map((file) => toFile(file).url)[0] ?? null,
      } : null,
      unread: end.unread, mentioned: end.mentioned, markedUnread: chat.markedUnread, pinned: chat.pinned,
      mutedUntil: chat.mutedUntil && chat.mutedUntil > new Date() ? chat.mutedUntil.toISOString() : null, archived: chat.archivedAt !== null, draft: chat.draft,
      place: place ?? 'canal', typing: typing.get(chat.id) ?? [], canWrite: why === null, closed: why, waiting,
      movedAt: (last?.createdAt ?? chat.joinedAt).toISOString(),
    };
  });
}
export const toRow = async (me: Me, chat: Chat) => (await toRows(me, [chat]))[0];
