'use client';

import React from 'react';
import Link from 'next/link';
import { Flame } from 'lucide-react';
import { sparks } from '@undone/notes-board/feel';
import { wobble } from '@/src/client/feel/bursts';
import { useSpin } from '@/src/client/feel/useSpin';
import { levelOf, type StudyProgress } from '@/src/modules/studyroom/shared/studyroom/openRooms';
import { Widget } from './Widget';
import styles from './ProgressWidget.module.css';

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** `null` is a guest: nothing is kept for them. */
export function ProgressWidget({ progress, returnTo, onClose }: { progress: StudyProgress | null | undefined; returnTo: string; onClose: () => void }) {
  const coin = useSpin();
  const { level, into, needs } = levelOf(progress?.totalMinutes ?? 0);
  return (
    <Widget id="progress" title="Progress" onClose={onClose}>
      {progress === null ? (
        <p className={styles.guest}>
          <Link href={`/auth?returnTo=${encodeURIComponent(returnTo)}`}>Make a free account</Link> to keep your minutes and your streak.
        </p>
      ) : (
        <>
          <div className={styles.level}>
            <b ref={coin} aria-hidden="true">{level}</b>
            <div>
              <strong>Level {level}</strong>
              <progress max={needs} value={into} aria-label={`${into} of ${needs} minutes to the next level`} />
              <small>{into} / {needs} min</small>
            </div>
          </div>
          <div className={styles.streak}>
            <Flame size={26} strokeWidth={1.6} fill="currentColor" aria-hidden="true" data-lit={progress?.streak ? true : undefined}
              onPointerDown={(event) => { wobble(event.currentTarget); if (progress?.streak) sparks(event.clientX, event.clientY - 6, ['#ff9d42', '#ffd475', '#ffe7b0']); }} />
            <div><strong>{plural(progress?.streak ?? 0, 'day')}</strong><small>Best {plural(progress?.longestStreak ?? 0, 'day')}</small></div>
            <div><strong>{progress?.todayMinutes ?? 0} min</strong><small>today</small></div>
          </div>
          <ol className={styles.week} aria-label="The last seven days">
            {(progress?.week ?? []).map(({ day, done, minutes }) => (
              <li key={day} data-done={done || undefined} title={`${new Date(`${day}T12:00:00`).toLocaleDateString('en', { weekday: 'long' })}: ${done ? 'kept' : 'not yet'}, ${minutes} min`} />
            ))}
          </ol>
        </>
      )}
    </Widget>
  );
}
