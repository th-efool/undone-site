import { z } from 'zod';
import { CHAT_LIMITS, PLACES, type GroupAction, type MessageAction, type MyChatPatch, type NewGroup, type OpenWho, type RequestAnswer, type SendBody } from '@/src/modules/messaging/shared/chat';

/** What the page may send, as `shared/chat.ts` has it. */
const id = z.string().trim().min(1).max(128);
const clientId = z.string().trim().min(8).max(100);
const text = z.string().max(CHAT_LIMITS.text);
const time = z.iso.datetime({ offset: true });
const place = z.enum(PLACES);
const people = z.array(id).max(CHAT_LIMITS.members);
const photo = z.string().max(300);
const rules = z.object({ write: z.boolean(), media: z.boolean(), add: z.boolean(), pin: z.boolean(), change: z.boolean() }).partial();
const ids = z.array(id).min(1).max(CHAT_LIMITS.forward);

export const sendInput = z.object({
  clientId, text: text.optional(), replyTo: id.optional(), files: z.array(id).max(CHAT_LIMITS.files).optional(), voice: id.optional(), silent: z.boolean().optional(), sendAt: time.optional(),
  poll: z.object({
    question: z.string().trim().min(1).max(CHAT_LIMITS.pollQuestion), options: z.array(z.string().trim().min(1).max(CHAT_LIMITS.pollText)).min(2).max(CHAT_LIMITS.pollOptions), hidden: z.boolean(), many: z.boolean(),
    quiz: z.object({ right: z.int().min(0), why: z.string().trim().max(200).optional() }).optional(),
  }).optional(),
}) satisfies z.ZodType<SendBody>;

export const actionInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('edit'), messageId: id, text }),
  z.object({ action: z.literal('delete'), messageIds: ids, everyone: z.boolean() }),
  z.object({ action: z.literal('react'), messageId: id, emoji: z.string().min(1).max(16), on: z.boolean() }),
  z.object({ action: z.literal('pin'), messageId: id, on: z.boolean() }),
  z.object({ action: z.literal('vote'), messageId: id, options: z.array(z.int().min(0)).max(CHAT_LIMITS.pollOptions) }),
  z.object({ action: z.literal('close-poll'), messageId: id }),
  z.object({ action: z.literal('forward'), messageIds: ids, chatIds: z.array(id).min(1).max(20), text: text.optional(), clientId }),
  z.object({ action: z.literal('report'), messageId: id, reason: z.string().trim().min(1).max(500) }),
  z.object({ action: z.enum(['send-now', 'unschedule']), scheduledId: id }),
]) satisfies z.ZodType<MessageAction>;

export const mineInput = z.object({
  readSeq: z.int().min(0), typing: z.literal(true), draft: text.nullable(), pinned: z.boolean(), mutedUntil: z.union([time, z.literal('forever')]).nullable(), archived: z.boolean(), markedUnread: z.boolean(), place: place.nullable(), clear: z.literal(true),
}).partial() satisfies z.ZodType<MyChatPatch>;

export const openInput = z.union([z.object({ userId: id }), z.object({ saved: z.literal(true) }), z.object({ cohortId: id })]) satisfies z.ZodType<OpenWho>;
export const newGroupInput = z.object({ clientId, title: z.string().max(200), people, place: place.optional(), photo: photo.optional(), rules: rules.optional() }) satisfies z.ZodType<NewGroup>;

export const groupInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('change'), title: z.string().max(200).optional(), about: z.string().max(CHAT_LIMITS.about).optional(), photo: photo.nullable().optional(), place: place.optional(), rules: rules.optional() }),
  z.object({ action: z.literal('add'), people: people.min(1) }),
  z.object({ action: z.literal('remove'), userId: id }),
  z.object({ action: z.literal('role'), userId: id, role: z.enum(['ADMIN', 'MEMBER']) }),
  z.object({ action: z.literal('owner'), userId: id }),
  z.object({ action: z.literal('link'), hours: z.number().min(1).max(24 * 365).nullable(), maxUses: z.int().min(1).max(CHAT_LIMITS.members).nullable(), approval: z.boolean() }),
  z.object({ action: z.literal('end-link') }),
  z.object({ action: z.literal('answer-join'), userId: id, accept: z.boolean() }),
  z.object({ action: z.literal('leave') }),
  z.object({ action: z.literal('delete') }),
]) satisfies z.ZodType<GroupAction>;

export const answerInput = z.object({ kind: z.enum(['CHAT', 'GROUP', 'JOIN', 'OWNER']), userId: id.optional(), answer: z.enum(['accept', 'delete', 'block']) }) satisfies z.ZodType<RequestAnswer>;

/** Facts about a file come as form fields, all of them text. The wave is up to 100 heights, 0 to 100. */
const whole = z.coerce.number().transform(Math.round);
export const fileInput = z.object({
  name: z.string().max(400), type: z.string().max(120), bytes: whole.pipe(z.int().min(0)), part: whole.pipe(z.int().min(0)).default(0), parts: whole.pipe(z.int().min(1)).default(1), upload: id.optional(),
  width: whole.pipe(z.int().min(1).max(30_000)).optional(), height: whole.pipe(z.int().min(1).max(30_000)).optional(), seconds: whole.pipe(z.int().min(0).max(CHAT_LIMITS.voiceSeconds)).optional(),
  wave: z.string().max(2000).transform((value, context) => { try { return JSON.parse(value) as unknown; } catch { context.addIssue('not a list'); return z.NEVER; } }).pipe(z.array(z.number().min(0).max(100).transform(Math.round)).max(100)).optional(),
});
export const pageInput = z.object({ before: whole.pipe(z.int().min(0)), after: whole.pipe(z.int().min(0)), around: whole.pipe(z.int().min(0)) }).partial();
export const shelfInput = z.object({ kind: z.enum(['media', 'files', 'links', 'voice']), before: whole.pipe(z.int().min(0)).optional() });
