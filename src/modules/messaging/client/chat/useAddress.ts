import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { SOCIAL_PATH } from '../../shared/chat';
import { chatStore, useChats } from './store';
import type { ChatUi } from './ui';
import { useTell } from './useTell';

const put = (query = '') => window.history.replaceState(null, '', `${SOCIAL_PATH}${query}`);

/** Keeps the address and the open chat the same: a link opens its chat, opening a chat changes the address, and Back closes it again. */
export function useAddress(show: ChatUi['show']) {
  const params = useSearchParams();
  const tell = useTell();
  const open = useRef<string | null>(null);
  /** Null until the server said who I am. */
  const guest = useChats((state) => (state.status === 'ready' ? state.guest : null));
  const [to, text] = [params.get('to'), params.get('text')];
  /** Whether going back lands on this page without a chat. */
  const mayGoBack = useRef(false);

  useEffect(() => {
    const [chat, seq, join, cohort] = ['chat', 'm', 'join', 'cohort'].map((key) => params.get(key));
    if (join) { show({ kind: 'join', code: join }); put(chat ? `?chat=${chat}` : ''); return; }
    if (params.has('to')) return;
    if (cohort) {
      void tell(chatStore.openWith({ cohortId: cohort }).catch((error) => { put(); throw error; }));
      return;
    }
    open.current = chat;
    if (!chat) mayGoBack.current = false;
    chatStore.open(chat, Number(seq) || undefined);
    if (chat && seq) put(`?chat=${chat}`);
  }, [params, show, tell]);

  useEffect(() => {
    if (!to || guest === null || params.has('join')) return;
    if (guest) { show({ kind: 'account', userId: to, text: text ?? undefined }); put(); return; }
    void tell(chatStore.openWith({ userId: to }).then(({ id }) => {
      const draft = chatStore.get().chats[id]?.draft;
      if (text && !draft?.includes(text)) chatStore.draft(id, draft ? `${draft} ${text}` : text);
      // Also when the chat was open already: the words are added once.
      put(`?chat=${id}`);
    }).catch((error) => { put(); throw error; }));
  }, [params, to, text, guest, show, tell]);

  useEffect(() => chatStore.subscribe(() => {
    const { openId } = chatStore.get();
    if (openId === open.current) return;
    open.current = openId;
    const now = new URLSearchParams(window.location.search);
    if (now.get('chat') === openId) return;
    if (openId && (['chat', 'to', 'cohort'].some((key) => now.has(key)))) put(`?chat=${openId}`);
    else if (openId) { window.history.pushState(null, '', `${SOCIAL_PATH}?chat=${openId}`); mayGoBack.current = true; }
    else if (mayGoBack.current) window.history.back();
    else put();
  }), []);
  // The clock is part of today: ?clock
  return { today: params.has('today') || params.has('clock') };
}
