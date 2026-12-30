import { useContext } from 'react';
import { signOut } from 'next-auth/react';
import { ToastContext, type ToastItem } from '@/src/client/components/global/Toast/ToastProvider';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { SOCIAL_PATH, type ChatMessage, type ChatPerson, type ChatRow } from '../../shared/chat';
import { ChatError, chatApi } from './api';
import { chatStore, type ChatState } from './store';
import { and, clock } from './words';

/** What the menus, popups and the panel do besides drawing. */

/** Says something in a corner of the page, sometimes with one thing to do about it. */
export function useSay() {
  const toasts = useContext(ToastContext);
  return (message: string, action?: ToastItem['action'], type: ToastItem['type'] = 'success') => toasts?.addToast({ type, message, action });
}
export const why = (error: unknown) => (error instanceof Error ? error.message : 'That didn’t work. Try again.');

export async function groupPhoto(file: File) {
  const form = new FormData();
  form.set('file', file);
  const response = await fetch(apiUrl('/api/people/photo?for=group'), { method: 'POST', credentials: 'include', body: form }).catch(() => { throw new ChatError('You seem to be offline.', 0); });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ChatError(data?.error || 'That picture didn’t go through.', response.status);
  return data.url as string;
}

const address = (query: Record<string, string>) => `${window.location.origin}${SOCIAL_PATH}?${new URLSearchParams(query)}`;
export const messageUrl = (chatId: string, seq: number) => address({ chat: chatId, m: String(seq) });
export const joinUrl = (code: string) => address({ join: code });

/** From the shared guest account to one's own, and back to the person. The guest is signed out first: the sign-in page sends signed-in people straight back. */
export const signInToWrite = (userId?: string, text?: string) => signOut({ redirectTo: creationSignInUrl(`${SOCIAL_PATH}${userId ? `?${new URLSearchParams({ to: userId, ...(text && { text }) })}` : ''}`) });

/** Friends first, by how lately we talked; then the ones I only just met. */
export function friendsOf({ chats, fresh }: Pick<ChatState, 'chats' | 'fresh'>): ChatPerson[] {
  const talked = Object.values(chats).filter(({ person }) => person?.friend && !person.blocked).sort((a, b) => b.movedAt.localeCompare(a.movedAt)).map(({ person }) => person!);
  return [...new Map([...talked, ...fresh.map(({ person }) => person)].map((person) => [person.id, person])).values()];
}
const flat = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Each word typed begins a word of the name, or the username. */
export function fits(query: string, ...names: (string | null)[]) {
  const own = names.flatMap((name) => (name ? flat(name).split(/[\s_]+/) : []));
  return flat(query).replace('@', '').split(/\s+/).filter(Boolean).every((word) => own.some((one) => one.startsWith(word)));
}

/** "Kai, Nora and Tom", "Kai, Nora and 3 more". */
export function names(list: { name: string }[], total = list.length) {
  const shown = list.slice(0, total > 3 ? 2 : 3).map(({ name }) => name);
  const rest = total - shown.length;
  return rest > 0 ? `${shown.join(', ')} and ${rest} more` : and(shown);
}
export const some = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;

/** "today", "yesterday", "tomorrow", "3 January", "3 January 2025". */
export function day(at: string, now = new Date()) {
  const date = new Date(at);
  const away = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (Math.abs(away) <= 1) return away ? (away > 0 ? 'tomorrow' : 'yesterday') : 'today';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}
export const moment = (at: string) => `${day(at)} at ${clock(at)}`;
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Does something after the toast with "Undo" is gone, unless it is taken back before that. Closing the page does it at once.
 * Returns how to take it back.
 */
export function softly(run: () => unknown, path: string, body: unknown) {
  const now = () => {
    clearTimeout(timer);
    void fetch(apiUrl(`/api/chat${path}`), { method: 'POST', credentials: 'include', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  };
  const timer = setTimeout(() => { window.removeEventListener('pagehide', now); void run(); }, 5400);
  window.addEventListener('pagehide', now, { once: true });
  return () => { clearTimeout(timer); window.removeEventListener('pagehide', now); };
}

/** Out of a group, with a moment to think again. */
export function leaveSoftly(chat: ChatRow, say: ReturnType<typeof useSay>) {
  const wasOpen = chatStore.get().openId === chat.id;
  const back = async () => { await chatStore.load(); if (wasOpen) chatStore.open(chat.id); };
  const stop = softly(() => chatApi.group(chat.id, { action: 'leave' }).then(() => chatStore.leaveBehind(chat.id), (error) => { say(why(error), undefined, 'error'); void back(); }), `/${chat.id}/group`, { action: 'leave' });
  chatStore.leaveBehind(chat.id);
  say(`You left ${chat.title}.`, { label: 'Undo', onPick: () => { stop(); void back(); } });
}
export async function archive(chat: ChatRow, say: ReturnType<typeof useSay>) {
  const put = async (archived: boolean) => { try { await chatStore.mine(chat.id, { archived }); return true; } catch (error) { say(why(error), undefined, 'error'); return false; } };
  const next = !chat.archived;
  if (await put(next)) say(next ? `${chat.title} is put away.` : `${chat.title} is back in your list.`, { label: 'Undo', onPick: () => void put(!next) });
}
export async function copy(text: string, said: string, say: ReturnType<typeof useSay>) {
  try {
    await navigator.clipboard.writeText(text);
    say(said);
  } catch {
    say(`Copy it yourself: ${text}`, undefined, 'error');
  }
}
/** Sends messages on to somebody they were dropped on. A drop can miss, so it only goes when nobody took it back. */
export function sendOn(messages: ChatMessage[], to: ChatRow, say: ReturnType<typeof useSay>) {
  const body = { action: 'forward' as const, messageIds: messages.map(({ id }) => id), chatIds: [to.id], clientId: crypto.randomUUID() };
  const stop = softly(() => chatStore.act(body).catch((error) => say(why(error), undefined, 'error')), '/act', body);
  say(to.kind === 'SAVED' ? 'It goes into your notes.' : `It goes to ${to.person?.name ?? to.title}.`, { label: 'Undo', onPick: stop });
}
