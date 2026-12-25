'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Volume2, VolumeX } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { SOCIAL_PATH } from '@/src/modules/messaging/shared/chat';
import { WENT, type Running, type Seat } from '../cards';
import { Crowd, Head } from '../picture/Crowd';
import { TogetherPrint } from '../picture/TogetherPrint';
import button from '../people-ui/Button.module.css';
import { WORDS } from './AfterClock';
import { CLOCK_PATH, useMyClock, useTogether } from './api';
import { muted, ring, useMuted } from './bell';
import { clockText, isOver, leftOf, useNow } from './time';
import { here, together } from './who';
import styles from './CornerClock.module.css';

const NEWS_MS = 9000;
/** A laptop that wakes up long after it rang stays quiet. */
const LATE_MS = 60_000;

/** My clock on every other page: who is with me and what is left of it. On the social page only while a chat covers it. It also rings, wherever I am. */
export function CornerClock({ me }: { me: string }) {
  const { clock } = useMyClock();
  const pathname = usePathname();
  const inChat = useSearchParams().has('chat');
  const [finished, setFinished] = useState<{ clock: Running; went: Seat['went'] & string } | null>(null);
  const [open, setOpen] = useState(false);
  const news = useNews(clock, me);
  const now = useNow(1000, !!clock);
  const social = pathname === SOCIAL_PATH;
  const over = !!clock && isOver(clock.endsAt, now);

  if (finished) {
    return (
      <PaperSheet title={WORDS[finished.went]} size="medium" onClose={() => setFinished(null)} footer={<button type="button" className={paper.main} onClick={() => setFinished(null)}>Carry on</button>}>
        <div className={styles.print}><TogetherPrint clock={finished.clock} me={me} /></div>
      </PaperSheet>
    );
  }
  if (!clock || (social && !inChat)) return null;
  const seated = here(clock);
  const names = seated.length > 1 ? together(seated.filter(({ userId }) => userId !== me).map(({ userId, name }) => ({ id: userId, name })), me) : 'Your clock';
  const left = clockText(leftOf(clock.endsAt, now));
  const show = () => {
    // The sheet lies outside whatever fills the screen.
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    setOpen(true);
  };
  return (
    <>
      <button type="button" className={styles.corner} data-in={social ? 'chat' : pathname === '/play' ? 'player' : undefined} data-news={news || over || undefined} onClick={show} aria-label={over ? 'It rang. Did you get it done?' : `${names}, ${left} to go. Open`}>
        <span className={styles.heads}>{seated.slice(0, 3).map(({ userId, look }) => <Head key={userId} look={look} />)}</span>
        <span className={styles.words}><b>{over ? 'Did you get it done?' : news ?? names}</b>{!over && <time>{left}</time>}</span>
      </button>
      <span className={styles.said} role="status">{over ? 'It rang. Did you get it done?' : news}</span>
      {open && <Small clock={clock} me={me} left={left} over={over} onClose={() => setOpen(false)} onFinished={(done) => { setOpen(false); setFinished(done); }} />}
    </>
  );
}

function Small({ clock, me, left, over, onClose, onFinished }: { clock: Running; me: string; left: string; over: boolean; onClose: () => void; onFinished: (done: { clock: Running; went: Seat['went'] & string }) => void }) {
  const router = useRouter();
  const { run, busy } = useTogether();
  const [asking, setAsking] = useState(false);
  const silent = useMuted();
  const seated = here(clock);
  const answer = async (went: Seat['went'] & string) => { const done = await run({ action: 'finish', id: clock.id, went }); if (done) onFinished({ clock: done, went }); };
  const ask = over || asking;
  return (
    <PaperSheet title={over ? 'Did you get it done?' : asking ? 'Done already?' : seated.length < 2 ? 'Your clock' : together(seated.map(({ userId, name }) => ({ id: userId, name })), me)} size="medium" onClose={onClose}>
      <div className={styles.scene}><Crowd scene={clock.place} people={seated.map(({ userId, look }) => ({ id: userId, look }))} />{!over && <time role="timer" data-night={clock.place === 'night' || undefined}>{left}</time>}</div>
      <ul className={styles.doing}>{seated.map(({ userId, name, doing, went }) => <li key={userId}><b>{userId === me ? 'You' : name}</b> {[doing, went && WENT[went].toLowerCase()].filter(Boolean).join(': ') || 'keeping company'}</li>)}</ul>
      <div className={styles.acts}>
        {ask ? (
          <>
            {(Object.keys(WENT) as (keyof typeof WENT)[]).map((went) => <button key={went} type="button" className={button.button} data-kind={went === 'DONE' ? undefined : 'white'} disabled={busy} onClick={() => void answer(went)}>{WENT[went]}</button>)}
            {!over && <button type="button" className={button.button} data-kind="bare" onClick={() => setAsking(false)}>Keep going</button>}
          </>
        ) : (
          <>
            <button type="button" className={button.button} onClick={() => setAsking(true)}>I’m done</button>
            <button type="button" className={button.button} data-kind="white" onClick={() => { onClose(); router.push(CLOCK_PATH); }}>Show the clock</button>
            <button type="button" className={button.button} data-kind="white" disabled={busy} onClick={() => { onClose(); void run({ action: 'leave', id: clock.id }, () => null); }}>Leave</button>
            <button type="button" className={button.button} data-kind="bare" data-round aria-pressed={silent} aria-label={silent ? 'It ends without a sound. Turn the sound on' : 'It rings softly at the end. Turn the sound off'} onClick={() => muted.set(!silent)}>{silent ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}</button>
          </>
        )}
      </div>
    </PaperSheet>
  );
}

/** "Lena joined you", for a moment, and the bell when it is over. */
function useNews(clock: Running | null, me: string) {
  const [news, setNews] = useState<string | null>(null);
  const known = useRef<{ id: string; seats: string[] } | null>(null);
  useEffect(() => {
    const before = known.current;
    known.current = clock && { id: clock.id, seats: here(clock).map(({ userId }) => userId) };
    if (!clock || before?.id !== clock.id) return;
    const joined = here(clock).filter(({ userId }) => userId !== me && !before.seats.includes(userId));
    if (joined.length) setNews(`${together(joined.map(({ userId, name }) => ({ id: userId, name })), me)} joined you`);
  }, [clock, me]);
  useEffect(() => {
    if (!news) return;
    const later = window.setTimeout(() => setNews(null), NEWS_MS);
    return () => window.clearTimeout(later);
  }, [news]);

  const now = useNow(1000, !!clock);
  const waiting = useRef<string | null>(null);
  useEffect(() => {
    if (!clock) return;
    if (!isOver(clock.endsAt, now)) { waiting.current = clock.id; return; }
    if (waiting.current !== clock.id) return;
    waiting.current = null;
    if (now - Date.parse(clock.endsAt) < LATE_MS) void ring();
  }, [clock, now]);
  return news;
}
