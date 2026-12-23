'use client';

import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { useToast } from '@/src/client/hooks/useToast';
import type { BodyDoubling, SocialAction } from '@/src/modules/social/shared/contracts';

const KEY = ['body-doubling'];
const FRESH_MS = 60_000;

async function call<T>(init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl('/api/social'), { credentials: 'include', signal: AbortSignal.timeout(20_000), ...init });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? 'That didn’t work. Try again.');
  return body as T;
}

/** The page. It asks again when somebody comes back to the tab, never on a timer. */
export function useSocial(initial?: BodyDoubling) {
  const { data, error, refetch } = useQuery({
    queryKey: KEY, queryFn: () => call<BodyDoubling>(), initialData: initial, staleTime: FRESH_MS, refetchOnWindowFocus: true, refetchOnMount: true,
  });
  return { data, failed: !data && !!error, retry: () => void refetch(), ...useAct() };
}

/** Everything that can be done with friends, one thing at a time. */
export function useAct() {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  /** True when it worked; says out loud what happened either way. */
  const act = async (action: SocialAction) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      const { message, data: next } = await call<{ message: string | null; data: BodyDoubling }>({
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
      });
      client.setQueryData(KEY, next);
      void client.invalidateQueries({ queryKey: ['social-pulse'] });
      if (message) toast.success(message);
      return true;
    } catch (problem) {
      toast.error(problem instanceof Error && problem.name === 'Error' ? problem.message : 'That didn’t work. Try again.');
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { act, busy };
}
export type Act = ReturnType<typeof useAct>['act'];
