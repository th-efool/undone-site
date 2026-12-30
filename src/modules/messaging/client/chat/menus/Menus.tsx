'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArchiveRestore, Ban, Bell, BellOff, CircleCheck, Clock, Copy, Crown, Eraser, Eye, Flag, Forward, Image as ImageIcon, Link2, LockOpen, LogOut, Mail, MailOpen, MessageCircle, Pencil, Pin, PinOff, Plus, Reply, Search, Shield, ShieldOff, SquareCheck, Trash2, UserMinus, UserRound } from 'lucide-react';
import { PaperMenu, type MenuItem, type MenuSpot } from '@/src/client/components/ui/PaperMenu';
import { pageOf, peopleApi } from '@/src/modules/social/shared/people-ui/api';
import { QUICK_REACTIONS, type ChatMessage, type ChatRow, type GroupMember } from '../../../shared/chat';
import { archive, copy, messageUrl, useSay } from '../does';
import { giveTo } from '../room/giveTo';
import { EmojiPicker } from '../emoji/EmojiPicker';
import { chatStore, useChats } from '../store';
import { useChatUi, type ChatMenu } from '../ui';
import { useTell } from '../useTell';
import { chatItems, headerItems, memberItems, messageItems, type ChatItem, type MemberItem, type MessageItem } from './items';
import styles from './Menus.module.css';

type Item = Exclude<MenuItem, 'line'>;
/** The items in order. What was in use before the menu is in use again before anything else opens, so a popup can give it back when it closes. */
function useItems<Key extends string>(keys: (Key | 'line')[], known: Record<Key, Item>): MenuItem[] {
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  return keys.map((key) => {
    if (key === 'line') return 'line';
    const item: Item = known[key as Key];
    return { ...item, onPick: () => { before?.focus({ preventScroll: true }); item.onPick(); } };
  });
}

/** The small menus of the messages page: on a chat, its header, a message, or somebody in a group. */
export function Menus({ menu, onClose }: { menu: ChatMenu; onClose: () => void }) {
  // The row may have changed since the menu was asked for.
  const chat = useChats((state) => state.chats[menu.chat.id]) ?? menu.chat;
  if (menu.kind === 'message') return <MessageMenu at={menu.at} chat={chat} message={menu.message} onClose={onClose} />;
  if (menu.kind === 'member') return <MemberMenu at={menu.at} chat={chat} member={menu.member} onClose={onClose} />;
  return <ChatOptions at={menu.at} chat={chat} header={menu.kind === 'header'} onClose={onClose} />;
}

function ChatOptions({ at, chat, header, onClose }: { at: MenuSpot; chat: ChatRow; header: boolean; onClose: () => void }) {
  const ui = useChatUi();
  const guest = useChats((state) => state.guest);
  const say = useSay();
  const tell = useTell();
  const later = useChats((state) => state.details[chat.id]?.scheduled.length ?? 0);
  const unread = chat.unread > 0 || chat.markedUnread;
  const known: Record<Exclude<ChatItem, 'line'>, Item> = {
    search: { label: 'Search', icon: Search, onPick: () => ui.setSearching(true) },
    pin: { label: chat.pinned ? 'Unpin' : 'Pin', icon: chat.pinned ? PinOff : Pin, onPick: () => void tell(chatStore.mine(chat.id, { pinned: !chat.pinned })) },
    mute: chat.mutedUntil
      ? { label: 'Unmute', icon: Bell, onPick: () => void tell(chatStore.mine(chat.id, { mutedUntil: null })) }
      : { label: 'Mute…', icon: BellOff, onPick: () => ui.show({ kind: 'mute', chat }) },
    unread: unread
      ? { label: 'Mark as read', icon: MailOpen, onPick: () => void tell(chatStore.mine(chat.id, { readSeq: Number.MAX_SAFE_INTEGER, markedUnread: false })) }
      : { label: 'Mark as unread', icon: Mail, onPick: () => void tell(chatStore.mine(chat.id, { markedUnread: true })) },
    archive: { label: chat.archived ? 'Take out' : 'Archive', icon: chat.archived ? ArchiveRestore : Archive, onPick: () => void archive(chat, say) },
    place: { label: 'Wallpaper…', icon: ImageIcon, onPick: () => ui.show({ kind: 'place', chat }) },
    select: { label: 'Select messages', icon: SquareCheck, onPick: () => ui.pick([]) },
    later: { label: 'Going out later', icon: Clock, note: String(later), onPick: () => ui.show({ kind: 'scheduled', chat }) },
    empty: { label: 'Empty chat…', icon: Eraser, onPick: () => ui.show({ kind: 'empty', chat }) },
    'delete-chat': { label: 'Delete chat…', icon: Trash2, danger: true, onPick: () => ui.show({ kind: 'leave', chat }) },
    leave: { label: 'Leave group…', icon: LogOut, danger: true, onPick: () => ui.show({ kind: 'leave', chat }) },
    block: { label: 'Block…', icon: Ban, danger: true, onPick: () => ui.show({ kind: 'block', chat }) },
    unblock: { label: 'Unblock', icon: LockOpen, onPick: () => void tell(peopleApi.act({ action: 'unblock', userId: chat.person!.id }).then(chatStore.load)) },
    report: { label: 'Report…', icon: Flag, danger: true, onPick: () => ui.show({ kind: 'report', chat }) },
  };
  const items = useItems(header ? headerItems(chat, guest, later > 0) : chatItems(chat, guest), known);
  return <PaperMenu at={at} label={chat.title} items={items} onClose={onClose} />;
}

