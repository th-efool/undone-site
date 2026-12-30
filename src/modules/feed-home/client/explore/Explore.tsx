/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Search, X } from 'lucide-react';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import type { ExploreCatalog } from '@/src/modules/feed-home/shared/explore/contracts';
import { useExperience } from '@/src/client/hooks/useExperience';
import { ExploreMobile } from '@/src/client/mobile/screens/Explore/ExploreMobile';
import { useExplore } from './hooks/useExplore';
import { useNow } from './hooks/useNow';
import { searchCohorts } from './lib/catalog';
import { TOPIC_BY_ID } from '@/src/modules/feed-home/shared/explore/topics';
import { Moments } from './components/world/Moments';
import { Night } from './components/world/Night';
import { Results } from './components/world/Results';
import { SideQuests } from './components/world/SideQuests';
import { Suitcase } from './components/world/Suitcase';
import { Town } from './components/world/Town';
import { Train } from './components/world/Train';
import { World } from './components/world/World';
import styles from './Explore.module.css';

export interface Ask { q: string; topic: string | null }
const NOTHING: Ask = { q: '', topic: null };

function readAsk(): Ask {
  const params = new URLSearchParams(window.location.search);
  const topic = params.get('topic');
  return { q: params.get('q') ?? '', topic: topic && TOPIC_BY_ID.has(topic) ? topic : null };
}

/** Computers get the long map below, phones one screen of their own (`ExploreMobile`). `loading` is the route's loading state: the same page before any cohorts, without fetching. */
export function Explore({ initial, loading = false }: { initial?: ExploreCatalog; loading?: boolean }) {
  const { cohorts, bites, isError, isPending, retry } = useExplore(initial, !loading);
  const experience = useExperience();
  const now = useNow();
  const [ask, setAsk] = useState<Ask>(NOTHING);
  const asking = Boolean(ask.q.trim() || ask.topic);

  // The address bar is the source of truth on load and on back/forward.
  useEffect(() => {
    const sync = () => setAsk(readAsk());
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const change = (next: Ask) => {
    const params = new URLSearchParams();
    if (next.q.trim()) params.set('q', next.q.trim());
    if (next.topic) params.set('topic', next.topic);
    const url = params.size ? `/explore?${params}` : '/explore';
    // Leaving the map adds a history step, so Back returns to it. Typing more letters does not.
    if (!asking && params.size) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    setAsk(next);
    if (!asking) window.scrollTo({ top: 0 });
  };

  const found = useMemo(() => (asking ? searchCohorts(cohorts, ask.q, ask.topic) : []), [asking, cohorts, ask]);
  if (experience === 'mobile') {
    const missing = cohorts.length === 0;
    return (
      <ExploreMobile
        cohorts={cohorts} bites={bites} ask={ask} onAsk={change}
        state={isError && missing ? 'error' : isPending || (loading && missing) ? 'loading' : 'ready'} onRetry={retry}
      />
    );
  }

  const topicLabel = ask.topic ? TOPIC_BY_ID.get(ask.topic)?.label : undefined;
  const ready = cohorts.length > 0;

  return (
    <main className={styles.page} data-asking={asking || undefined}>
      <LoadingScreen />
      <div className={styles.top}>
        {!asking && (
          <h2 className={styles.headline}>
            Spin the{' '}
            <span className={styles.underlined}>
              <em>world.</em>
              <svg viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden="true"><path d="M4 11C70 3 180 2 296 7M40 14C120 8 200 8 262 12" /></svg>
            </span>
          </h2>
        )}
        <form role="search" className={styles.search} onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
          <Search size={22} aria-hidden="true" />
          {topicLabel && (
            <button type="button" className={styles.chip} onClick={() => change({ ...ask, topic: null })} aria-label={`Remove topic ${topicLabel}`}>{topicLabel}<X size={15} aria-hidden="true" /></button>
          )}
          <input
            type="text" enterKeyHint="search" autoComplete="off" maxLength={80}
            aria-label="Search cohorts" placeholder="What are you curious about?"
            value={ask.q} onChange={(event) => change({ ...ask, q: event.target.value })}
          />
          {asking && <button type="button" className={styles.clear} onClick={() => change(NOTHING)} aria-label="Back to the map"><X size={20} /></button>}
        </form>
        <Link href="/quest/start" className={styles.build}>or build a cohort</Link>
      </div>

      {isError && !ready && (
        <div className={styles.notice} role="alert"><p>The map did not load.</p><button type="button" onClick={retry}>Try again</button></div>
      )}
      {isPending && <p className={styles.notice} role="status">Unrolling the map…</p>}

      {asking ? (
        !isPending && !(isError && !ready) && <Results cohorts={found} asked={ask.q.trim() || topicLabel || ''} />
      ) : (
        <>
          <World cohorts={cohorts} onPick={(topic) => change({ q: '', topic: topic.id })} />
          {ready && (
            <>
              <Train cohorts={cohorts} now={now} />
              <Town cohorts={cohorts} />
              <SideQuests />
              <Suitcase cohorts={cohorts} onPick={(topic) => change({ q: '', topic: topic.id })} />
              <Night cohorts={cohorts} />
              <Moments bites={bites} cohorts={cohorts} />
            </>
          )}
          <section className={styles.make}>
            <h2>Not on the map <em>yet?</em></h2>
            <img src="/images/explore/world/island.webp" alt="" loading="lazy" />
            <Link href="/quest/start" className={styles.pill}>Make it yourself</Link>
          </section>
        </>
      )}
    </main>
  );
}
