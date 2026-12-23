'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { CONSENT, DIAL, cleanEmail, cleanPhone, type Channel } from '../../shared/waitlist';
import styles from './Waitlist.module.css';

/** What a phone usually buzzes for. */
const JUNK = [
  ['Storage', 'Your storage is almost full'],
  ['Shopping', 'Last chance! 10% off socks'],
  ['Social', '3 people you may know'],
  ['Delivery', 'How was your parcel?'],
  ['Screen time', 'Up 22% from last week'],
  ['Games', 'Your cows miss you'],
] as const;
/** Every fourth buzz is a good one, so nobody has to sign up to see what we mean. */
const isGood = (n: number) => n % 4 === 3;
const PIECE = 'What’s inside a black hole?';

const SPARKS = Array.from({ length: 22 }, (_, i) => ({
  '--a': `${-168 + (i * 156) / 21}deg`,
  '--far': 0.55 + ((i * 7) % 10) / 14,
  '--size': 0.5 + ((i * 3) % 7) / 7,
  '--wait': `${((i * 5) % 9) * 0.05}s`,
}) as CSSProperties);

const never = () => () => {};
const country = () => {
  if (/Kolkata|Calcutta/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) return 'IN';
  const region = new Intl.Locale(navigator.language).region ?? '';
  return DIAL[region] ? region : 'IN';
};

type Problem = { field?: 'email' | 'phone'; text: string };

