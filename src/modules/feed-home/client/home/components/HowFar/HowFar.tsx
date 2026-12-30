'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Flag, Play, SlidersHorizontal } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { getCohortHref } from '@/src/client/navigation/cohortLinks';
import { Creature } from '@/src/modules/social/shared/creature/Creature';
import { readLook, type Look } from '@/src/modules/social/shared/look';
import { myCardQuery } from '@/src/modules/social/shared/today/api';
import type { ActiveCohort, CompletedCourse } from '../../models';
import { CohortList } from './CohortList';
import { CohortSettings, type CohortFeedSettings } from './CohortSettings';
import { heightOf, Tower } from './Tower';
import { idOf, isPausedNow, pausedLabel, whenLearned } from './words';
import styles from './HowFar.module.css';

export interface HowFarProps {
  items: ActiveCohort[];
  finished?: CompletedCourse[];
  /** The ones they also run: their settings lead to managing them. */
  runs?: string[];
  /** Phones have room for fewer next to each other. */
  phone?: boolean;
  pending?: boolean;
  onPause(cohortId: string, until?: Date): Promise<void>;
  onResume(cohortId: string): Promise<void>;
  onSave(cohortId: string, settings: CohortFeedSettings): Promise<void>;
  onRemove(cohortId: string): Promise<void>;
}

type Standing = { id: string; cohort: ActiveCohort | CompletedCourse; state: 'going' | 'paused' | 'finished' };

/**
 * How far somebody has come: every cohort is a tower, every finished piece makes it taller, and they stand on the one they learned from last.
 * Never how much is left or what comes next: the feed decides that as it goes.
 */
