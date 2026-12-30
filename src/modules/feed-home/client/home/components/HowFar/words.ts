import type { ActiveCohort } from '../../models';

const DAY = 86_400_000;
const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export function whenLearned(at: string, now = new Date()) {
  const date = new Date(at);
  const days = Math.round((midnight(now) - midnight(date)) / DAY);
  if (days <= 0) return 'Learned today';
  if (days === 1) return 'Learned yesterday';
  if (days < 7) return `Learned on ${date.toLocaleDateString('en-GB', { weekday: 'long' })}`;
  return `Learned on ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })}`;
}

/** Enough of a name to know it by: "Bread at Home, From Flour to First Loaf" is "Bread at Home". */
export function shortName(title: string) {
  const [first] = title.replace(/^(the )?(complete|ultimate|definitive) (?=.)/i, '').split(/[:,|(–—]|\s-\s/);
  const name = first.trim();
  return name.length < 4 || /^(part|week|season|chapter|level|unit|module|day|lesson)\s*\d*$/i.test(name) ? title : name[0].toUpperCase() + name.slice(1);
}

/** Never "100%" before it is. */
export const percent = (done: number) => (done >= 1 ? 100 : done > 0 ? Math.min(99, Math.max(1, Math.round(done * 100))) : 0);

export function pausedLabel(until?: string) {
  const date = until ? new Date(until) : null;
  if (!date || !(date > new Date())) return 'Paused until you go on';
  const isThisWeek = date.getTime() - Date.now() < 6 * DAY;
  return `Paused until ${date.toLocaleDateString('en-GB', isThisWeek ? { weekday: 'long' } : { day: 'numeric', month: 'long' })}`;
}

export const isPausedNow = (cohort: ActiveCohort) => Boolean(
  cohort.isPaused || (cohort.pausedUntil && new Date(cohort.pausedUntil) > new Date()) || cohort.resumeLabel === 'Paused'
);

export const idOf = (cohort: { id: string; cohortId?: string }) => cohort.cohortId || cohort.id;