export function Waitlist() {
  const near = useSyncExternalStore(never, country, () => 'IN');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [picked, setLand] = useState('');
  const land = picked || near;
  const [channel, setChannel] = useState<Channel>('whatsapp');
  const [step, setStep] = useState<'ask' | 'sending' | 'in'>('ask');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [buzz, setBuzz] = useState(3);
  const [shared, setShared] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  /** False until the page is alive: a form sent before that would put the email in the address bar. */
  const alive = useSyncExternalStore(never, () => true, () => false);

  const goodEmail = !!cleanEmail(email);
  const goodPhone = !!cleanPhone(phone, DIAL[land]);
  const isIn = step === 'in';
  /** The better the answers, the warmer the phone. The junk stops as soon as something good is on its way. */
  const warmth = isIn ? 3 : (goodEmail ? 1 : 0) + (goodPhone ? 1 : 0);
  const idle = !isIn && warmth === 0;
  const stirring = idle && isGood(buzz);

  // Someone quick may have typed before the page came alive. The boxes keep it, and this reads it.
  useEffect(() => {
    const read = requestAnimationFrame(() => {
      if (!form.current) return;
      const typed = new FormData(form.current);
      setEmail(String(typed.get('email')));
      setPhone(String(typed.get('phone')));
    });
    return () => cancelAnimationFrame(read);
  }, []);

  useEffect(() => {
    if (!idle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => { if (!document.hidden) setBuzz((n) => n + 1); }, stirring ? 4600 : 2400);
    return () => clearInterval(timer);
  }, [idle, stirring]);

  useEffect(() => { if (isIn) title.current?.focus({ preventScroll: true }); }, [isIn]);

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step !== 'ask') return;
    const sent = event.currentTarget;
    const wrong: Problem | null = !goodEmail ? { field: 'email', text: 'That email doesn’t look right yet.' }
      : phone.trim() && !goodPhone ? { field: 'phone', text: 'That number doesn’t look right yet.' } : null;
    setProblem(wrong);
    if (wrong) return (sent.elements.namedItem(wrong.field!) as HTMLElement).focus();
    setStep('sending');
    try {
      const website = new FormData(sent).get('website');
      const reply = await fetch('/api/waitlist', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, phone: cleanPhone(phone, DIAL[land]) ?? '', channel, website }),
      });
      if (!reply.ok) throw new Error((await reply.json().catch(() => null))?.error);
      (document.activeElement as HTMLElement | null)?.blur();
      window.scrollTo({ top: 0 });
      // On a phone that can, the promise is kept on the spot.
      navigator.vibrate?.([90, 60, 90, 60, 260]);
      setStep('in');
    } catch (error) {
      setStep('ask');
      setProblem({ text: (error instanceof Error && !(error instanceof TypeError) && error.message) || 'That didn’t go through. Please try again.' });
    }
  };

  const invite = async () => {
    const link = `${window.location.origin}/waitlist`;
    try {
      if (navigator.share) return await navigator.share({ title: 'Undone', text: 'I just got in line for Undone. Come with me?', url: link });
      await navigator.clipboard.writeText(link);
      setShared(true);
    } catch { /* They closed the share sheet. */ }
  };

  const reach = goodPhone ? `${channel === 'whatsapp' ? 'WhatsApp' : 'text'} you` : 'email you';

  return (
    <main id="main-content" className={styles.night} data-step={step} data-warmth={warmth} data-stirring={stirring || undefined}>
      <div className={styles.glow} aria-hidden="true" />

      <Link href="/" className={styles.brand}>
        <Image src="/undone-logo-dark.svg" alt="" width={59} height={59} priority />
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
            <form ref={form} onSubmit={send} noValidate>
              <label className={styles.field} data-good={goodEmail || undefined} data-wrong={problem?.field === 'email' || undefined}>
                <span>Email</span>
                <input data-bare-input name="email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" onChange={(e) => { setEmail(e.target.value); setProblem(null); }} aria-invalid={problem?.field === 'email'} aria-describedby="waitlist-note" required />
              </label>
              <div className={styles.field} data-good={goodPhone || undefined} data-wrong={problem?.field === 'phone' || undefined}>
                <label htmlFor="waitlist-phone">Phone</label>
                <span className={styles.land}>
                  <b aria-hidden="true">+{DIAL[land]}</b>
                  <select aria-label="Country code" value={land} onChange={(e) => setLand(e.target.value)}>
                    {Object.entries(DIAL).map(([code, dial]) => <option key={code} value={code}>{code} +{dial}</option>)}
                  </select>
                </span>
                <input data-bare-input id="waitlist-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="optional" onChange={(e) => { setPhone(e.target.value); setProblem(null); }} aria-invalid={problem?.field === 'phone'} aria-describedby="waitlist-note" />
                <span className={styles.by} role="radiogroup" aria-label="How should we reach this number?">
                  {(['whatsapp', 'sms'] as const).map((way) => (
                    <label key={way}>
                      <input type="radio" name="channel" value={way} checked={channel === way} onChange={() => setChannel(way)} />
                      <i>{way === 'whatsapp' ? 'WhatsApp' : 'Text'}</i>
                    </label>
                  ))}
                </span>
              </div>
              <input className={styles.trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <button type="submit" disabled={!alive} className={styles.go} aria-disabled={step === 'sending'}>{step === 'sending' ? 'One second…' : 'Wake me when it opens'}</button>
              <p id="waitlist-note" className={styles.note} role={problem ? 'alert' : undefined} data-wrong={!!problem || undefined}>
                {problem?.text ?? <>{CONSENT.text} <Link href="/policy">Privacy</Link></>}
              </p>
            </form>
          </>
        )}
      </div>

      <div className={styles.scene} aria-hidden="true">
        <div className={styles.bed}>
          <img src="/images/waitlist/asleep.webp" alt="" />
          <img src="/images/waitlist/awake.webp" alt="" fetchPriority="low" />
          <span className={styles.zzz}><i>z</i><i>z</i><i>z</i></span>
        </div>
        <img className={styles.table} src="/images/waitlist/table.webp" alt="" />
        <img className={`${styles.burst} ${styles.asleep}`} src="/images/waitlist/burst.webp" alt="" />
        <img className={`${styles.burst} ${styles.dormant}`} src="/images/waitlist/burst.webp" alt="" />
        <div className={styles.burst}><img src="/images/waitlist/burst.webp" alt="" /></div>
        <div className={styles.sparks}>{SPARKS.map((spark, i) => <i key={i} style={spark} />)}</div>
        {isIn && [0, 1].map((n) => <img key={n} className={styles.gull} src="/images/waitlist/gull.webp" alt="" />)}
        <div className={styles.phone} key={idle ? `buzz-${buzz}` : undefined}>
          <div className={styles.glass}>
            <b>2:47</b><small>Thursday</small>
            {(isIn || stirring) && <p><strong>{PIECE}</strong>3 good minutes</p>}
          </div>
        </div>
        <div className={styles.cards}>
          {idle && !stirring && [2, 1, 0].map((back) => buzz - back).filter((n) => n >= 0).map((n) => {
            const good = isGood(n);
            const [app, text] = good ? ['Undone', PIECE] : JUNK[(n - Math.floor(n / 4)) % JUNK.length];
            return <div key={n} className={styles.card} data-good={good || undefined} style={{ '--back': buzz - n } as CSSProperties}><small>{app}<i>now</i></small>{text}</div>;
          })}
          {(isIn || stirring) && <div className={`${styles.card} ${styles.good}`}><small>Undone<i>now</i></small>{isIn ? 'You’re on the list.' : 'Got 3 minutes?'}</div>}
        </div>
      </div>
    </main>
  );
}
