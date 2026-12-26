import { CHAT_LIMITS, type ChatDetails, type ChatMessage, type ChatRow, type GroupMember, type GroupRules, type Role } from '../../../shared/chat';
import type { Shown } from '../store';

const MINUTE = 60_000;
type Mine = Pick<ChatDetails, 'myRole' | 'rules'> | undefined;
const runs = (role: Role | undefined) => role === 'OWNER' || role === 'ADMIN';

/** Whether I may do something in this group that its rules can keep from plain members. */
export const mayIn = (mine: Mine, rule: keyof GroupRules) => !!mine && (runs(mine.myRole) || mine.rules[rule]);
/** Everybody may pin where there are only two of us; in a group its rules decide. */
export const mayPin = (chat: ChatRow, mine: Mine) => chat.canWrite && (chat.kind === 'DIRECT' || chat.kind === 'SAVED' || mayIn(mine, 'pin'));
/** Still early enough to take a message back from everybody, and mine to take back. */
export const mayTakeBack = (message: ChatMessage, chat: ChatRow, mine: Mine, now = Date.now()) =>
  message.kind !== 'CARD' && chat.kind !== 'SAVED' && ((message.mine && now - Date.parse(message.at) < CHAT_LIMITS.takeBackMinutes * MINUTE) || (chat.kind !== 'DIRECT' && runs(mine?.myRole)));

export type ChatItem = 'pin' | 'mute' | 'unread' | 'archive' | 'empty' | 'delete-chat' | 'leave' | 'block' | 'unblock' | 'search' | 'place' | 'select' | 'later' | 'report' | 'line';
/** The shared guest account looks, and changes nothing. */
export function chatItems(chat: ChatRow, guest: boolean): ChatItem[] {
  if (guest) return [];
  return [
    'pin', ...(chat.kind === 'SAVED' ? [] : ['mute'] as const), 'unread', 'archive', 'line', 'empty',
    ...(chat.kind === 'DIRECT' ? ['delete-chat', chat.person?.blocked ? 'unblock' : 'block'] as const : chat.kind === 'GROUP' ? ['leave'] as const : []),
  ];
}
export function headerItems(chat: ChatRow, guest: boolean, waiting = false): ChatItem[] {
  if (guest) return ['search'];
  return [
    'search', ...(chat.kind === 'SAVED' ? [] : ['mute'] as const), 'place', 'select', ...(waiting ? ['later'] as const : []), 'line', 'empty',
    ...(chat.kind === 'DIRECT' ? [chat.person?.blocked ? 'unblock' : 'block', 'report'] as const : chat.kind === 'GROUP' ? ['leave'] as const : []),
  ];
}

export type MessageItem = 'react' | 'reply' | 'edit' | 'copy' | 'link' | 'pin' | 'close-poll' | 'forward' | 'select' | 'seen' | 'report' | 'delete' | 'line';
export function messageItems(message: Shown, chat: ChatRow, mine: Mine, guest: boolean, now = Date.now()): MessageItem[] {
  if (message.kind === 'SERVICE' || message.gone) return [];
  const copy = message.text && message.kind === 'TEXT' ? ['copy'] as const : [];
  // On its way or stuck: the server does not know it yet.
  if (message.state) return [...copy];
  if (guest) return [...copy];
  const age = now - Date.parse(message.at);
  const others = chat.kind === 'GROUP' || chat.kind === 'COHORT';
  if (message.kind === 'CARD') return [...(chat.canWrite ? ['react', 'reply'] as const : []), 'select', 'line', 'delete'];
  const more: MessageItem[] = [
    ...(others && message.mine && chat.members <= CHAT_LIMITS.seenByMembers && age < CHAT_LIMITS.seenByDays * 1440 * MINUTE ? ['seen'] as const : []),
    ...(!message.mine ? ['report'] as const : []),
    'delete',
  ];
  return [
    ...(chat.canWrite ? ['react', 'reply'] as const : []),
    ...(message.mine && message.kind === 'TEXT' && !message.forwardedFrom && chat.canWrite && age < CHAT_LIMITS.editMinutes * MINUTE ? ['edit'] as const : []),
    ...copy, 'link',
    ...(mayPin(chat, mine) ? ['pin'] as const : []),
    ...(message.poll && message.mine && !message.poll.closed ? ['close-poll'] as const : []),
    'forward', 'select', 'line', ...more,
  ];
}

export type MemberItem = 'message' | 'profile' | 'admin' | 'member' | 'owner' | 'remove' | 'line';
/** The owner decides who is an admin, and an admin may stop; admins can take out plain members. A cohort's chat follows the cohort, so there only taking out is possible. */
export function memberItems(member: GroupMember, myRole: Role | undefined, me: string | undefined, guest: boolean, kind: ChatRow['kind'] = 'GROUP'): MemberItem[] {
  if (guest) return ['profile'];
  if (member.person.id === me) return kind === 'GROUP' && member.role === 'ADMIN' ? ['profile', 'line', 'member'] : ['profile'];
  const over: MemberItem[] = myRole === 'OWNER' ? [member.role === 'ADMIN' ? 'member' : 'admin', 'owner', 'remove'] : myRole === 'ADMIN' && member.role === 'MEMBER' ? ['remove'] : [];
  const may = kind === 'COHORT' ? over.filter((item) => item === 'remove' && member.role !== 'OWNER') : over;
  return ['message', 'profile', ...(may.length ? ['line', ...may] as const : [])];
}
