import Link from 'next/link';
import type { Friend, Me } from '@/src/modules/social/shared/contracts';
import { Face } from '@/src/modules/social/shared/face/Face';
import { since } from '@/src/modules/social/shared/ago';
import styles from './BodyDoubling.module.css';

/** Friends who are at it this minute, each with the seat next to them still free. */
export function LearningNow({ friends, me }: { friends: Friend[]; me: Me }) {
  if (friends.length === 0) {
    return (
      <section className={styles.first}>
        <Face person={me} />
        <p><b>Start, and your friends can join you.</b>They’ll see you’re here, and you’ll see them sit down.</p>
        <Link href="/play" className={styles.go}>Start learning</Link>
      </section>
    );
  }
  return (
    <section className={styles.now} aria-label="Learning now" data-one={friends.length === 1 || undefined}>
      {friends.map((friend) => (
        <article key={friend.id} className={styles.live}>
          <span className={styles.seats} aria-hidden="true"><Face person={friend} /><Face person={me} /></span>
          <div>
            <h2>{friend.name}</h2>
            <p suppressHydrationWarning>{friend.now ? since(friend.now.since) : 'in a study room'}</p>
          </div>
          <Link href={friend.now ? `/play?with=${encodeURIComponent(friend.id)}` : `/studyroom/${friend.studyRoom!.id}`} className={styles.go}>Join {friend.name}</Link>
        </article>
      ))}
    </section>
  );
}
