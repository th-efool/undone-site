import { CalendarArrowUp, Trash2 } from 'lucide-react';
import type { Load } from '@/src/client/feel/carry';

export interface TaskMoves {
  /** Not for a task that is done, or of another day. */
  work?: () => void;
  plan: (day: Date) => void;
  remove: () => void;
}
export const tomorrow = () => { const day = new Date(); day.setDate(day.getDate() + 1); return day; };

/** Where a task can be taken: onto the timer to work on it, onto a day to plan it. */
export const taskLoad = (el: HTMLElement, { work, plan, remove }: TaskMoves): Load => ({
  el,
  side: 'top',
  zones: [{ key: 'tomorrow', label: 'Tomorrow', icon: CalendarArrowUp, run: () => plan(tomorrow()) }, { key: 'remove', label: 'Remove', icon: Trash2, danger: true, run: remove }],
  goal: (under) => {
    const timer = work && under.closest<HTMLElement>('[data-panel="timer"], [data-dock-for="timer"]');
    if (timer) return { el: timer, says: 'Work on it', run: work };
    const day = under.closest<HTMLElement>('[data-day]');
    if (!day) return null;
    const date = new Date(`${day.dataset.day}T12:00:00`);
    return { el: day, says: `Plan it for ${date.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}`, run: () => plan(date) };
  },
});
