import Link from 'next/link';
import { Creature } from '@/src/modules/social/shared/creature/Creature';
import button from '@/src/modules/social/shared/people-ui/Button.module.css';
import styles from './Profile.module.css';

/** An address with nobody behind it, which is also what somebody who blocked me looks like. */
export function NobodyPage() {
  return (
    <main className={styles.page}>
      <div className={styles.lone}>
        <Creature look={{ shape: 'hill', color: 'violet' }} mood="peek" />
        <h1>Nobody lives <em>here</em></h1>
        <p>Maybe they changed their username, or there’s a letter too many.</p>
        <div className={styles.acts}><Link href="/people" className={button.button}>Find people</Link></div>
      </div>
    </main>
  );
}
