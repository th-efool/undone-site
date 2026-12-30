'use client';

import clsx from 'clsx';
import { useQuery } from '@tanstack/react-query';
import { moodOf, Row } from '@/src/modules/social/shared/creature/Creature';
import type { Today } from '@/src/modules/social/shared/cards';
import { todayQuery } from '@/src/modules/social/shared/today/api';
import { useNews } from '@/src/modules/social/shared/today/useNews';
import { studyingNow, together } from '@/src/modules/social/shared/today/who';
import { SOCIAL_PATH } from '../../../shared/chat';
import styles from './List.module.css';

/** The one thing about today worth a line. */
function wordsOf(today: Today): string {
  const group = studyingNow(today.people).find(({ room }) => room);
  const up = today.people.filter((person) => person.in);
  const are = (people: typeof up) => (people.length > 1 || people[0].id === today.me.id ? 'are' : 'is');
  if (group) return `${together(group.people, today.me.id)} ${are(group.people)} in ${group.room!.title}`;
  if (today.friends.some(({ state }) => state === 'asking')) return 'Somebody wants to be partners';
  if (today.people.length < 2) return 'There’s room next to you';
  if (up.length === today.people.length) return 'Everybody’s done today';
  if (!up.length) return 'Nobody’s done yet';
  return up.length > 2 ? `${up.length} are done today` : `${together(up, today.me.id)} ${are(up)} done today`;
}

/** Always the first row: me and my partners today. */
export function TodayRow({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const { data, dataUpdatedAt } = useQuery(todayQuery);
  useNews(data?.news, dataUpdatedAt);
  const middle = data && [...data.people].sort((a, b) => Number(b.in) - Number(a.in)).slice(0, 3);
  const liveCount = data ? studyingNow(data.people).reduce((sum, group) => sum + group.people.length, 0) : 0;
  return (
    <a href={`${SOCIAL_PATH}?today=1`} className={clsx(styles.row, styles.todayCard)} aria-current={open || undefined} draggable={false} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onOpen(); }}>
      <span className={styles.crowd} aria-hidden="true">{middle && <Row people={middle.map((person) => ({ id: person.id, look: person.look, mood: moodOf(person) }))} />}</span>
      <span className={styles.words}>
        <span className={styles.top}>
          <b>Today</b>
          {liveCount > 0 ? <span className={styles.livePill}>{liveCount} live</span>
            : data && data.people.length > 1 && !open && <time>{data.people.filter((person) => person.in).length} of {data.people.length}</time>}
        </span>
        <span className={styles.under}><span>{data ? wordsOf(data) : 'You and your partners'}</span></span>
      </span>
    </a>
  );
}
