import { Copy, Forward, Pin, PinOff, Trash2 } from 'lucide-react';
import type { Load, Zone } from '@/src/client/feel/carry';
import type { ChatRow } from '../../../shared/chat';
import { copy, sendOn, useSay } from '../does';
import { messageItems } from '../menus/items';
import { chatStore, type Shown } from '../store';
import type { ChatUi } from '../ui';
import type { useTell } from '../useTell';

interface Does { reply: ChatUi['reply']; show: ChatUi['show']; say: ReturnType<typeof useSay>; tell: ReturnType<typeof useTell> }

/** What a lifted message can be put on: the writing line, somebody in the list, or one of the round places on top. Only what its menu allows too. */
export function loadMessage(message: Shown, chat: ChatRow, el: HTMLElement, { reply, show, say, tell }: Does): Load | null {
  const { details, guest } = chatStore.get();
  const may = new Set(messageItems(message, chat, details[chat.id], guest));
  if (!may.size) return null;
  const zones: (Zone | false)[] = [
    may.has('pin') && { key: 'pin', label: message.pinned ? 'Unpin' : 'Pin', icon: message.pinned ? PinOff : Pin, run: () => void tell(chatStore.act({ action: 'pin', messageId: message.id, on: !message.pinned })) },
    may.has('forward') && { key: 'forward', label: 'Forward', icon: Forward, run: () => show({ kind: 'forward', messages: [message] }) },
    may.has('copy') && { key: 'copy', label: 'Copy', icon: Copy, run: () => void copy(message.text, 'Copied.', say) },
    may.has('delete') && { key: 'delete', label: 'Delete', icon: Trash2, danger: true, run: () => show({ kind: 'delete', chat, messages: [message] }) },
  ];
  return {
    el, side: 'top', within: el.closest('[role=log]'), most: 320, zones: zones.filter((zone) => !!zone),
    goal: (under) => {
      const line = under.closest<HTMLElement>('[data-write]');
      if (line && may.has('reply')) return { el: line.querySelector<HTMLElement>('[data-line-in]') ?? line, says: 'Answer it', run: () => reply(message) };
      const row = under.closest<HTMLElement>('a[data-row]');
      const to = row && may.has('forward') ? chatStore.get().chats[row.dataset.row!] : null;
      if (!row || !to || to.id === chat.id || !to.canWrite || to.waiting) return null;
      return { el: row, says: to.kind === 'SAVED' ? 'Keep it in my notes' : `Send it to ${to.person?.name ?? to.title}`, run: () => sendOn([message], to, say) };
    },
  };
}
