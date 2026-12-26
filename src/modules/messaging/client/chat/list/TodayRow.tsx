'use client';

import { useQuery } from '@tanstack/react-query';
import { placeOf, pictureOf } from '@/src/modules/social/shared/look';
import type { Today } from '@/src/modules/social/shared/cards';
import { todayQuery } from '@/src/modules/social/shared/today/api';
import { useNews } from '@/src/modules/social/shared/today/useNews';
import { studyingNow, together } from '@/src/modules/social/shared/today/who';
import { SOCIAL_PATH } from '../../../shared/chat';
import styles from './List.module.css';

/** The one thing about today worth a line. */
function wordsOf(today: Today): string {
  const [first] = studyingNow(today);
  const inPhoto = today.people.filter((person) => person.in);
  if (first) return `${first.names} ${first.from === first.to && first.names !== 'You' ? 'is' : 'are'} in ${first.room.title}`;
  if (today.people.length < 2) return 'There’s room next to you';
  if (inPhoto.length === today.people.length) return 'Everybody’s in';
  if (!inPhoto.length) return 'Nobody’s in yet';
  return inPhoto.length > 2 ? `${inPhoto.length} are in the photo` : `${together(inPhoto, today.me.id)} ${inPhoto.length > 1 || inPhoto[0].id === today.me.id ? 'are' : 'is'} in`;
}

/** Always the first row: the group photo of the day. */
export function TodayRow({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const { data, dataUpdatedAt } = useQuery(todayQuery);
  useNews(data?.news, dataUpdatedAt);
  const middle = data && [...data.people].sort((a, b) => Number(b.in) - Number(a.in)).slice(0, 3);
  return (
    <a href={`${SOCIAL_PATH}?today=1`} className={styles.row} aria-current={open || undefined} draggable={false} onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onOpen(); }}>
      <span className={styles.photo} style={{ backgroundImage: `url(${placeOf(data?.place ?? 'quay')})` }} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element -- small drawings of the site's own */}
        {middle?.map((person) => <img key={person.id} src={pictureOf(person.look, !person.in)} alt="" />)}
      </span>
      <span className={styles.words}>
        <span className={styles.top}><b>Today</b>{data && data.people.length > 1 && !open && <time>{data.people.filter((person) => person.in).length} of {data.people.length}</time>}</span>
        <span className={styles.under}><span>{data ? wordsOf(data) : 'The group photo'}</span></span>
      </span>
    </a>
  );
}
