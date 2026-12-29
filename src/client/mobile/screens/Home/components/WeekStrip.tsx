'use client';

import { useSyncExternalStore } from 'react';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import styles from './WeekStrip.module.css';

const never = () => () => {};
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Midnight of today where the learner is. A number, so it stays the same all day. */
const midnight = () => new Date().setHours(0, 0, 0, 0);

/** Today and the six days after it, with a dot for everything planned. A tap opens the calendar. */
export function WeekStrip({ onOpen }: { onOpen: () => void }) {
  const start = useSyncExternalStore(never, midnight, () => 0);
  const { tasks } = useUnifiedTasks();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    const planned = tasks.filter((task) => task.status !== 'completed' && task.day === date.getDate() && task.month === date.getMonth() && task.year === date.getFullYear());
    return { date, planned };
  });
  const total = days.reduce((sum, { planned }) => sum + planned.length, 0);
  return (
    <button type="button" className={styles.week} onClick={onOpen} aria-label={`Your days: ${total ? `${total} planned this week` : 'nothing planned this week'}`} aria-haspopup="dialog">
      {start > 0 && days.map(({ date, planned }, index) => (
        <span key={index} data-today={index === 0 || undefined}>
          <small>{index === 0 ? 'Today' : NAMES[date.getDay()]}</small>
          <b>{date.getDate()}</b>
          <span>{planned.slice(0, 3).map((task) => <i key={task.id} style={{ background: task.color || undefined }} />)}</span>
        </span>
      ))}
    </button>
  );
}
