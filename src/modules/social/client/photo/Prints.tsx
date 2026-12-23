'use client';

import { useState } from 'react';
import type { Print } from '@/src/modules/social/shared/contracts';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { listOf } from '@/src/modules/social/shared/photo';
import { Picture } from './Picture';
import { sharePhoto } from './sharePhoto';
import styles from './Prints.module.css';

const weekday = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en', { weekday: 'long', timeZone: 'UTC' });
const captionOf = ({ day, people, all }: Print, me: string) => {
  const inIt = people.some(({ id }) => id === me);
  const says = all ? (people.length === 2 ? 'Both of us!' : 'All of us!') : !inIt ? 'Without you' : people.length === 1 ? 'Just you' : people.length === 2 ? 'Just us two' : null;
  return says ? `${weekday(day)}. ${says}` : weekday(day);
};

/** Shares a photo, or says why not. */
export function useSharePhoto() {
  const toast = useToast();
  return async (photo: Parameters<typeof sharePhoto>[0]) => {
    try {
      if (await sharePhoto(photo) === 'saved') toast.success('Saved to your downloads.');
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toast.error('The photo didn’t come out. Try again.');
    }
  };
}

/** Photos of days that are over. Each opens large and can be shared. */
export function Prints({ prints, me }: { prints: Print[]; me: string }) {
  const [open, setOpen] = useState<Print | null>(null);
  const share = useSharePhoto();
  const indexOfMe = (print: Print) => print.people.findIndex(({ id }) => id === me);
  return (
    <>
      <ul className={styles.prints}>
        {prints.map((print) => (
          <li key={print.day}>
            <button type="button" className={styles.print} onClick={() => setOpen(print)}>
              <Picture place={print.place} people={print.people} me={indexOfMe(print)} always />
              <span>{captionOf(print, me)}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <PaperSheet title={captionOf(open, me)} wide onClose={() => setOpen(null)}>
          <div className={styles.large}><Picture place={open.place} people={open.people} me={indexOfMe(open)} always label={`${listOf(open.people.map(({ name }) => name))} in the photo`} /></div>
          <button type="button" className={paper.main} onClick={() => share({ place: open.place, people: open.people, me: Math.max(0, indexOfMe(open)), caption: captionOf(open, me) })}>Share it</button>
        </PaperSheet>
      )}
    </>
  );
}
