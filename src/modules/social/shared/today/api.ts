'use client';

import { queryOptions } from '@tanstack/react-query';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import type { GroupToday, Today } from '../cards';
import { memoryHeader } from '../moments/store';
import type { MyCard } from '../people';
import { askSocial } from '../useSocial';

/** Me and my partners. Phones show it only at this address. */
export const TODAY_PATH = `${SOCIAL_PATH}?today=1`;
/** Everything that changes when somebody does their day lies under this key. */
const SOCIAL = 'social';
const MINUTE = 60_000;

export const todayQuery = queryOptions({
  queryKey: [SOCIAL, 'today'], queryFn: () => askSocial<Today>('/today', undefined, false, memoryHeader()), staleTime: MINUTE / 2, refetchOnMount: true, refetchOnWindowFocus: true, retry: 1, meta: { silent: true },
});
/** Me, for the account card. Asked for when somebody reaches for it, not on every page. */
export const myCardQuery = queryOptions({
  queryKey: [SOCIAL, 'me'], queryFn: () => askSocial<MyCard>('/me'), staleTime: MINUTE / 2, refetchOnMount: true, retry: 1, meta: { silent: true },
});
/** How today goes in one group, or of a friend and me. Null when there is none; a chat goes on without it. */
export const chatTodayQuery = (chatId: string) => queryOptions({
  queryKey: [SOCIAL, 'chat', chatId], queryFn: () => askSocial<GroupToday>(`/today/${encodeURIComponent(chatId)}`).catch(() => null), staleTime: MINUTE, refetchOnMount: true, refetchOnWindowFocus: true, meta: { silent: true },
});