function MessageMenu({ at, chat, message, onClose }: { at: MenuSpot; chat: ChatRow; message: ChatMessage; onClose: () => void }) {
  const ui = useChatUi();
  const guest = useChats((state) => state.guest);
  const details = useChats((state) => state.details[chat.id]);
  const [more, setMore] = useState(false);
  const say = useSay();
  const tell = useTell();
  useEffect(() => { if (!chatStore.get().details[chat.id]) void chatStore.loadDetails(chat.id); }, [chat.id]);

  const react = (emoji: string) => {
    const on = !message.reactions.some((one) => one.emoji === emoji && one.mine);
    // It flies from where it was picked to the message.
    if (on) giveTo(message, emoji, document.activeElement?.closest('[role=menu]') ? document.activeElement.getBoundingClientRect() : null);
    onClose();
    void tell(chatStore.act({ action: 'react', messageId: message.id, emoji, on }));
  };
  const keys = messageItems(message, chat, details, guest);
  const known: Record<Exclude<MessageItem, 'line' | 'react'>, Item> = {
    reply: { label: 'Reply', icon: Reply, onPick: () => ui.reply(message) },
    edit: { label: 'Edit', icon: Pencil, onPick: () => ui.edit(message) },
    copy: { label: 'Copy', icon: Copy, onPick: () => void copy(message.text, 'Copied.', say) },
    link: { label: 'Copy link', icon: Link2, onPick: () => void copy(messageUrl(chat.id, message.seq), 'Link copied. Only people in this chat can open it.', say) },
    pin: { label: message.pinned ? 'Unpin' : 'Pin', icon: message.pinned ? PinOff : Pin, onPick: () => void tell(chatStore.act({ action: 'pin', messageId: message.id, on: !message.pinned })) },
    'close-poll': { label: 'Close the poll', icon: CircleCheck, onPick: () => void tell(chatStore.act({ action: 'close-poll', messageId: message.id })) },
    forward: { label: 'Forward', icon: Forward, onPick: () => ui.show({ kind: 'forward', messages: [message] }) },
    select: { label: 'Select', icon: SquareCheck, onPick: () => ui.pick([message]) },
    seen: { label: 'Seen by…', icon: Eye, onPick: () => ui.show({ kind: 'seen', chat, message }) },
    report: { label: 'Report…', icon: Flag, danger: true, onPick: () => ui.show({ kind: 'report', chat, message }) },
    delete: { label: 'Delete…', icon: Trash2, danger: true, onPick: () => ui.show({ kind: 'delete', chat, messages: [message] }) },
  };
  const items = useItems(keys.filter((key) => key !== 'react'), known);
  if (more) return <EmojiPicker at={at} onPick={react} onClose={onClose} />;
  return (
    <PaperMenu
      at={at} label="Message" onClose={onClose} items={items}
      top={keys.includes('react') && <Reactions mine={message.reactions.filter(({ mine }) => mine).map(({ emoji }) => emoji)} onPick={react} onMore={() => setMore(true)} />}
    />
  );
}

/** One row on top of the menu: left and right move along it, up and down leave it. */
function Reactions({ mine, onPick, onMore }: { mine: string[]; onPick: (emoji: string) => void; onMore: () => void }) {
  const keys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const row = [...event.currentTarget.querySelectorAll('button')];
    const rest = [...event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role=menuitem]')].filter((one) => !row.includes(one));
    const now = row.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowRight' ? row[(now + 1) % row.length] : event.key === 'ArrowLeft' ? row.at(now - 1) : event.key === 'ArrowDown' ? rest[0] : event.key === 'ArrowUp' ? rest.at(-1) : null;
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    next.focus();
  };
  return (
    <div className={styles.reactions} role="group" aria-label="React" onKeyDown={keys}>
      {QUICK_REACTIONS.map((emoji) => <button key={emoji} type="button" role="menuitem" aria-label={mine.includes(emoji) ? `Take back ${emoji}` : `React with ${emoji}`} data-mine={mine.includes(emoji) || undefined} onClick={() => onPick(emoji)}>{emoji}</button>)}
      <button type="button" role="menuitem" aria-label="More emoji" onClick={onMore}><Plus aria-hidden="true" /></button>
    </div>
  );
}

function MemberMenu({ at, chat, member, onClose }: { at: MenuSpot; chat: ChatRow; member: GroupMember; onClose: () => void }) {
  const ui = useChatUi();
  const router = useRouter();
  const { me, guest } = { me: useChats((state) => state.me?.id), guest: useChats((state) => state.guest) };
  const role = useChats((state) => state.details[chat.id]?.myRole);
  const tell = useTell();
  const { person } = member;
  const known: Record<Exclude<MemberItem, 'line'>, Item> = {
    message: { label: 'Message', icon: MessageCircle, onPick: () => void tell(chatStore.openWith({ userId: person.id })) },
    profile: { label: 'Profile', icon: UserRound, onPick: () => router.push(pageOf(person)) },
    admin: { label: 'Make admin', icon: Shield, onPick: () => void tell(chatStore.group(chat.id, { action: 'role', userId: person.id, role: 'ADMIN' })) },
    member: { label: person.id === me ? 'Stop being an admin' : 'Not an admin any more', icon: ShieldOff, onPick: () => void tell(chatStore.group(chat.id, { action: 'role', userId: person.id, role: 'MEMBER' })) },
    owner: { label: 'Ask to be owner…', icon: Crown, onPick: () => ui.show({ kind: 'owner', chat, member }) },
    remove: { label: 'Remove…', icon: UserMinus, danger: true, onPick: () => ui.show({ kind: 'remove', chat, member }) },
  };
  const items = useItems(memberItems(member, role, me, guest, chat.kind), known);
  return <PaperMenu at={at} label={person.fullName} items={items} onClose={onClose} />;
}
