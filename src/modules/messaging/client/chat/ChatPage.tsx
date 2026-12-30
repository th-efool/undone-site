'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CarryTray } from '@/src/client/feel/carry';
import { useDragAway } from '@/src/client/feel/useDragAway';
import { SocialAttachSheets } from '@/src/modules/social/shared/cards-ui/SocialAttach';
import { Today } from '@/src/modules/social/shared/today/Today';
import { SOCIAL_PATH, type ChatMessage } from '../../shared/chat';
import { Dialogs } from './dialogs/Dialogs';
import { ChatList } from './list/ChatList';
import { isUnread, linesOf } from './list/order';
import { TodayRow } from './list/TodayRow';
import { Menus } from './menus/Menus';
import { Panel } from './panel/Panel';
import { Room } from './room/Room';
import { chatStore, useChats } from './store';
import { ChatUiContext, type ChatDialog, type ChatMenu, type ChatUi } from './ui';
import { useAddress } from './useAddress';
import { useKeyboardRoom } from './useKeyboardRoom';
import { useOpenPerson } from './useOpenPerson';
import '@/src/modules/social/shared/social-theme.css';
import styles from './ChatPage.module.css';

const PANEL = 'undone.chat.panel';
/** Under this the panel lies over the conversation; under `PHONE` there is one pane at a time. */
const NARROW = '(max-width: 1179px)';
const PHONE = '(max-width: 859px)';
const useMedia = (query: string) => useSyncExternalStore((change) => { const media = matchMedia(query); media.addEventListener('change', change); return () => media.removeEventListener('change', change); }, () => matchMedia(query).matches, () => false);

/** What belongs to one chat and is forgotten when another one opens. */
interface Passing { replyTo: ChatMessage | null; editing: ChatMessage | null; picked: ChatMessage[] | null; searching: boolean }
const NOTHING: Passing = { replyTo: null, editing: null, picked: null, searching: false };

