import 'server-only';
import type { Prisma } from '@/generated/prisma/client';
import type { Shelf, ShelfPage } from '@/src/modules/messaging/shared/chat';
import { enter, type Chat, type Me } from './access';
import { toPerson } from './people';
import { loadMessages, toFile, toVoice, visible } from './view';

const PAGE = 30;
const LINK = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]|*_~`]/g;
const shown: Prisma.ChatAttachmentWhereInput = { OR: [{ mediaType: { startsWith: 'image/' } }, { mediaType: { startsWith: 'video/' } }] };

/** What lies on which shelf. The counts in the panel and the shelf itself both ask here. */
export const shelfWhere = (me: Me, chat: Chat) => ({
  messages: { ...visible(me, chat), deletedAt: null } satisfies Prisma.MessageWhereInput,
  media: { status: 'READY', ...shown } satisfies Prisma.ChatAttachmentWhereInput,
  files: { status: 'READY', NOT: shown, message: { kind: { not: 'VOICE' } } } satisfies Prisma.ChatAttachmentWhereInput,
  links: { kind: 'TEXT', OR: [{ content: { contains: 'http://' } }, { content: { contains: 'https://' } }] } satisfies Prisma.MessageWhereInput,
});

/** Everything of one kind in a chat, newest first, 30 messages at a time. */
export async function loadShelf(me: Me, chatId: string, kind: Shelf, before?: number): Promise<ShelfPage> {
  const chat = await enter(me, chatId);
  const { files, links } = shelfWhere(me, chat);
  const rows = await loadMessages(me, {
    where: {
      ...visible(me, chat, { lt: before }), deletedAt: null,
      ...(kind === 'links' ? links : kind === 'voice' ? { kind: 'VOICE' } : { kind: { not: 'VOICE' }, attachments: { some: kind === 'media' ? { status: 'READY', ...shown } : { status: files.status, NOT: shown } } }),
    },
    orderBy: { messageSequence: 'desc' }, take: PAGE + 1,
  });
  return {
    more: rows.length > PAGE,
    items: rows.slice(0, PAGE).flatMap((row): ShelfPage['items'] => {
      const item = { messageId: row.id, seq: row.messageSequence, at: row.createdAt.toISOString(), author: toPerson(row.author), file: null, link: null, voice: null };
      if (kind === 'voice') return [{ ...item, voice: toVoice(row.attachments[0]) }];
      if (kind === 'links') return [...new Set(row.content.match(LINK) ?? [])].flatMap((url) => (URL.canParse(url) ? [{ ...item, link: { url, host: new URL(url).hostname.replace(/^www\./, ''), text: row.content.slice(0, 200) } }] : []));
      return row.attachments.filter(({ mediaType }) => /^(image|video)\//.test(mediaType) === (kind === 'media')).map((file) => ({ ...item, file: toFile(file) }));
    }),
  };
}
