import Link from 'next/link';
import { Face } from '../face/Face';
import type { PersonRow } from '../people';
import { pageOf } from './api';
import { FollowButton } from './FollowButton';
import { PersonCard } from './PersonCard';
import styles from './PersonLine.module.css';

/** Somebody in a list: their face and name lead to their page, and one button. `children` replace that button. */
export function PersonLine({ row, size, children }: { row: PersonRow; size?: 'small'; children?: React.ReactNode }) {
  const { person, tie, followsMe, why } = row;
  return (
    <div className={styles.line} data-size={size}>
      <PersonCard person={person}>
        <Link href={pageOf(person)} className={styles.who} data-person>
          <Face person={person} />
          <span className={styles.words}>
            <span><b>{person.fullName}</b>{person.username && !size && <span>@{person.username}</span>}</span>
            {why && <small>{why}</small>}
          </span>
        </Link>
      </PersonCard>
      {children ?? <FollowButton person={person} state={{ tie, followsMe, asksMe: false }} size={size} message />}
    </div>
  );
}
