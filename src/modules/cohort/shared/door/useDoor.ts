'use client';

import { useState } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { doorOf, type HomeDoor, type Mine } from '../manage';

/** Every cohort I run. Home and the management pages read the same answer, so what is dealt with there is gone here. */
export const mineQuery = queryOptions({
  queryKey: ['manage', 'mine'], staleTime: 30_000,
  queryFn: async (): Promise<Mine> => {
    const response = await fetch(apiUrl('/api/cohort/manage'), { credentials: 'include' });
    const data = await response.json().catch(() => null) as (Mine & { error?: string }) | null;
    if (!response.ok || !data) throw new Error(data?.error ?? 'That didn’t work. Try again.');
    return data;
  },
});

/**
 * Null: nothing to show, because they run nothing. `first` comes with the page; null there means it took too long, so the browser asks.
 * Somebody who comes back from managing may see an old page: then it is asked again, and never read from what was kept.
 */
export function useDoor(first: HomeDoor | null | undefined): HomeDoor | null {
  const client = useQueryClient();
  const [back] = useState(() => client.getQueryState(mineQuery.queryKey) !== undefined);
  const mine = useQuery({ ...mineQuery, enabled: first === null || (back && !!first?.runs.length), refetchOnMount: 'always' });
  const door = mine.data && mine.isFetchedAfterMount ? doorOf(mine.data) : first;
  return door?.runs.length ? door : null;
}
