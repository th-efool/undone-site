import { Archive, ArchiveRestore, Bell, BellOff, Pin, PinOff } from 'lucide-react';
import type { Load, Zone } from '@/src/client/feel/carry';
import type { ChatRow } from '../../../shared/chat';
import { archive, useSay } from '../does';
import { mayIn } from '../menus/items';
import { chatStore } from '../store';
import type { ChatUi } from '../ui';
import type { useTell } from '../useTell';

/** What a lifted chat can be put on: another friend (a new group), a group (they come in), the page beside the list (it opens), or a round place under the list. */
export function loadRow(chat: ChatRow, el: HTMLElement, { ui, say, tell }: { ui: ChatUi; say: ReturnType<typeof useSay>; tell: ReturnType<typeof useTell> }): Load | null {
  if (chatStore.get().guest) return null;
  const { person } = chat;
  const friend = person?.friend && !person.blocked ? person : null;
  const invite = (group: ChatRow | undefined, goal: HTMLElement) => {
    if (!friend || group?.kind !== 'GROUP') return null;
    const { details } = chatStore.get();
    const known = details[group.id];
    if (known && (!mayIn(known, 'add') || known.members.some((member) => member.person.id === friend.id))) return null;
    return { el: goal, says: `Invite ${friend.name} to ${group.title}`, run: () => ui.show({ kind: 'add', chat: group, people: [friend] }) };
  };
  const zones: (Zone | false)[] = [
    { key: 'pin', label: chat.pinned ? 'Unpin' : 'Pin', icon: chat.pinned ? PinOff : Pin, run: () => void tell(chatStore.mine(chat.id, { pinned: !chat.pinned })) },
    chat.kind !== 'SAVED' && { key: 'mute', label: chat.mutedUntil ? 'Unmute' : 'Mute', icon: chat.mutedUntil ? Bell : BellOff, run: () => (chat.mutedUntil ? void tell(chatStore.mine(chat.id, { mutedUntil: null })) : ui.show({ kind: 'mute', chat })) },
    { key: 'archive', label: chat.archived ? 'Take out' : 'Archive', icon: chat.archived ? ArchiveRestore : Archive, run: () => void archive(chat, say) },
  ];
  return {
    el, within: el.closest('section'), scroller: el.closest('ul')?.parentElement, zones: zones.filter((zone) => !!zone),
    goal: (under) => {
      const { chats } = chatStore.get();
      const row = under.closest<HTMLElement>('a[data-row]');
      if (row) {
        const other = chats[row.dataset.row!];
        if (!friend || !other || other.id === chat.id) return null;
        const two = other.person;
        if (two?.friend && !two.blocked) return { el: row, says: `New group with ${friend.name} and ${two.name}`, run: () => ui.show({ kind: 'new-group', people: [two, friend] }) };
        return invite(other, row);
      }
      const about = under.closest<HTMLElement>('[data-about]');
      if (about) return invite(chats[about.dataset.about!], about);
      const pane = under.closest('main');
      return pane && pane.dataset.paneOf !== chat.id ? { el: pane, says: `Open ${person?.name ?? chat.title}`, run: () => chatStore.open(chat.id) } : null;
    },
  };
}
