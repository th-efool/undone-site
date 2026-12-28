import 'server-only';
import { Readable } from 'node:stream';
import { after } from 'next/server';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { CHAT_LIMITS, type FilePart } from '@/src/modules/messaging/shared/chat';
import { rateLimiterService } from '../messaging/rate-limiter.service';
import { allows, chatsOf, enter, isOpen, mayWrite, type Me } from './access';
import { PART_BYTES, blobs, newBlob } from './blobs';
import { ChatError } from './people';
import { toFile } from './view';

const DAY = 86_400_000;
const FAILED = 'That file didn’t go through. Try again.';

/** What the first bytes say a file is, among the kinds a browser may show. `claimed` only tells sound from film where one container holds either. */
export function kindOf(bytes: Buffer, claimed: string): string | null {
  const at = (from: number, text: string) => bytes.subarray(from, from + text.length).toString('latin1') === text;
  const film = (type: string) => `${claimed.startsWith('audio/') ? 'audio' : 'video'}/${type}`;
  if (bytes[0] === 0x89 && at(1, 'PNG')) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (at(0, 'GIF8')) return 'image/gif';
  if (at(0, 'RIFF')) return at(8, 'WEBP') ? 'image/webp' : at(8, 'WAVE') ? 'audio/wav' : null;
  if (at(4, 'ftyp')) return at(8, 'avif') ? 'image/avif' : /^(hei|hev|mif|msf)/.test(bytes.subarray(8, 11).toString('latin1')) ? null : at(8, 'M4A') ? 'audio/mp4' : at(8, 'qt') ? 'video/quicktime' : film('mp4');
  if (bytes.readUIntBE(0, Math.min(4, bytes.length)) === 0x1a45dfa3) return film('webm');
  if (at(0, 'OggS')) return film('ogg');
  if (at(0, 'fLaC')) return 'audio/flac';
  if (at(0, 'ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2)) return 'audio/mpeg';
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return 'audio/aac';
  return at(0, '%PDF-') ? 'application/pdf' : null;
}
/** Anything we did not recognise by its bytes only ever leaves as a download, so a page or a script cannot run as ours. */
export const mayShow = (type: string) => /^(image|video|audio)\/|^application\/pdf$/.test(type);

export interface Upload { bytes: Buffer; name: string; type: string; size: number; part: number; parts: number; upload?: string; width?: number; height?: number; seconds?: number; wave?: number[] }

/**
 * Takes a file, or one part of it.
 *
 * `POST /api/chat/<chat>/files`, multipart: `file` (the bytes of this part), `name`, `type`, `bytes` (size of the whole file), and what is known of `width`, `height`, `seconds`, `wave`.
 * Up to 4,000,000 bytes go in one request without a query. A larger file is cut into parts of exactly 4,000,000 bytes, the last one shorter, sent in order with
 * `?part=<n from 0>&parts=<count>` and, from the second on, `&upload=<id from the first answer>`. Every answer has `id`; the last one is the whole `FilePart`.
 * A part may be sent again. The file belongs to nobody but its sender until a message carries it, and an unsent one is swept away a day later.
 */
export async function receive(me: Me, chatId: string, { bytes, name, type, size, part, parts, upload, width, height, seconds, wave }: Upload): Promise<FilePart | { id: string }> {
  const chat = await enter(me, chatId);
  mayWrite(me, chat);
  if (!isOpen(chat)) throw new ChatError('Your first message can only be words.', 403);
  if (!allows(chat, 'media')) throw new ChatError('Only the people who run this group send files here.', 403);
  const ent = await resolveEntitlementsForUserId(me.id);
  const maxFileBytes = Math.min(CHAT_LIMITS.fileBytes, ent.limits.chatMaxFileBytes);
  const maxDayBytes = Math.min(CHAT_LIMITS.dayBytes, ent.limits.chatDailyFileBytes);
  if (!size) throw new ChatError('That file is empty.');
  if (maxFileBytes <= 0 || size > maxFileBytes) throw new ChatError(`Your ${ent.limits.label} plan allows files up to ${Math.round(maxFileBytes / 1_000_000)} MB.`, 413);
  if (parts !== Math.ceil(size / PART_BYTES) || part >= parts || bytes.length !== (part < parts - 1 ? PART_BYTES : size - part * PART_BYTES)) throw new ChatError(FAILED);

  let id = upload;
  let key: string;
  if (part === 0) {
    await rateLimiterService.enforce(`chat:file:${me.id}`, 60, 60);
    const today = await prisma.chatAttachment.aggregate({ where: { uploaderId: me.id, createdAt: { gt: new Date(Date.now() - DAY) }, NOT: { storageKey: { contains: ':' } } }, _sum: { byteLength: true } });
    if ((today._sum.byteLength ?? 0) + size > maxDayBytes) throw new ChatError(`Daily upload limit (${Math.round(maxDayBytes / 1_000_000)} MB) reached on your ${ent.limits.label} plan.`, 429);
    const known = kindOf(bytes, type);
    if (seconds !== undefined && !known?.startsWith('audio/')) throw new ChatError('That recording didn’t arrive. Try again.');
    key = newBlob();
    ({ id } = await prisma.chatAttachment.create({
      data: {
        uploaderId: me.id, channelId: chatId, storageKey: key, filename: name.replace(/[\u0000-\u001f\u007f/\\]/g, ' ').trim().slice(0, 160) || 'file', mediaType: known ?? 'application/octet-stream',
        byteLength: size, checksum: '', status: 'RESERVED', width, height, seconds, wave,
      },
    }));
    after(() => sweep(me).catch((error) => console.error('[chat] old files stayed', error)));
  } else {
    const begun = await prisma.chatAttachment.findFirst({ where: { id: upload ?? '', uploaderId: me.id, channelId: chatId, messageId: null, byteLength: size } });
    if (!begun) throw new ChatError(FAILED, 404);
    key = begun.storageKey;
  }
  await blobs.putPart(key, part, bytes);
  if (part < parts - 1) return { id: id! };
  if (!(await blobs.finish(key, size))) throw new ChatError(FAILED, 409);
  return toFile(await prisma.chatAttachment.update({ where: { id }, data: { status: 'READY' } }));
}

/** Files of mine that never became a message. */
async function sweep(me: Me) {
  const old = await prisma.chatAttachment.findMany({ where: { uploaderId: me.id, messageId: null, createdAt: { lt: new Date(Date.now() - DAY) } }, select: { id: true, storageKey: true }, take: 50 });
  await prisma.chatAttachment.deleteMany({ where: { id: { in: old.map(({ id }) => id) } } });
  await blobs.drop(old.map(({ storageKey }) => storageKey));
}

/** Takes back a file that is not in a message yet. */
export async function dropFile(me: Me, id: string): Promise<{ ok: true }> {
  const mine = { id, uploaderId: me.id, messageId: null };
  const file = await prisma.chatAttachment.findFirst({ where: mine, select: { storageKey: true } });
  if (file && (await prisma.chatAttachment.deleteMany({ where: mine })).count) await blobs.drop([file.storageKey]);
  return { ok: true };
}

/** `undefined`: all of it; `null`: nothing we have. */
export function rangeOf(header: string | null, size: number): { start: number; end: number } | null | undefined {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return undefined;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start > end ? null : { start, end };
}

/** The bytes of a file, for whoever can see the message it is in right now. */
export async function serve(me: Me, id: string, { range, download }: { range: string | null; download: boolean }): Promise<Response> {
  const file = await prisma.chatAttachment.findFirst({ where: { id, status: 'READY' }, include: { message: { select: { messageSequence: true, deletedAt: true, hiddenFor: { where: { userId: me.id } } } } } });
  const [chat] = file ? await chatsOf(me, [file.channelId]) : [];
  const seen = file?.message ? chat && !file.message.deletedAt && file.message.messageSequence > chat.floor && !file.message.hiddenFor.length : file?.uploaderId === me.id;
  if (!file || !seen) throw new ChatError('That file isn’t here any more.', 404);
  const asked = rangeOf(range, file.byteLength);
  if (asked === null) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${file.byteLength}` } });
  const bytes = await blobs.read(file.storageKey, asked);
  if (!bytes) throw new ChatError('That file isn’t here any more.', 404);
  const shown = mayShow(file.mediaType);
  const headers = new Headers({
    'Content-Type': shown ? file.mediaType : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600', 'Accept-Ranges': 'bytes',
    'Content-Disposition': `${shown && !download ? 'inline' : 'attachment'}; filename="${file.filename.replace(/[^\x20-\x7e]|["\\%]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/['()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`)}`,
  });
  if (asked) headers.set('Content-Range', `bytes ${asked.start}-${asked.end}/${file.byteLength}`);
  headers.set('Content-Length', String(asked ? asked.end - asked.start + 1 : file.byteLength));
  return new Response(Readable.toWeb(bytes) as ReadableStream, { status: asked ? 206 : 200, headers });
}
