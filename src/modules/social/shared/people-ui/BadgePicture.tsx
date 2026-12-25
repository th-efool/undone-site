import { badgeOf } from '../badges';
import styles from './BadgePicture.module.css';

/** A badge: in colour once it is theirs, a pencil sketch before, and a closed door while it is still a surprise. */
export function BadgePicture({ badge, got }: { badge: string; got: boolean }) {
  const door = !got && badgeOf(badge)?.surprise;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own
    <img className={styles.badge} src={`/images/people/badges/${door ? 'surprise' : badge}.webp`} alt="" width={320} height={320} loading="lazy" data-pencil={!got || undefined} />
  );
}
