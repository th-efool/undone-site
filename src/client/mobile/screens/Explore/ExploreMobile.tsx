/* eslint-disable @next/next/no-img-element */
'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Dices, Search, Sparkles, X } from 'lucide-react';
import { LoadingScreen } from '@/src/client/components/global/LoadingScreen/LoadingScreen';
import { Deck } from '@/src/client/mobile/components/Deck/Deck';
import { PaperCard } from '@/src/client/mobile/components/Deck/PaperCard';
import { PullSheet } from '@/src/client/mobile/components/PullSheet/PullSheet';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import { Faces } from '@/src/modules/feed-home/client/explore/components/world/CohortTile';
import { Cover } from '@/src/modules/feed-home/client/explore/components/world/Cover';
import { Moments } from '@/src/modules/feed-home/client/explore/components/world/Moments';
import { SideQuests } from '@/src/modules/feed-home/client/explore/components/world/SideQuests';
import type { Ask } from '@/src/modules/feed-home/client/explore/Explore';
import { crowdLabel, litTopics, searchCohorts, sizeLabel, type MapCohort } from '@/src/modules/feed-home/client/explore/lib/catalog';
import type { ExploreBite } from '@/src/modules/feed-home/shared/explore/contracts';
import { TOPICS, type Topic } from '@/src/modules/feed-home/shared/explore/topics';
import { Dial } from './components/Dial';
import page from '@/src/modules/feed-home/client/explore/Explore.module.css';
import styles from './ExploreMobile.module.css';

interface ExploreMobileProps {
  cohorts: MapCohort[];
  bites: ExploreBite[];
  ask: Ask;
  onAsk: (ask: Ask) => void;
  state: 'loading' | 'error' | 'ready';
  onRetry: () => void;
}

/** Explore on a phone is one screen: the thumb spins the world below, and the cohorts of the place on top lie above it. */
export function ExploreMobile({ cohorts, bites, ask, onAsk, state, onRetry }: ExploreMobileProps) {
  const [more, setMore] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const places = useMemo(() => {
    const lit = litTopics(cohorts);
    const known = new Set(lit.map(({ topic }) => topic.id));
    return [...lit, ...TOPICS.filter((topic) => !known.has(topic.id)).map((topic) => ({ topic, count: 0 }))];
  }, [cohorts]);
  const here = places.find(({ topic }) => topic.id === ask.topic) ?? places[0];
  const searching = ask.q.trim().length > 0;
  const found = useMemo(() => (searching ? searchCohorts(cohorts, ask.q, null) : []), [searching, cohorts, ask.q]);
  const pile = useMemo(() => cohorts.filter((cohort) => cohort.topic.id === here.topic.id), [cohorts, here]);

  return (
    <main className={`${page.page} ${styles.page}`} data-searching={searching || undefined}>
      <LoadingScreen />
      <div className={styles.top}>
        <form role="search" className={styles.search} onSubmit={(event) => { event.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); }}>
          <Search size={20} aria-hidden="true" />
          <input
            type="text" enterKeyHint="search" autoComplete="off" maxLength={80} aria-label="Search cohorts" placeholder="What are you curious about?"
            value={ask.q} onChange={(event) => onAsk({ ...ask, q: event.target.value })}
          />
          {searching && <button type="button" onClick={() => onAsk({ ...ask, q: '' })} aria-label="Back to the world"><X size={20} aria-hidden="true" /></button>}
        </form>
        {state === 'ready' && <button type="button" className={styles.more} aria-label="Moments and side quests" aria-haspopup="dialog" onClick={() => setMore(true)}><Sparkles size={21} aria-hidden="true" /></button>}
      </div>

      {state === 'error' ? (
        <div className={styles.notice} role="alert"><p>The map did not load.</p><button type="button" onClick={onRetry}>Try again</button></div>
      ) : searching ? (
        <Found cohorts={found} asked={ask.q.trim()} loading={state === 'loading'} />
      ) : (
        <>
          <section className={styles.here} data-spinning={spinning || undefined} aria-label={here.topic.label}>
            {state === 'loading' ? <p className={styles.notice} role="status">Unrolling the map…</p> : pile.length > 0 ? (
              <Deck key={here.topic.id} items={pile} keyOf={(cohort) => cohort.id} label={`Cohorts about ${here.topic.label}`}>
                {(cohort) => <CohortCard cohort={cohort} index={cohorts.indexOf(cohort)} />}
              </Deck>
            ) : (
              <div className={styles.empty}>
                <img src={here.topic.covers[0]} alt="" draggable={false} />
                <h2>Nobody has been here <em>yet</em></h2>
                <Link href="/quest/start">Make the first one<ArrowRight size={18} aria-hidden="true" /></Link>
              </div>
            )}
          </section>
          <Dial places={places} at={here.topic.id} onSpin={setSpinning} onLand={(topic: Topic) => onAsk({ q: '', topic: topic.id })}>
            <Dices size={26} aria-hidden="true" />
          </Dial>
        </>
      )}

      {more && (
        <PullSheet title="More to fall into" tall onClose={() => setMore(false)}>
          <div className={`${page.page} ${styles.rest}`}>
            <Moments bites={bites} cohorts={cohorts} />
            <SideQuests />
            <Link href="/quest/start" className={styles.build}>Build your own cohort<ArrowRight size={18} aria-hidden="true" /></Link>
          </div>
        </PullSheet>
      )}
    </main>
  );
}

function CohortCard({ cohort, index }: { cohort: MapCohort; index: number }) {
  return (
    <PaperCard
      title={cohort.title} href={getCohortHref(cohort.id)} index={index}
      picture={<Cover cohort={cohort} wide />}
      meta={<span className={styles.facts}><span>{sizeLabel(cohort)}</span><span className={styles.crowd}>{cohort.learners > 0 && <Faces cohort={cohort} />}{crowdLabel(cohort)}</span></span>}
      action={<Link href={getCohortHref(cohort.id)} prefetch={false} className={styles.open} aria-hidden="true" tabIndex={-1} draggable={false}><ArrowRight size={24} /></Link>}
    />
  );
}

function Found({ cohorts, asked, loading }: { cohorts: MapCohort[]; asked: string; loading: boolean }) {
  if (loading) return <p className={styles.notice} role="status">Unrolling the map…</p>;
  if (!cohorts.length) {
    return (
      <div className={styles.empty}>
        <img src="/images/explore/world/island.webp" alt="" />
        <h2>“{asked}” is not on the map <em>yet</em></h2>
        <Link href="/quest/start">Make it yourself<ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
    );
  }
  return (
    <div className={styles.found}>
      <p role="status">{cohorts.length} {cohorts.length === 1 ? 'cohort' : 'cohorts'}</p>
      <ul>
        {cohorts.map((cohort) => (
          <li key={cohort.id}>
            <Link href={getCohortHref(cohort.id)} prefetch={false}>
              <Cover cohort={cohort} wide className={styles.thumb} />
              <span><strong>{cohort.title}</strong><small>{[sizeLabel(cohort), crowdLabel(cohort)].filter(Boolean).join(' · ')}</small></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