export function HowFar({ items, finished = [], runs, phone, pending, onPause, onResume, onSave, onRemove }: HowFarProps) {
  const everything: Standing[] = [
    ...items.filter((cohort) => !isPausedNow(cohort)).map((cohort) => ({ id: idOf(cohort), cohort, state: 'going' as const })),
    ...items.filter(isPausedNow).map((cohort) => ({ id: idOf(cohort), cohort, state: 'paused' as const })),
    ...finished.map((cohort) => ({ id: idOf(cohort), cohort, state: 'finished' as const })),
  ];
  // What they have built comes before what is still waiting for its first block.
  const built = ({ cohort, state }: Standing) => state === 'finished' || !!cohort.learned?.pieces;
  const all = [...everything.filter(built), ...everything.filter((one) => !built(one))];
  const room = phone ? 4 : 7;
  const shown = all.length > room ? all.slice(0, room - 1) : all;

  const [chosen, setChosen] = useState<string | null>(null);
  const on = shown.find(({ id }) => id === chosen) ?? shown[0];
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [refused, setRefused] = useState('');
  const open = items.find((cohort) => idOf(cohort) === settingsFor);
  const look = useMyLook();
  const me = useHop(on?.id);

  const goOn = async (id: string) => {
    setRefused('');
    try { await onResume(id); } catch { setRefused('That did not save. Please try again.'); }
  };

  return (
    <section aria-labelledby="how-far">
      <h2 id="how-far" className={styles.heading}>How far you’ve come</h2>
      <div className={styles.stage} data-phone={phone || undefined}>
        {/* As high as the tallest one with somebody on it, so that nothing moves when they jump. */}
        <ul className={styles.ground} data-few={shown.length < 4 || undefined} data-empty={all.length === 0 || undefined} style={{ '--tallest': Math.max(30, ...shown.map(({ cohort }) => heightOf(cohort.learned?.pieces ?? 0))) } as React.CSSProperties}>
          {shown.map(({ id, cohort, state }, index) => {
            const mine = id === on?.id;
            const count = cohort.learned?.pieces ?? 0;
            const says = saysOf(cohort, state);
            // Without this it reads as what comes next.
            const last = state === 'going' && cohort.learned?.recent[0] ? whenLearned(cohort.learned.recent[0].at) : '';
            return (
              <li key={id} data-side={shown.length < (phone ? 3 : 4) ? undefined : index === 0 ? 'start' : index === shown.length - 1 && all.length === shown.length ? 'end' : undefined}>
                <div className={styles.place}>
                  <button type="button" className={styles.tower} aria-pressed={mine} aria-label={`${cohort.title}. ${count} ${count === 1 ? 'piece' : 'pieces'}. ${last ? `${last}: ` : ''}${says}`} onClick={() => setChosen(id)}>
                    {mine && <span className={styles.me}>
                      <span className={styles.says}>{last && <small>{last}</small>}{says}</span>
                      {look && <span ref={me} className={styles.body}><Creature look={look} mood={state === 'paused' ? 'sleep' : state === 'finished' || count > 0 ? 'happy' : 'awake'} /></span>}
                    </span>}
                    {state === 'finished' && <Flag className={styles.flag} aria-hidden="true" />}
                    {state === 'paused' && !mine && <i className={styles.zzz} aria-hidden="true">z<b>z</b></i>}
                    <Tower id={id} cover={cohort.thumbnail} pieces={count} asleep={state === 'paused'} />
                  </button>
                  {state === 'paused' ? (
                    <button type="button" className={styles.badge} data-go="" aria-label={`Go on with ${cohort.title}`} title="Go on" disabled={pending} onClick={() => void goOn(id)}><Play aria-hidden="true" /></button>
                  ) : state === 'going' && (
                    <button type="button" className={styles.badge} data-quiet={!mine || undefined} aria-label={`Settings for ${cohort.title}`} title="Settings" onClick={() => setSettingsFor(id)}><SlidersHorizontal aria-hidden="true" /></button>
                  )}
                </div>
                <Link className={styles.name} href={getCohortHref(id)} title={cohort.title}>
                  <b>{count > 0 ? <>{count.toLocaleString('en-GB')} <small>{count === 1 ? 'piece' : 'pieces'}</small></> : 'New'}</b>
                  <span>{cohort.title}</span>
                </Link>
              </li>
            );
          })}
          {all.length > shown.length && (
            <li>
              <button type="button" className={styles.rest} onClick={() => setListOpen(true)} aria-label={`All ${all.length} cohorts`}>+{all.length - shown.length}</button>
              <span className={styles.name} aria-hidden="true"><b> </b><span>All of them</span></span>
            </li>
          )}
          {all.length === 0 && (
            <li>
              <div className={styles.place}>
                <span className={styles.me} data-ground=""><span className={styles.says}>What shall we build?</span>{look && <span className={styles.body}><Creature look={look} /></span>}</span>
              </div>
              <Link className={styles.find} href="/explore">Discover cohorts</Link>
            </li>
          )}
        </ul>
        {refused && <p role="alert" className={styles.refused}>{refused}</p>}
      </div>
      {listOpen && <CohortList items={items} finished={finished} pending={pending} onGoOn={goOn} onSettings={(id) => { setListOpen(false); setSettingsFor(id); }} onClose={() => setListOpen(false)} />}
      {open && (
        <CohortSettings
          key={settingsFor} cohort={open} runs={runs?.includes(idOf(open))} onClose={() => setSettingsFor(null)}
          onPause={(until) => onPause(idOf(open), until)} onResume={() => onResume(idOf(open))}
          onSave={(settings) => onSave(idOf(open), settings)} onRemove={() => onRemove(idOf(open))}
        />
      )}
    </section>
  );
}

function saysOf(cohort: ActiveCohort | CompletedCourse, state: Standing['state']) {
  if (state === 'paused') return pausedLabel((cohort as ActiveCohort).pausedUntil);
  if (state === 'finished') return 'All the way up!';
  return cohort.learned?.recent[0]?.title ?? 'Your first block goes here';
}

/** Me, as on /social. Whoever cannot be loaded still looks like somebody. */
function useMyLook(): Look | null {
  const { data, isError } = useQuery(myCardQuery);
  const id = useSession().data?.user?.id;
  return data?.look ?? (isError ? readLook(null, id ?? 'me') : null);
}

/** From one tower to the next in one jump. */
function useHop(on?: string) {
  const el = useRef<HTMLSpanElement>(null);
  const was = useRef<{ on?: string; left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const now = el.current?.getBoundingClientRect();
    if (!now) return;
    const from = was.current;
    was.current = { on, left: now.left + window.scrollX, top: now.top + window.scrollY };
    if (!from || from.on === on || !el.current!.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const x = from.left - was.current.left, y = from.top - was.current.top;
    el.current!.animate([
      { transform: `translate(${x}px, ${y}px) scale(1.08, 0.86)`, easing: 'ease-out' },
      { transform: `translate(${x / 2}px, ${Math.min(0, y) - 46}px) scale(0.95, 1.07)`, offset: 0.5, easing: 'ease-in' },
      { transform: 'none', offset: 0.82 }, { transform: 'scale(1.09, 0.88)', offset: 0.9 }, { transform: 'none' },
    ], { duration: 520 });
  }, [on]);
  return el;
}
