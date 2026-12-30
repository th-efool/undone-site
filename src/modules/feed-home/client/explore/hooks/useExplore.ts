import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ExploreBite, ExploreCatalog } from '@/src/modules/feed-home/shared/explore/contracts';
import { toMapCohorts, type MapCohort } from '../lib/catalog';

async function fetchCatalog(): Promise<ExploreCatalog> {
  const response = await fetch('/api/explore');
  if (!response.ok) throw new Error(`Explore catalogue failed (${response.status})`);
  return response.json();
}

const NONE: MapCohort[] = [];
const NO_BITES: ExploreBite[] = [];

/** `initial` comes from the server render; the browser only fetches when that is missing or old. */
export function useExplore(initial?: ExploreCatalog, enabled = true) {
  const { data, isError, isPending, refetch } = useQuery({
    queryKey: ['explore'],
    queryFn: fetchCatalog,
    initialData: initial,
    enabled,
    staleTime: 300_000,
    refetchOnWindowFocus: false,
    retry: 1,
    meta: { silent: true },
  });
  const cohorts = useMemo(() => (data ? toMapCohorts(data.cohorts) : NONE), [data]);
  return { cohorts, bites: data?.bites ?? NO_BITES, isError, isPending, retry: () => void refetch() };
}
