'use client';

import { useMemo } from 'react';
import { Face } from '@/src/modules/social/shared/face/Face';
import { peerColor } from '@/src/modules/notes/shared/live';
import type { LiveView } from './live';
import styles from './Here.module.css';

const MOST = 4;
const nobody: never[] = [];

/** The others, as the page marks them on its notes. */
export const peopleOn = (view?: LiveView) => (view?.people.length ? view.people.map(({ id, name, at, writing }) => ({ id, name, at, writing, color: peerColor(id) })) : nobody);

/** The faces of whoever has this note open too. */
export function Here({ view }: { view?: LiveView }) {
  const people = view?.people ?? nobody;
  const names = useMemo(() => people.map(({ name }) => name).join(', '), [people]);
  if (!people.length) return null;
  return (
    <span className={styles.here} role="img" aria-label={`Here too: ${names}`} title={names}>
      {people.slice(0, MOST).map((person) => <span key={person.id} style={{ borderColor: peerColor(person.id) }}><Face person={person} /></span>)}
      {people.length > MOST && <b>+{people.length - MOST}</b>}
    </span>
  );
}
