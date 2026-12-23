'use client';

import clsx from 'clsx';
import { getAvatar } from '@/src/client/mock/avatars';
import type { Person } from '../contracts';
import styles from './Face.module.css';

/** Somebody's photo. `--face` sets the size. */
export function Face({ person, className }: { person: Pick<Person, 'id' | 'image'>; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- photo hosts are whatever people signed in with
    <img className={clsx(styles.face, className)} src={person.image || getAvatar(person.id)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { const image = event.currentTarget; image.onerror = null; image.src = getAvatar(person.id); }} />
  );
}
