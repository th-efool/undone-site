import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import type { ChatMessage, ChatPerson, FilePart, PollPart, Service, ServiceKind } from '@/src/modules/messaging/shared/chat';
import { pending, type Chat, type Me } from './access';
import { peopleById, personSelect, toPerson } from './people';

/** What lies in `Message.data`. */
export interface PollData { question: string; options: string[]; hidden: boolean; many: boolean; quiz: { right: number; why: string | null } | null; closed: boolean }
export interface ServiceData { what: ServiceKind; whom?: string[]; text?: string | null; /** `pinned`: which message. */ of?: string }

/** Messages of a chat that exist for me. */
export const visible = (me: Me, chat: Chat, seq: { gt?: number; gte?: number; lt?: number; lte?: number } = {}) => ({
  channelId: chat.id, messageSequence: { ...seq, gt: Math.max(chat.floor, seq.gt ?? 0) }, hiddenFor: { none: { userId: me.id } },
}) satisfies Prisma.MessageWhereInput;

const files = { where: { status: 'READY' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } satisfies Prisma.Message$attachmentsArgs;
const include = (me: Me) => ({
  author: { select: personSelect },
  attachments: files,
  reactions: { orderBy: { createdAt: 'asc' }, include: { user: { select: personSelect } } },
  votes: { orderBy: { createdAt: 'asc' }, include: { user: { select: personSelect } } },
  replyTo: { include: { author: { select: personSelect }, attachments: { ...files, take: 1 }, hiddenFor: { where: { userId: me.id } } } },
}) satisfies Prisma.MessageInclude;
export type MessageRow = Prisma.MessageGetPayload<{ include: ReturnType<typeof include> }>;
type FileRow = MessageRow['attachments'][number];

export const loadMessages = (me: Me, args: Omit<Prisma.MessageFindManyArgs, 'include' | 'select'>): Promise<MessageRow[]> => prisma.message.findMany({ ...args, include: include(me) });

export const toFile = ({ id, filename, mediaType, byteLength, width, height }: FileRow): FilePart => ({ id, name: filename, type: mediaType, bytes: byteLength, url: `/api/chat/files/${id}`, width, height });
export const toVoice = (file: FileRow | undefined): ChatMessage['voice'] => file ? { url: `/api/chat/files/${file.id}`, seconds: file.seconds ?? 0, wave: file.wave } : null;
export const isImage = (type: string) => type.startsWith('image/');

export function toService(data: unknown, author: ChatPerson, people: Map<string, ChatPerson>): Service {
  const { what, whom = [], text = null } = data as ServiceData;
  return { what, who: author, whom: whom.flatMap((id) => people.get(id) ?? []), text };
}
function toPoll(me: Me, data: PollData, votes: MessageRow['votes']): PollPart {
  const voted = votes.some(({ userId }) => userId === me.id);
  // A quiz gives nothing away, not even what others picked, before I have answered.
  const told = !data.quiz || voted || data.closed;
  return {
    question: data.question, hidden: data.hidden, many: data.many, closed: data.closed, total: new Set(votes.map(({ userId }) => userId)).size,
    quiz: data.quiz && (told ? data.quiz : { right: null, why: null }),
    options: data.options.map((text, index) => {
      const mine = votes.filter(({ option }) => option === index);
      return { text, votes: told ? mine.length : 0, mine: mine.some(({ userId }) => userId === me.id), who: data.hidden || !told ? [] : mine.slice(0, 3).map(({ user }) => toPerson(user)) };
    }),
  };
}
function toReactions(me: Me, rows: MessageRow['reactions']): ChatMessage['reactions'] {
  const all = new Map<string, ChatMessage['reactions'][number]>();
  for (const { emoji, user } of rows) {
    const one = all.get(emoji) ?? { emoji, count: 0, mine: false, who: [] };
    one.count += 1;
    one.mine ||= user.id === me.id;
    if (one.who.length < 3) one.who.push(toPerson(user));
    all.set(emoji, one);
  }
  return [...all.values()];
}

/** How far the furthest of the others has read. Somebody who has not said yes tells nothing. */
export async function readByOthers(me: Me, chats: Chat[]): Promise<Map<string, number>> {
  const ids = chats.filter((chat) => !pending(chat)).map(({ id }) => id);
  if (!ids.length) return new Map();
  const rows = await prisma.channelUserState.groupBy({ by: ['channelId'], where: { channelId: { in: ids }, userId: { not: me.id } }, _max: { lastReadSequence: true } });
  return new Map([...rows.map((row): [string, number] => [row.channelId, row._max.lastReadSequence ?? 0]), ...chats.filter(({ kind }) => kind === 'SAVED').map(({ id }): [string, number] => [id, Infinity])]);
}

/** Messages of one chat as I see them. */
export async function toMessages(me: Me, chat: Chat, rows: MessageRow[]): Promise<ChatMessage[]> {
  if (!rows.length) return [];
  const [people, read] = await Promise.all([
    peopleById(rows.flatMap((row) => [...row.mentions, ...(row.forwardedFromId ? [row.forwardedFromId] : []), ...(row.kind === 'SERVICE' && row.data ? (row.data as unknown as ServiceData).whom ?? [] : [])])),
    readByOthers(me, [chat]).then((all) => all.get(chat.id) ?? 0),
  ]);
  return rows.map((row): ChatMessage => {
    const kind = row.kind as ChatMessage['kind'];
    const gone = row.deletedAt !== null;
    const author = toPerson(row.author);
    const mine = row.authorId === me.id;
    const quote = row.replyTo;
    const quoteGone = quote !== null && (quote.deletedAt !== null || quote.messageSequence <= chat.floor || quote.hiddenFor.length > 0);
    return {
      id: row.id, chatId: chat.id, seq: row.messageSequence, clientId: mine ? row.clientRequestId : null, kind, author, mine, gone,
      text: gone || kind === 'POLL' || kind === 'SERVICE' ? '' : row.content,
      at: row.createdAt.toISOString(), editedAt: gone ? null : row.editedAt?.toISOString() ?? null,
      replyTo: quote && {
        id: quote.id, seq: quote.messageSequence, author: toPerson(quote.author), kind: quote.kind as ChatMessage['kind'], gone: quoteGone, text: quoteGone ? '' : quote.content,
        image: quoteGone ? null : quote.attachments.filter(({ mediaType }) => isImage(mediaType)).map((file) => toFile(file).url)[0] ?? null,
      },
      forwardedFrom: (row.forwardedFromId && people.get(row.forwardedFromId)) || null,
      files: gone || kind === 'VOICE' ? [] : row.attachments.map(toFile),
      voice: gone || kind !== 'VOICE' ? null : toVoice(row.attachments[0]),
      poll: gone || kind !== 'POLL' ? null : toPoll(me, row.data as unknown as PollData, row.votes),
      service: kind === 'SERVICE' ? toService(row.data, author, people) : null,
      card: gone || kind !== 'CARD' ? null : row.data,
      reactions: gone ? [] : toReactions(me, row.reactions),
      pinned: row.isPinned && !gone, silent: row.silent,
      mentions: row.mentions.flatMap((id) => { const username = people.get(id)?.username; return username ? [{ id, username }] : []; }),
      read: mine && row.messageSequence <= read,
    };
  });
}
export const showMessages = async (me: Me, chat: Chat, ids: string[]) => toMessages(me, chat, await loadMessages(me, { where: { ...visible(me, chat), id: { in: ids } }, orderBy: { messageSequence: 'asc' } }));
