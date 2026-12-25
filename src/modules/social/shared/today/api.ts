'use client';

import { useRef, useState } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/src/client/hooks/useToast';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import type { GroupToday, Running, Today, TogetherAction } from '../cards';
import { askSocial, why } from '../useSocial';
import { isOver, serverNow } from './time';
import { here } from './who';

/** Today's photo, and my clock in its place. Phones show them only at these addresses. */
export const TODAY_PATH = `${SOCIAL_PATH}?today=1`;
export const CLOCK_PATH = `${TODAY_PATH}&clock`;
/** Everything that changes when somebody starts, joins or gets in lies under this key. */
const SOCIAL = 'social';
const MINUTE = 60_000;
/** While my clock is on the screen and somebody could still take the place next to me. */
const WAITING_MS = 15_000;

export const todayQuery = queryOptions({
  queryKey: [SOCIAL, 'today'], queryFn: () => askSocial<Today>('/today'), staleTime: MINUTE / 2, refetchOnMount: true, refetchOnWindowFocus: true,
});
/** Today's photo of one group, or of a friend and me. Null when there is none; a chat goes on without it. */
export const chatTodayQuery = (chatId: string) => queryOptions({
  queryKey: [SOCIAL, 'chat', chatId], queryFn: () => askSocial<GroupToday>(`/today/${encodeURIComponent(chatId)}`).catch(() => null), staleTime: MINUTE, refetchOnMount: true, refetchOnWindowFocus: true,
});

const RUNNING = [SOCIAL, 'running'];
/**
 * My clock: the one that runs, or the last one until I said how it went. Nothing is asked on a timer while there is none;
 * while there is, asking is also what tells the others that I am still here.
 */
export function useMyClock(open = false) {
  const client = useQueryClient();
  const { data, isPending } = useQuery({
    queryKey: RUNNING,
    queryFn: async () => {
      const mine = client.getQueryData<Running | null>(RUNNING);
      const going = mine && !isOver(mine.endsAt, serverNow());
      // Offline for a moment, the clock runs on.
      const answer = await askSocial<{ running: Running | null }>('/together', going ? { action: 'here', id: mine.id } : undefined).catch(() => null);
      return answer ? answer.running : mine ?? null;
    },
    staleTime: 0, refetchOnMount: true, refetchOnWindowFocus: true, refetchIntervalInBackground: true,
    refetchInterval: ({ state: { data: mine } }) => (!mine || isOver(mine.endsAt, serverNow()) ? false : open && here(mine).length < 3 ? WAITING_MS : MINUTE),
  });
  return { clock: data ?? null, isPending };
}

/** Start, join, say, finish, leave. What I do shows at once and goes back when the server says no. Answers with the clock, also the one I just finished. */
export function useTogether() {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = async (action: TogetherAction, atOnce?: (now: Running) => Running | null): Promise<Running | null | false> => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    await client.cancelQueries({ queryKey: RUNNING });
    const before = client.getQueryData<Running | null>(RUNNING);
    if (atOnce && before) client.setQueryData(RUNNING, atOnce(before));
    try {
      const { running: now } = await askSocial<{ running: Running | null }>('/together', action);
      client.setQueryData(RUNNING, action.action === 'finish' ? null : now);
      void client.invalidateQueries({ queryKey: [SOCIAL], predicate: ({ queryKey }) => queryKey[1] !== RUNNING[1] });
      return now;
    } catch (problem) {
      client.setQueryData(RUNNING, before ?? null);
      toast.error(why(problem), 5000);
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { run, busy };
}
