'use client';

import { createContext, useContext } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ToastContext } from '@/src/client/components/global/Toast/ToastProvider';
import { useToast } from '@/src/client/hooks/useToast';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { may, type ManageHead, type ProblemCode, type Right } from '@/src/modules/cohort/shared/manage';

const Head = createContext<ManageHead | null>(null);
export const HeadProvider = Head.Provider;
/** The cohort these pages are about, and who I am in it. */
export function useHead() {
  const head = useContext(Head)!;
  return { ...head, may: (right: Right) => may(head.role, right) };
}

export class Failure extends Error {
  constructor(message: string, readonly code: ProblemCode) { super(message); }
}
const LOST = 'No connection. Nothing was changed.';
/** `last`: the page is going away, and this still has to arrive. */
export async function ask<T>(path: string, body?: unknown, last = false): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), { credentials: 'include', keepalive: last, ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch { throw new Failure(LOST, 'failed'); }
  const data = await response.json().catch(() => null) as (T & { error?: string; code?: ProblemCode }) | null;
  if (!response.ok || !data) throw new Failure(data?.error ?? 'That didn’t work. Try again.', data?.code ?? 'failed');
  return data;
}
export const areaPath = (cohortId: string, area: string, query: Record<string, string | null | undefined> = {}) => {
  const words = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => !!entry[1])).toString();
  return `/api/cohort/${encodeURIComponent(cohortId)}/manage/${area}${words && `?${words}`}`;
};
export const areaKey = (cohortId: string, ...rest: unknown[]) => ['manage', cohortId, ...rest];

export function useArea<T>(area: string, { query = {}, enabled = true }: { query?: Record<string, string | null | undefined>; enabled?: boolean } = {}) {
  const { id } = useHead();
  return useQuery({
    queryKey: areaKey(id, area, query), queryFn: () => ask<T>(areaPath(id, area, query)), enabled, staleTime: 15_000,
    // A refusal stays one; only a lost connection is worth asking again.
    retry: (count, error) => count < 2 && (error as Failure).code === 'failed',
  });
}

type Change = { area: string; body: Record<string, unknown>; /** What to say when it worked. */ said?: string };
/** Changes something, says so, offers to take it back, and reads again whatever is on screen. */
export function useChange<T extends object = { changeId?: string | null }>() {
  const { id } = useHead();
  const client = useQueryClient();
  const toast = useToast();
  const add = useContext(ToastContext)?.addToast;
  const refresh = () => client.invalidateQueries({ queryKey: ['manage'] });
  return useMutation({
    mutationFn: ({ area, body }: Change) => ask<T>(areaPath(id, area), body),
    onSuccess: async (answer, { said }) => {
      const { changeId: change, canUndo } = answer as { changeId?: string | null; canUndo?: boolean };
      const undo = async () => {
        try { await ask(areaPath(id, 'undo'), { change }); toast.success('Taken back.'); } catch (error) { toast.error((error as Error).message); }
        await refresh();
      };
      if (said) add?.({ type: 'success', message: said, ...(change && canUndo ? { duration: 8000, action: { label: 'Undo', onPick: () => void undo() } } : {}) });
      await refresh();
    },
    onError: (error) => {
      toast.error(error.message, 8000);
      if ((error as Failure).code !== 'failed') void refresh();
    },
  });
}
