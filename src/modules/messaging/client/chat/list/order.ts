import type { ChatRow, FreshFriend } from '../../../shared/chat';
import { byTime, type ChatState } from '../store';
import { isGroup } from '../words';

export const FILTERS = { all: 'All', unread: 'Unread', friends: 'Friends', groups: 'Groups' } as const;
export type Filter = keyof typeof FILTERS;
export type Line = { id: string; chat: ChatRow; fresh?: undefined } | { id: string; fresh: FreshFriend; chat?: undefined };

export const isUnread = (chat: ChatRow) => chat.unread > 0 || chat.markedUnread;
const FITS: Record<Filter, (chat: ChatRow) => boolean> = { all: () => true, unread: isUnread, friends: (chat) => !!chat.person?.friend, groups: isGroup };
const at = ({ chat, fresh }: Line) => (chat ? chat.movedAt : fresh.since);

/** Pinned chats, then chats and friends I never wrote to, by time. An open chat stays in the list although it does not fit the filter any more. */
export function linesOf({ chats, fresh, openId }: Pick<ChatState, 'chats' | 'fresh' | 'openId'>, filter: Filter, archived: boolean): Line[] {
  const rows = Object.values(chats).filter((chat) => chat.archived === archived && (FITS[filter](chat) || chat.id === openId)).sort(byTime);
  const talked = new Set(Object.values(chats).map(({ person }) => person?.id));
  const lines: Line[] = rows.map((chat) => ({ id: chat.id, chat }));
  if (archived || filter === 'unread' || filter === 'groups') return lines;
  const pinned = lines.filter(({ chat }) => chat?.pinned);
  const rest = lines.filter(({ chat }) => !chat?.pinned).concat(fresh.filter(({ person }) => !talked.has(person.id)).map((one) => ({ id: one.person.id, fresh: one })));
  return [...pinned, ...rest.sort((a, b) => at(b).localeCompare(at(a)))];
}
