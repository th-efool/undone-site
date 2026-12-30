import type { CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { SignupForm } from './SignupForm';
import { isGood, junk, type Signup } from './useSignup';
import styles from './WaitlistWide.module.css';

const PIECE = 'What’s inside a black hole?';

const SPARKS = Array.from({ length: 22 }, (_, i) => ({
  '--a': `${-168 + (i * 156) / 21}deg`,
  '--far': 0.55 + ((i * 7) % 10) / 14,
  '--size': 0.5 + ((i * 3) % 7) / 7,
  '--wait': `${((i * 5) % 9) * 0.05}s`,
}) as CSSProperties);

/** To look at: her bedroom at night, with her phone in the middle of it. */
export function WaitlistWide({ signup }: { signup: Signup }) {
  const { step, buzz, shared, title, isIn, warmth, idle, stirring, invite, reach } = signup;
  return (
    <main id="main-content" data-essential className={styles.night} data-step={step} data-warmth={warmth} data-stirring={stirring || undefined}>
      <div className={styles.glow} aria-hidden="true" />

      <Link href="/" className={styles.brand}>
        <Image data-essential src="/undone-logo-dark.svg" alt="" width={59} height={59} priority />
        <span>UNDONE</span>
      </Link>

      <div className={styles.words}>
        {isIn ? (
          <div className={styles.in}>
            <h1 ref={title} tabIndex={-1}>You’re in. <em>All this is coming.</em></h1>
            <p>We’ll {reach} the day Undone opens, before we tell the world.</p>
            <button type="button" className={styles.go} onClick={invite}>{shared ? 'Link copied' : 'Bring a friend'}</button>
            <Link href="/" className={styles.more}>See what’s waiting inside</Link>
          </div>
        ) : (
          <>
            <h1>Soon, your phone will buzz <em>for a good reason.</em></h1>
            <p><span>Black holes, old films, that dusty guitar. </span>Undone picks something good and brings it to you, a few minutes at a time.</p>
            <SignupForm signup={signup} styles={styles} id="wide" hints={{ email: 'you@example.com', phone: 'optional' }} />
          </>
        )}
      </div>

      <div className={styles.scene} aria-hidden="true">
        <div className={styles.bed}>
          <img data-essential loading="lazy" src="/images/waitlist/asleep.webp" alt="" />
          <img loading="lazy" src="/images/waitlist/awake.webp" alt="" fetchPriority="low" />
          <span className={styles.zzz}><i>z</i><i>z</i><i>z</i></span>
        </div>
        <img data-essential loading="lazy" className={styles.table} src="/images/waitlist/table.webp" alt="" />
        <img data-essential loading="lazy" className={`${styles.burst} ${styles.asleep}`} src="/images/waitlist/burst.webp" alt="" />
        <img loading="lazy" className={`${styles.burst} ${styles.dormant}`} src="/images/waitlist/burst.webp" alt="" />
        <div className={styles.burst}><img loading="lazy" src="/images/waitlist/burst.webp" alt="" /></div>
        <div className={styles.sparks}>{SPARKS.map((spark, i) => <i key={i} style={spark} />)}</div>
        {isIn && [0, 1].map((n) => <img loading="lazy" key={n} className={styles.gull} src="/images/waitlist/gull.webp" alt="" />)}
        <div className={styles.phone} key={idle ? `buzz-${buzz}` : undefined}>
          <div className={styles.glass}>
            <b>2:47</b><small>Thursday</small>
            {(isIn || stirring) && <p data-essential><strong>{PIECE}</strong>3 good minutes</p>}
          </div>
        </div>
        <div className={styles.cards}>
          {idle && !stirring && [2, 1, 0].map((back) => buzz - back).filter((n) => n >= 0).map((n) => {
            const good = isGood(n);
            const [app, text] = good ? ['Undone', PIECE] : junk(n);
            return <div key={n} className={styles.card} data-good={good || undefined} style={{ '--back': buzz - n } as CSSProperties}><small>{app}<i>now</i></small>{text}</div>;
          })}
          {(isIn || stirring) && <div className={`${styles.card} ${styles.good}`}><small>Undone<i>now</i></small>{isIn ? 'You’re on the list.' : 'Got 3 minutes?'}</div>}
        </div>
      </div>
    </main>
  );
}
