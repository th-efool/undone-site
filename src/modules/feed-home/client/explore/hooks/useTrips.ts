import { useQuery } from '@tanstack/react-query';
import type { Trip } from '@/src/modules/feed-home/shared/explore/suitcase';

async function fetchTrips(): Promise<Trip[]> {
  const response = await fetch('/api/explore/suitcase');
  if (!response.ok) throw new Error(`Suitcase failed (${response.status})`);
  return ((await response.json()) as { trips: Trip[] }).trips;
}

const NONE: Trip[] = [];

/** What this learner has started and finished. */
export function useTrips() {
  const { data, isError, refetch } = useQuery({ queryKey: ['explore', 'suitcase'], queryFn: fetchTrips, staleTime: 60_000, refetchOnWindowFocus: false, retry: 1, meta: { silent: true } });
  return { trips: data ?? NONE, isError, retry: () => void refetch() };
}
