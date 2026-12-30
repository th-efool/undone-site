'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { carryFrom } from '@/src/client/feel/carry';
import { Face } from '@/src/modules/social/shared/face/Face';
import { peopleApi } from '@/src/modules/social/shared/people-ui/api';
import { askIn } from '../../utils/askIn';
import ui from '../../components/ui.module.css';
import styles from './BringFriends.module.css';

export interface Bring { me: string; title: string; url: string }
export interface BringFriendsProps { bring: Bring; here: string[]; onNotify: (text: string) => void }

/** Time to change one's mind before the message goes out. */
export const TAKE_BACK_MS = 4000;
/** Who was asked into which room, so that nobody is asked twice by accident. */
const asked = new Set<string>();

/** My friends, by their faces. A press asks one in, and so does putting a face into the room. */
export function BringFriends({ bring, here, onNotify }: BringFriendsProps) {
  const { data } = useQuery({ queryKey: ['people', 'friends', bring.me], queryFn: () => peopleApi.list(bring.me, 'friends', ''), staleTime: 60_000, retry: false });
  const [going, setGoing] = useState<string[]>([]);
  const waiting = useRef(new Map<string, { timer: number; send: () => void }>());
  // Closing the panel is no change of mind: what was asked goes out.
  useEffect(() => {
    const all = waiting.current;
    return () => { all.forEach(({ timer, send }) => { window.clearTimeout(timer); send(); }); all.clear(); };
  }, []);

  const friends = (data?.people ?? []).filter(({ person }) => !here.includes(person.id));
  if (!friends.length) return null;

  const key = (id: string) => `${bring.url} ${id}`;
  const settle = (id: string) => { waiting.current.delete(id); setGoing((was) => was.filter((one) => one !== id)); };
  const ask = (id: string, name: string) => {
    const wait = waiting.current.get(id);
    if (wait) { window.clearTimeout(wait.timer); settle(id); return; }
    if (asked.has(key(id))) return;
    const send = () => {
      asked.add(key(id));
      askIn(id, bring).catch((problem: unknown) => { asked.delete(key(id)); setGoing((was) => [...was]); onNotify(problem instanceof Error ? problem.message : `The invitation to ${name} didn’t go out. Try again.`); });
      settle(id);
    };
    waiting.current.set(id, { send, timer: window.setTimeout(send, TAKE_BACK_MS) });
    setGoing((was) => [...was, id]);
  };

  return (
    <section className={ui.section} aria-label="Bring a friend">
      <h3 className={ui.heading}>Bring a friend</h3>
      <ul className={styles.friends}>
        {friends.map(({ person: { id, name, image } }) => {
          const state = going.includes(id) ? 'going' : asked.has(key(id)) ? 'asked' : undefined;
          return (
            <li key={id}>
              <button
                type="button" data-state={state} disabled={state === 'asked'}
                aria-label={state === 'going' ? `Take the invitation to ${name} back` : state === 'asked' ? `${name} was asked` : `Ask ${name} to come`}
                onClick={() => ask(id, name)} onDragStart={(event) => event.preventDefault()}
                onPointerDown={(event) => {
                  const face = event.currentTarget.firstElementChild as HTMLElement;
                  if (!state) carryFrom(event, () => ({ el: face, goal: (under) => (under.matches('[data-wall]') ? { el: under as HTMLElement, says: `Ask ${name} to come`, here: true, run: () => ask(id, name) } : null) }));
                }}
              >
                <span className={styles.face}><Face person={{ id, image }} /></span>
                <span className={styles.name}>{state === 'going' ? 'Take back' : state === 'asked' ? 'Asked' : name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
