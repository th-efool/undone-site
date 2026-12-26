'use client';

import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/src/client/hooks/useToast';
import { apiUrl } from '@/src/shared/api/apiUrl';
import type { CohortEvent, CohortEvents, NewEvent } from './contracts';

const FAILED = 'That didn’t work. Try again.';
async function ask<T>(cohortId: string, path = '', method = 'GET', body?: object): Promise<T> {
  const response = await fetch(apiUrl(`/api/cohort/${encodeURIComponent(cohortId)}/events${path}`), {
    method, credentials: 'include', signal: AbortSignal.timeout(20_000), ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => { throw new Error('You seem to be offline.'); });
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new Error(answer?.error ?? FAILED);
  return answer as T;
}

const keyOf = (cohortId: string) => ['cohort-events', cohortId];
/** Looks again once a minute while the page is in sight. */
export const eventsQuery = (cohortId: string) => queryOptions({
  queryKey: keyOf(cohortId), queryFn: () => ask<CohortEvents>(cohortId), staleTime: 30_000, refetchInterval: 60_000, refetchOnWindowFocus: true, refetchOnMount: true,
});

export function usePlan(cohortId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (event: NewEvent) => ask<CohortEvent>(cohortId, '', 'POST', event),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['cohort-viewer', cohortId] }); // The number in the tab.
      return client.invalidateQueries({ queryKey: keyOf(cohortId) });
    },
  });
}

/** Coming or not, and calling it off. It shows at once and goes back when the server says no. */
export function useChange(cohortId: string) {
  const client = useQueryClient();
  const toast = useToast();
  const queryKey = keyOf(cohortId);
  return useMutation({
    mutationFn: ({ id, going }: { id: string; going: boolean | 'remove' }) =>
      going === 'remove' ? ask(cohortId, `/${encodeURIComponent(id)}`, 'DELETE') : ask(cohortId, `/${encodeURIComponent(id)}`, 'PUT', { going }),
    onMutate: async ({ id, going }) => {
      await client.cancelQueries({ queryKey });
      const before = client.getQueryData<CohortEvents>(queryKey);
      if (before) {
        client.setQueryData<CohortEvents>(queryKey, {
          ...before, events: going === 'remove' ? before.events.filter((event) => event.id !== id) : before.events.map((event) => (event.id === id ? { ...event, iAmGoing: going } : event)),
        });
      }
      return { before };
    },
    onError: (problem, _, context) => {
      if (context?.before) client.setQueryData(queryKey, context.before);
      toast.error(problem instanceof Error ? problem.message : FAILED);
    },
    onSettled: (_, __, { going }) => {
      if (going === 'remove') void client.invalidateQueries({ queryKey: ['cohort-viewer', cohortId] });
      return client.invalidateQueries({ queryKey });
    },
  });
}
