import type { ChatMessage, ChatPerson, ChatRow } from '../../../shared/chat';

export const maya: ChatPerson = { id: 'maya', name: 'Maya', fullName: 'Maya Fernandes', username: 'maya', image: null };
export const lena: ChatPerson = { id: 'lena', name: 'Lena', fullName: 'Lena Okafor', username: 'lena', image: null };

/** A message Lena sent `seq` minutes after noon; I am Maya. */
export const message = (seq: number, change: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m${seq}`, chatId: 'c1', seq, clientId: null, kind: 'TEXT', author: change.mine ? maya : lena, mine: false, text: `words ${seq}`, at: new Date(2026, 11, 25, 12, seq).toISOString(), editedAt: null, gone: false,
  replyTo: null, forwardedFrom: null, files: [], voice: null, poll: null, service: null, card: null, reactions: [], pinned: false, silent: false, mentions: [], read: false, ...change,
});
export const chat = (id: string, change: Partial<ChatRow> = {}): ChatRow => ({
  id, kind: 'DIRECT', title: 'Lena Okafor', image: null, person: { ...lena, here: false, lastHere: null, friend: true, blocked: false }, faces: [], members: 2, last: null, unread: 0, markedUnread: false, mentioned: false, pinned: false,
  mutedUntil: null, archived: false, draft: null, place: 'canal', typing: [], canWrite: true, closed: null, waiting: false, movedAt: '2026-12-25T12:00:00.000Z', ...change,
});
