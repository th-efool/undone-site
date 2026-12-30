import type { CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { SignupForm } from './SignupForm';
import { isGood, junk, type Signup } from './useSignup';
import styles from './WaitlistPhone.module.css';

const ART = '/images/waitlist/phone/';
/** What a good buzz can bring, in turn. Each is somewhere in the sea below her. */
const PIECES = [
  ['hole', 'What’s inside a black hole?', '3 good minutes'],
  ['guitar', '100 songs in four chords', '4 good minutes'],
  ['giza', 'Inside the Great Pyramid', '5 good minutes'],
] as const;

/** Left and top in percent: around the words, never behind them. */
const STARS = [[6, 4], [17, 7], [82, 5], [93, 9], [2, 19], [96, 20], [2, 29], [97, 30], [3, 33], [96, 35], [12, 38], [86, 41], [22, 43], [72, 39], [50, 44], [94, 47]].map(([left, top], i) => ({
  left: `${left}%`, top: `${top}%`, '--size': 0.5 + ((i * 5) % 7) / 7, '--wait': `${((i * 7) % 11) * -0.6}s`,
}) as CSSProperties);

/**
 * To hold: the visitor's own screen is the phone that buzzes. She sleeps in a bed that turns out to float on everything she
 * always meant to get into. Signing up lets go of the form, and the view pulls back until all of it is there.
 */
export function WaitlistPhone({ signup }: { signup: Signup }) {
  const { step, buzz, shared, title, isIn, warmth, idle, stirring, invite, reach } = signup;
  const [art, piece, time] = PIECES[Math.floor(buzz / 4) % PIECES.length];
  const [app, text] = junk(buzz);
  return (
    <main id="main-content" className={styles.night} data-step={step} data-warmth={warmth} data-buzz={idle ? (isGood(buzz) ? 'good' : 'junk') : undefined}>
      <div className={styles.sky} aria-hidden="true">{STARS.map((star, i) => <i key={i} style={star} />)}</div>

      <Link href="/" className={styles.brand}>
        <Image data-essential src="/undone-logo-dark.svg" alt="" width={59} height={59} priority />
        <span>UNDONE</span>
      </Link>

      <div className={styles.words} key={isIn ? 'in' : 'ask'}>
        {isIn ? (
          <>
            <h1 ref={title} tabIndex={-1}>You’re in. <em>All this is coming.</em></h1>
            <p>We’ll {reach} the day Undone opens, before we tell the world.</p>
          </>
        ) : (
          <>
            <h1>Soon, your phone will buzz <em>for a good reason.</em></h1>
            <p><span>Black holes, old films, that dusty guitar. </span><span>Undone brings you a few good minutes at a time.</span></p>
          </>
        )}
      </div>

      <div className={styles.world} aria-hidden="true">
        <img className={styles.whale} src={`${ART}whale.webp`} alt="" loading="lazy" />
        <div data-essential className={styles.swell} />
        <div className={styles.bob}>
          <div className={styles.bed} key={idle ? `bed-${buzz}` : 'bed'}>
            <img data-essential src="/images/waitlist/asleep.webp" alt="" loading="lazy" />
            <img src="/images/waitlist/awake.webp" alt="" loading="lazy" />
            <span className={styles.zzz}><i>z</i><i>z</i><i>z</i></span>
          </div>
        </div>
        <div className={styles.sea}>
          <img data-essential src={`${ART}sea.webp`} alt="" loading="lazy" />
          <img src={`${ART}sea.webp`} alt="" loading="lazy" />
        </div>
        <div className={styles.swim}><img data-essential src={`${ART}whale.webp`} alt="" loading="lazy" /></div>
        {isIn && [0, 1, 2].map((n) => <img key={n} className={styles.gull} src="/images/waitlist/gull.webp" alt="" />)}
      </div>

      <div className={styles.buzzes} aria-hidden="true">
        {!isIn && (stirring || !idle ? (
          <div key={art} className={`${styles.buzz} ${styles.good}`}>
            <img data-essential src={`${ART}${art}.webp`} alt="" />
            <p><small>Undone<i>now</i></small><b>{piece}</b>{time}</p>
          </div>
        ) : (
          <div key={buzz} className={styles.buzz}><p><small>{app}<i>now</i></small>{text}</p></div>
        ))}
      </div>

      <div className={styles.shade} />
      <SignupForm signup={signup} styles={styles} id="phone" hints={{ email: 'Your email', phone: 'Phone number (optional)' }} />

      {isIn && (
        <div className={styles.next}>
          <button type="button" className={styles.go} onClick={invite}>{shared ? 'Link copied' : 'Bring a friend'}</button>
          <Link href="/">See what’s waiting inside</Link>
        </div>
      )}
    </main>
  );
}
