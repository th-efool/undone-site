'use client';

import { useEffect, useState } from 'react';
import type { UseNotesResult } from '../../hooks/useNotes';
import { notesRepository } from '../../repositories/notes.repository';
import styles from './NotesFromBefore.module.css';

const hiddenKey = (userId: string) => `undone.notes-from-before-hidden.${userId}`;
const isHidden = (userId: string, ids: string) => {
  try { return window.localStorage.getItem(hiddenKey(userId)) === ids; } catch { return false; }
};

/** Says where the notes are that were written here before logging in, and offers to copy them over. */
export function NotesFromBefore({ notes: { userId, guest, bringOver } }: { notes: UseNotesResult }) {
  const [found, setFound] = useState<{ userId: string; count: number; ids: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!userId || guest) return;
    let active = true;
    notesRepository.notesFromBefore(userId).then(({ notes }) => {
      const ids = notes.map((note) => note.id).sort().join();
      if (active) setFound(notes.length && !isHidden(userId, ids) ? { userId, count: notes.length, ids } : null);
    }).catch((error: unknown) => console.warn('[notes] Could not look for notes from before logging in', error));
    return () => { active = false; };
  }, [userId, guest]);

  if (!found || found.userId !== userId || guest) return null;
  const one = found.count === 1;

  const bring = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await bringOver();
      setFound(null);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };
  const hide = () => {
    try { window.localStorage.setItem(hiddenKey(found.userId), found.ids); } catch { /* Storage is off: asked again next time. */ }
    setFound(null);
  };

  return (
    <section className={styles.box} aria-label="Notes from before you logged in" aria-busy={busy}>
      <p>{one ? 'A note was' : `${found.count} notes were`} written on this device before you logged in.</p>
      {failed && <p role="alert">That didn’t work. {one ? 'The note is' : 'The notes are'} still safe here.</p>}
      <div>
        <button type="button" disabled={busy} onClick={() => void bring()}>{one ? 'Add it to mine' : 'Add them to mine'}</button>
        <button type="button" disabled={busy} onClick={hide}>Not mine</button>
      </div>
    </section>
  );
}
