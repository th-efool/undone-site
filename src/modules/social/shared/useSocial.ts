'use client';

import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { useToast } from '@/src/client/hooks/useToast';
import type { Company } from './look';
import type { SocialAction } from './contracts';
import { setServerTime } from './today/time';

/** Asks something under /api/social; what went wrong comes back in words the page may show. */
export async function askSocial<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(apiUrl(`/api/social${path}`), {
    credentials: 'include', signal: AbortSignal.timeout(20_000), ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  }).catch(() => { throw new Error('You seem to be offline.'); });
  setServerTime(response.headers.get('date'));
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new Error(answer?.error ?? 'That didn’t work. Try again.');
  return answer as T;
}
export const why = (problem: unknown) => (problem instanceof Error ? problem.message : 'That didn’t work. Try again.');

/** Everything that can be done with friends, one thing at a time. */
export function useAct() {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  /** False when it did not work; says out loud what happened either way. `quiet`: the page shows it already. */
  const act = async (action: SocialAction, quiet = false) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    try {
      const answer = await askSocial<{ message: string | null; inside?: { item: Company | null; text: string | null } }>('', action);
      void client.invalidateQueries({ queryKey: ['social'] });
      void client.invalidateQueries({ queryKey: ['social-pulse'] });
      if (answer.message && !quiet) toast.success(answer.message);
      return answer;
    } catch (problem) {
      toast.error(why(problem));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { act, busy };
}
export type Act = ReturnType<typeof useAct>['act'];
