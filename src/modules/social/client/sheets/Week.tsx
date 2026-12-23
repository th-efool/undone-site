import { useState } from 'react';
import { Check } from 'lucide-react';
import type { Neighbour } from '@/src/modules/social/shared/contracts';
import styles from './Sheet.module.css';

const SAYS = { done: 'done', kept: 'covered', off: 'not done' };

/** The last seven days, today at the end. */
export function Week({ week }: { week: Neighbour['week'] }) {
  const [now] = useState(() => Date.now());
  const names = week.map((_, index) => new Date(now - (week.length - 1 - index) * 86_400_000).toLocaleDateString('en', { weekday: 'short' }));
  return (
    <ol className={styles.week}>
      {week.map((state, index) => (
        <li key={index} data-state={state} aria-label={`${index === week.length - 1 ? 'Today' : names[index]}: ${SAYS[state]}`}><i>{state !== 'off' && <Check aria-hidden="true" />}</i><span>{index === week.length - 1 ? 'Today' : names[index]}</span></li>
      ))}
    </ol>
  );
}
