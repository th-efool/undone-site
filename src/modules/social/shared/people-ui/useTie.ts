'use client';

import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/src/client/hooks/useToast';
import { peopleApi } from './api';
import { tieAfter, type TieAction, type TieState } from './ties';

/** Puts a new tie into everything we already know about that person: lists, pages and cards. */
function patch<T>(known: T, id: string, next: TieState): T {
  if (Array.isArray(known)) return known.map((item) => patch(item, id, next)) as T;
  if (!known || typeof known !== 'object') return known;
  const one = known as T & { person?: { id?: string }; tie?: unknown };
  if (one.tie && one.person) return one.person.id === id ? { ...one, ...next } : one;
  return Object.fromEntries(Object.entries(known).map(([key, value]) => [key, patch(value, id, next)])) as T;
}

/** How I stand to somebody and what changes it: at once on the screen, back again when it did not work. */
export function useTie(person: { id: string; name: string }, given: TieState, { open, onChange }: { open?: boolean; onChange?: (next: TieState) => void } = {}) {
  const client = useQueryClient();
  const toast = useToast();
  const key = `${given.tie} ${given.followsMe} ${given.asksMe}`;
  const [mine, setMine] = useState<{ on: string; state: TieState } | null>(null);
  const running = useRef(false);
  const now = mine?.on === key ? mine.state : given;
  const act = async (action: TieAction, back = false) => {
    if (running.current) return false;
    running.current = true;
    setMine({ on: key, state: tieAfter(now, action, { open, back }) });
    try {
      const next = await peopleApi.act(action === 'accept' ? { action, userId: person.id, back } : { action, userId: person.id });
      setMine({ on: key, state: next });
      client.setQueriesData({ queryKey: ['people'] }, (known: unknown) => patch(known, person.id, next));
      onChange?.(next);
      return true;
    } catch (problem) {
      setMine({ on: key, state: now });
      toast.error((problem as Error).message);
      return false;
    } finally {
      running.current = false;
    }
  };
  return { now, act };
}
