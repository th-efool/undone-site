import Link from 'next/link';
import { pictureOf } from '@/src/modules/social/shared/look';
import button from '@/src/modules/social/shared/people-ui/Button.module.css';
import styles from './Profile.module.css';

/** An address with nobody behind it, which is also what somebody who blocked me looks like. */
export function NobodyPage() {
  return (
    <main className={styles.page}>
      <div className={styles.lone}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
        <img src={pictureOf({ face: 'bob', outfit: 'raincoat' }, true)} alt="" />
        <h1>Nobody lives <em>here</em></h1>
        <p>Maybe they changed their username, or there’s a letter too many.</p>
        <div className={styles.acts}><Link href="/people" className={button.button}>Find people</Link></div>
      </div>
    </main>
  );
}
