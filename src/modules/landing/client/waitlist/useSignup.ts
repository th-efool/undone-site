import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { DIAL, cleanEmail, cleanPhone, type Channel } from '../../shared/waitlist';

/** What a phone usually buzzes for. */
const JUNK = [
  ['Storage', 'Your storage is almost full'],
  ['Shopping', 'Last chance! 10% off socks'],
  ['Social', '3 people you may know'],
  ['Games', 'Your cows miss you'],
  ['Screen time', 'Up 22% from last week'],
  ['Delivery', 'How was your parcel?'],
] as const;
/** Every fourth buzz is a good one, so nobody has to sign up to see what we mean. */
export const isGood = (n: number) => n % 4 === 3;
export const junk = (n: number) => JUNK[(n - Math.floor(n / 4)) % JUNK.length];

const never = () => () => {};
const country = () => {
  if (/Kolkata|Calcutta/.test(Intl.DateTimeFormat().resolvedOptions().timeZone)) return 'IN';
  const region = new Intl.Locale(navigator.language).region ?? '';
  return DIAL[region] ? region : 'IN';
};

type Problem = { field?: 'email' | 'phone'; text: string };

/** Everything the waitlist does, whichever of its two designs is on screen. Nothing buzzes until `open`: the page is in view. */
export function useSignup(open = true) {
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
  /** False until the page is alive: a form sent before that would put the email in the address bar. */
  const alive = useSyncExternalStore(never, () => true, () => false);

  const goodEmail = !!cleanEmail(email);
  const goodPhone = !!cleanPhone(phone, DIAL[land]);
  const isIn = step === 'in';
  /** The better the answers, the warmer the picture. The junk stops as soon as something good is on its way. */
  const warmth = isIn ? 3 : (goodEmail ? 1 : 0) + (goodPhone ? 1 : 0);
  const idle = !isIn && warmth === 0;
  const stirring = idle && isGood(buzz);

  // Someone quick may have typed before the page came alive. The boxes keep it, and this reads it.
  useEffect(() => {
    const read = requestAnimationFrame(() => {
      // By now only the design that fits this screen is left.
      const form = document.querySelector<HTMLFormElement>('form[data-waitlist]');
      if (!form) return;
      const typed = new FormData(form);
      setEmail(String(typed.get('email')));
      setPhone(String(typed.get('phone')));
    });
    return () => cancelAnimationFrame(read);
  }, []);

  useEffect(() => {
    if (!open || !idle || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => { if (!document.hidden) setBuzz((n) => n + 1); }, stirring ? 4600 : 2400);
    return () => clearInterval(timer);
  }, [open, idle, stirring]);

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

  return {
    email, phone, land, channel, step, problem, buzz, shared, title, alive, goodEmail, goodPhone, isIn, warmth, idle, stirring, send, invite, setLand, setChannel,
    setEmail: (value: string) => { setEmail(value); setProblem(null); },
    setPhone: (value: string) => { setPhone(value); setProblem(null); },
    reach: goodPhone ? `${channel === 'whatsapp' ? 'WhatsApp' : 'text'} you` : 'email you',
  };
}
export type Signup = ReturnType<typeof useSignup>;
