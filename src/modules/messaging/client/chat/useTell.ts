import { useCallback } from 'react';
import { useToast } from '@/src/client/hooks/useToast';

/** Runs something and says so when it did not work. */
export function useTell() {
  const { error } = useToast();
  const say = useCallback((wrong: unknown) => error(wrong instanceof Error ? wrong.message : 'That didn’t work. Try again.', 5000), [error]);
  return useCallback(<T,>(doing: Promise<T>) => doing.catch((wrong) => { say(wrong); return undefined; }), [say]);
}