/** /social: everybody I talk to on the left; on the right my partners today, or the chat that is open. */
export function ChatPage() {
  const page = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const insert = useRef<((text: string) => void) | null>(null);
  const openId = useChats((state) => state.openId);
  const chat = useChats((state) => (state.openId ? state.chats[state.openId] : undefined));
  const unread = useChats((state) => Object.values(state.chats).filter((one) => !one.archived && !one.mutedUntil && isUnread(one)).length);
  const [dialog, show] = useState<ChatDialog | null>(null);
  const [menu, setMenu] = useState<ChatMenu | null>(null);
  const [passing, setPassing] = useState<{ id: string | null; now: Passing }>({ id: null, now: NOTHING });
  const [panels, setPanels] = useState({ wide: false, over: false });
  const [dropping, setDropping] = useState(false);
  const narrow = useMedia(NARROW);
  const phone = useMedia(PHONE);
  const openPerson = useOpenPerson(show);
  const { today } = useAddress(show);
  useKeyboardRoom(page);

  useEffect(() => chatStore.start(), []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows whether it was open last time
  useEffect(() => setPanels((now) => ({ ...now, wide: localStorage.getItem(PANEL) === 'open' })), []);
  useEffect(() => { document.title = `${unread ? `(${unread}) ` : ''}Undone > Social`; }, [unread]);
  useEffect(() => {
    document.body.dataset.socialMist = 'true';
    return () => { delete document.body.dataset.socialMist; };
  }, []);
  useEffect(() => {
    if (!phone || !(openId || today)) return;
    document.body.dataset.mobileNav = 'hidden';
    return () => { delete document.body.dataset.mobileNav; };
  }, [phone, openId, today]);

  const now = passing.id === openId ? passing.now : NOTHING;
  const panel = narrow ? panels.over : panels.wide;
  const change = useCallback((next: Partial<Passing>) => setPassing((last) => { const id = chatStore.get().openId; return { id, now: { ...(last.id === id ? last.now : NOTHING), ...next } }; }), []);
  const does = useMemo(() => ({
    show, menu: setMenu,
    reply: (replyTo: ChatMessage | null) => change({ replyTo, ...(replyTo && { editing: null }) }),
    edit: (editing: ChatMessage | null) => change({ editing, ...(editing && { replyTo: null }) }),
    pick: (picked: ChatMessage[] | null) => change({ picked, ...(picked && { replyTo: null, editing: null }) }),
    setSearching: (searching: boolean) => change({ searching }),
    setPanel: (on: boolean) => {
      if (matchMedia(NARROW).matches) setPanels((last) => ({ ...last, over: on }));
      else { localStorage.setItem(PANEL, on ? 'open' : 'closed'); setPanels((last) => ({ ...last, wide: on })); }
    },
    insert: (text: string) => insert.current?.(text),
  }), [change]);
  const ui = useMemo<ChatUi>(() => ({ ...does, ...now, panel }), [does, now, panel]);

  // On phones the open page lies on the list: a finger pushes it off, or pulls in what there is to know about this chat.
  const pane = useRef<HTMLElement>(null);
  const beside = useRef<HTMLDivElement>(null);
  const hasPanel = !!chat && panel;
  useDragAway(pane, { on: phone && !!(openId || today) && !hasPanel, skip: '[data-hold], [data-write]', root: page, onAway: () => (openId ? chatStore.open(null) : window.history.back()), onLeft: openId ? () => does.setPanel(true) : undefined });
  useDragAway(beside, { on: narrow && hasPanel, onAway: () => does.setPanel(false) });

  // One thing closes at a time: what lies on top first, the chat last.
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const strong = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (strong && key === 'k' && !dialog) { event.preventDefault(); event.stopImmediatePropagation(); field.current?.focus(); field.current?.select(); }
      else if (strong && key === 'f' && openId && !dialog && !menu) { event.preventDefault(); ui.setSearching(true); }
      else if (strong && key === '/') { event.preventDefault(); show({ kind: 'keys' }); }
    };
    const after = (event: KeyboardEvent) => {
      if (event.defaultPrevented || dialog || menu) return;
      if (event.key === 'Escape') {
        if (ui.picked) ui.pick(null);
        else if (ui.editing) ui.edit(null);
        else if (ui.replyTo) ui.reply(null);
        else if (ui.searching) ui.setSearching(false);
        else if (narrow && panel) ui.setPanel(false);
        else if (openId) chatStore.open(null);
      } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        const chats = linesOf(chatStore.get(), 'all', false).filter((line) => line.chat);
        const next = chats[chats.findIndex(({ id }) => id === openId) + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) chatStore.open(next.id);
      } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey && !(event.target as HTMLElement).closest('input, textarea, [contenteditable], [role=dialog]')) {
        // Whoever just starts typing means the writing line.
        insert.current?.('');
      }
    };
    window.addEventListener('keydown', keys, true);
    window.addEventListener('keydown', after);
    return () => { window.removeEventListener('keydown', keys, true); window.removeEventListener('keydown', after); };
  }, [dialog, menu, ui, openId, narrow, panel]);

  /** Files over somebody in the list are for them. */
  const under = useRef<HTMLElement | null>(null);
  const over = (row: HTMLElement | null) => { if (row === under.current) return; under.current?.removeAttribute('data-takes'); row?.setAttribute('data-takes', ''); under.current = row; };
  const rowOf = (event: React.DragEvent) => { const row = (event.target as HTMLElement).closest<HTMLElement>('[data-row]'); return row && chatStore.get().chats[row.dataset.row!]?.canWrite && !chatStore.get().guest ? row : null; };
  const drag = {
    onDragOver: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      const row = dialog ? null : rowOf(event);
      over(row);
      event.dataTransfer.dropEffect = row || chat?.canWrite ? 'copy' : 'none';
      if (dropping === !!row && !dialog) setDropping(!row);
    },
    onDragLeave: (event: React.DragEvent) => { if (!event.relatedTarget) { setDropping(false); over(null); } },
    onDrop: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setDropping(false);
      const files = [...event.dataTransfer.files];
      const row = dialog ? null : rowOf(event);
      over(null);
      if (row && files.length) {
        const to = chatStore.get().chats[row.dataset.row!];
        chatStore.open(to.id);
        show({ kind: 'files', chat: to, files, text: to.draft ?? '', replyTo: null });
        return;
      }
      if (files.length && chat?.canWrite && !dialog) show({ kind: 'files', chat, files, text: chat.draft ?? '', replyTo: ui.replyTo });
    },
  };
  const openToday = () => {
    if (openId) chatStore.open(null);
    if (phone) window.history.pushState(null, '', `${SOCIAL_PATH}?today=1`);
  };

  return (
    <ChatUiContext.Provider value={ui}>
      <div ref={page} className={styles.page} data-pane={openId ? 'chat' : today ? 'today' : undefined} data-panel={(openId && panel) || undefined} data-carry-root {...drag}>
        <div className={styles.list}><ChatList field={field} today={<TodayRow open={!openId && !phone} onOpen={openToday} />} /></div>
        <main ref={pane} className={styles.pane} data-pane-of={openId ?? undefined}>
          {openId ? <Room key={openId} id={openId} insert={insert} dropping={dropping} /> : (!phone || today) && <div className={styles.today}><Today onOpenPerson={openPerson} onOpenChat={(id) => chatStore.open(id)} onBack={phone ? () => window.history.back() : undefined} /></div>}
        </main>
        {chat && panel && (
          <>
            {narrow && <div className={styles.shade} onClick={() => ui.setPanel(false)} />}
            <div ref={beside} className={styles.panel} data-about={chat.id}><Panel key={chat.id} chat={chat} onClose={() => ui.setPanel(false)} /></div>
          </>
        )}
      </div>
      {menu && <Menus key={JSON.stringify([menu.kind, menu.chat.id])} menu={menu} onClose={() => setMenu(null)} />}
      <CarryTray />
      <SocialAttachSheets />
      {dialog && <Dialogs dialog={dialog} onClose={() => show(null)} />}
    </ChatUiContext.Provider>
  );
}
