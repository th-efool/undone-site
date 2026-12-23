'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { since } from '../ago';
import type { Companion, Sitting } from '../contracts';
import { Face } from '../face/Face';
import styles from './Beside.module.css';

const TOGETHER_MS = 45_000;
const ALONE_MS = 4 * 60_000;
const NEWS_MS = 9_000;

const post = (body: object) => fetch(apiUrl('/api/social/sitting'), {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', keepalive: true, body: JSON.stringify(body),
});
const minutes = (since: string) => Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 60_000));

/**
 * The friend in the corner of the player. It tells friends that somebody is here, never what they learn, and shows nothing at all
 * until one of them sits down: `?with=<friend>` when I joined them, by itself when they joined me.
 */
export function Beside({ active }: { active: boolean }) {
  const router = useRouter();
  const withId = useSearchParams().get('with') ?? undefined;
  const [sitting, setSitting] = useState<Sitting | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const sat = useRef(false);
  const known = useRef<Map<string, boolean> | null>(null);
  const company = !!withId || !!sitting?.companions.length;

  const say = useCallback(async () => {
    try {
      const response = await post({ with: withId });
      if (!response.ok) return;
      sat.current = true;
      const next: Sitting = await response.json();
      const before = known.current;
      known.current = new Map(next.companions.map(({ person, since: here }) => [person.id, !!here]));
      // With one companion their name stands right above it.
      const tell = (name: string, what: string) => setNews(next.companions.length > 1 ? `${name} ${what}` : what);
      for (const { person, since: here } of next.companions) {
        if (before && !before.has(person.id) && person.id !== withId) tell(person.name, 'is learning next to you');
        else if (!here && before?.get(person.id)) tell(person.name, 'stopped for now');
        else if (here && before?.get(person.id) === false) tell(person.name, 'is back');
      }
      if (!before && next.companions.length) setNews(statusOf(next.companions[0]));
      setSitting(next);
    } catch {
      // Learning goes on without company; the next sign of life tries again.
    }
  }, [withId]);

  useEffect(() => {
    if (!active && !withId) return;
    const first = window.setTimeout(say, 0);
    const again = active ? window.setInterval(say, company ? TOGETHER_MS : ALONE_MS) : undefined;
    return () => { window.clearTimeout(first); window.clearInterval(again); };
  }, [active, company, say, withId]);

  useEffect(() => {
    const leave = () => { if (sat.current) { sat.current = false; void post({ leaving: true }).catch(() => undefined); } };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);

  useEffect(() => {
    if (!news) return;
    const later = window.setTimeout(() => setNews(null), NEWS_MS);
    return () => window.clearTimeout(later);
  }, [news]);

  if (!sitting?.companions.length) return null;
  const { companions } = sitting;
  const [first] = companions;
  const names = companions.map(({ person }) => person.name).join(' and ');
  const show = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    void say();
    setOpen(true);
  };

  return (
    <>
      <button type="button" className={styles.corner} data-news={news ? true : undefined} onClick={show} aria-label={`Learning next to ${names}. See how long`}>
        <span className={styles.faces}>{companions.map(({ person, since: here }) => <Face key={person.id} person={person} className={here ? styles.here : styles.gone} />)}</span>
        <span className={styles.words} aria-live="polite">
          <b>{names}</b>
          <small key={news ?? 'now'}>{news ?? statusOf(first)}</small>
        </span>
      </button>
      {open && (
        <PaperSheet title={`You and ${names}`} onClose={() => setOpen(false)}>
          <Together sitting={sitting} />
          <div className={styles.doors}>
            <button type="button" className={paper.main} onClick={() => setOpen(false)}>Keep going</button>
            <button type="button" className={paper.plain} onClick={() => router.push('/body-doubling')}>That’s it for now</button>
          </div>
        </PaperSheet>
      )}
    </>
  );
}

const statusOf = ({ since: here }: Companion) => (here ? since(here) : 'stopped for now');

/** How long we have been at it side by side. */
function Together({ sitting }: { sitting: Sitting }) {
  const here = sitting.companions.filter((companion) => companion.since);
  // Side by side since the later of us sat down.
  const both = here.map((companion) => minutes(companion.since! > sitting.since ? companion.since! : sitting.since));
  const long = both.length ? Math.max(...both) : minutes(sitting.since);
  const gone = sitting.companions.filter((companion) => !companion.since).map(({ person }) => person.name);
  return (
    <div className={styles.together}>
      <span><Face person={sitting.me} className={styles.here} />{sitting.companions.map(({ person, since: on }) => <Face key={person.id} person={person} className={on ? styles.here : styles.gone} />)}</span>
      <p>{long < 1 ? <strong>Just sat down</strong> : <><b>{long}</b> minute{long === 1 ? '' : 's'} {both.length ? 'side by side' : 'so far'}</>}</p>
      {gone.length > 0 && <small>{gone.join(' and ')} stopped for now.</small>}
    </div>
  );
}
