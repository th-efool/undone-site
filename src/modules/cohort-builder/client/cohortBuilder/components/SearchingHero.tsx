'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { thumbFor } from './SeasonShelves';
import styles from './SearchingHero.module.css';

const STARTED = new Map<string, number>();
const STEPS = ['Goal', 'Cohorts', 'Videos'];
/** Seconds after which each step is shown as current; the search itself reports only running/ready. */
const STEP_AT = [0, 3, 10];

/** The wait between typing a goal and seeing the way in: three cards being shuffled and an honest checklist. */
export function SearchingHero({ goal }: { goal: string }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    // The chat list can remount this row; keep one clock per goal so the steps never restart.
    const started = STARTED.get(goal) ?? Date.now();
    STARTED.set(goal, started);
    setElapsed((Date.now() - started) / 1000);
    const timer = window.setInterval(() => setElapsed((Date.now() - started) / 1000), 1000);
    return () => window.clearInterval(timer);
  }, [goal]);
  const current = STEP_AT.filter(at => elapsed >= at).length - 1;
  const cards = [0, 1, 2].map(i => thumbFor(`${goal} ${i}`, goal));

  return (
    <section className={styles.hero} aria-label="Finding your way in">
      {goal && <p className={styles.eyebrow}>{goal}</p>}
      <h2 className={styles.title}>Looking for your <em>way in</em></h2>
      <div className={styles.deck} aria-hidden="true">
        {cards.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={i} src={src} alt="" className={styles.card} style={{ '--i': i } as React.CSSProperties} />
        ))}
      </div>
      <ol className={styles.steps}>
        {STEPS.map((step, i) => {
          const state = i < current ? 'done' : i === current ? 'now' : 'next';
          return (
            <li key={step} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
              <span className={styles.dot} aria-hidden="true">
                {state === 'done' && <Check size={13} strokeWidth={3} />}
                {state === 'now' && <Loader2 size={14} className={styles.spin} />}
              </span>
              {step}
            </li>
          );
        })}
      </ol>
      <p className={styles.sr} role="status">Searching for cohorts that match your goal…</p>
      <p className={styles.note} aria-hidden="true">about 20 seconds</p>
    </section>
  );
}
