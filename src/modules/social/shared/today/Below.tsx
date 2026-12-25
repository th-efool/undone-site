'use client';

import { useState } from 'react';
import type { Today, TodayPerson } from '../cards';
import { placeUnlike } from '../look';
import { BigPrint } from '../picture/BigPrint';
import { Crowd } from '../picture/Crowd';
import button from '../people-ui/Button.module.css';
import { oneThing } from './who';
import styles from './Below.module.css';

const FEW = 6;
/** So many photos in a row are taken in different places. */
const APART = 2;

/** Under today's photo: my groups' photos of today, the last prints, and friends who have been quiet for long. */
export function Below({ data, onOpenChat, onOpenPerson, onNudge }: { data: Today; onOpenChat: (chatId: string) => void; onOpenPerson: (id: string) => void; onNudge: (person: TodayPerson, at: HTMLElement) => void }) {
  const [open, setOpen] = useState<Today['prints'][number] | null>(null);
  const [all, setAll] = useState(false);
  const { groups, outside, me } = data;
  const places = groups.map(({ place }) => place);
  const prints = data.prints.slice(0, all ? undefined : Math.max(3, FEW - groups.length)).map((print, index) => {
    const place = placeUnlike(print.place, [data.place, ...places.slice(-APART)], index);
    places.push(place);
    return { ...print, place };
  });
  return (
    <>
      {groups.length + prints.length > 0 && (
        <ul className={styles.photos} aria-label="Your groups today, and the last days">
          {groups.map((group) => (
            <li key={group.chatId}>
              <button type="button" onClick={() => onOpenChat(group.chatId)}>
                <span className={styles.scene}><Crowd place={group.place} people={group.people.map((one) => ({ ...one, pencil: !one.in }))} /></span>
                <b>{group.title}</b><small>{inWords(group.in, group.total)}</small>
              </button>
            </li>
          ))}
          {prints.map((print) => (
            <li key={print.id}>
              <button type="button" onClick={() => setOpen(print)}>
                <span className={styles.scene}><Crowd place={print.place} people={print.people} /></span>
                <b>{print.title}</b><small>{print.line}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {prints.length < data.prints.length && <button type="button" className={`${button.button} ${styles.older}`} data-kind="white" onClick={() => setAll(true)}>Older photos</button>}
      {outside.length > 0 && (
        <section className={styles.outside} aria-labelledby="quiet">
          <h2 id="quiet">Haven’t been here for a while</h2>
          <ul>
            {outside.map((person) => {
              const thing = oneThing(person, data, 0);
              return (
                <li key={person.id}>
                  <button type="button" onClick={() => onOpenPerson(person.id)}><b>{person.name}</b><small>{person.line}</small></button>
                  {thing?.kind === 'nudge' && <button type="button" className={button.button} data-size="small" data-kind="yellow" aria-haspopup="menu" aria-label={`Nudge ${person.name}`} onClick={(event) => onNudge(person, event.currentTarget)}>Nudge</button>}
                  {thing?.kind === 'said' && <span>{thing.text}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {open && <BigPrint title={open.title} line={open.line} place={open.place} people={open.people} me={me.id} onClose={() => setOpen(null)} />}
    </>
  );
}
/** "2 of 6 are in", "Both of you are in". */
export const inWords = (count: number, total: number) => (count === total ? (total === 2 ? 'Both of you are in' : `All ${total} are in`) : count === 0 ? 'Nobody’s in yet' : `${count} of ${total} ${count === 1 ? 'is' : 'are'} in`);
