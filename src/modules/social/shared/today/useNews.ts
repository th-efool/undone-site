'use client';

import { useContext, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ToastContext } from '@/src/client/components/global/Toast/ToastProvider';
import type { News } from '../cards';
import { askSocial } from '../useSocial';

const LONG = 12_000;
/** Said on this page already, should the server not have heard that yet. */
const said = new Set<string>();

/** Says what nothing on the page shows, such as "You and Sam are friends now", and only then calls it read. `at`: when the answer came. */
export function useNews(news: News[] | undefined, at: number) {
  const toasts = useContext(ToastContext);
  const router = useRouter();
  const client = useQueryClient();
  useEffect(() => {
    if (!toasts || !news?.length || document.visibilityState === 'hidden') return;
    for (const { id, title, body, href } of news) {
      if (said.has(id)) continue;
      said.add(id);
      toasts.addToast({ type: 'info', duration: LONG, message: `${title}. ${body}`, action: href ? { label: 'Look', onPick: () => router.push(href) } : undefined });
    }
    // When this fails they come again with the next answer, and are only marked, not said twice.
    void askSocial('', { action: 'read', ids: news.map(({ id }) => id) }).then(() => client.invalidateQueries({ queryKey: ['social-pulse'] }), () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each answer
  }, [at]);
}
