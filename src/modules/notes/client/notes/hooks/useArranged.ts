import { useCallback, useEffect, useState } from 'react';
import type { Undo } from '../../capture/store';

/** Says that something was put in order, with the way back. */
export type Arranged = (text: string, undo?: Undo) => void;

export function useArranged() {
  const [done, setDone] = useState<{ text: string; undo?: Undo } | null>(null);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), 7000);
    return () => clearTimeout(timer);
  }, [done]);
  const show = useCallback<Arranged>((text, undo) => setDone({ text, undo }), []);
  const undo = done?.undo && (() => {
    setDone(null);
    void done.undo!().catch(() => setDone({ text: 'This could not be undone.' }));
  });
  return { text: done?.text ?? '', undo: undo ?? null, show };
}

/** Lays a note out again. */
export async function tidyUp(userId: string, noteId: string, show: Arranged) {
  try {
    const { tidyNote } = await import('../../capture/store');
    show('Tidied up.', await tidyNote(userId, noteId));
  } catch {
    show('This note could not be tidied up.');
  }
}
