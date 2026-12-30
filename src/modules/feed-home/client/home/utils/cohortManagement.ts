import type { ActiveCohort, LearningSchedule, PausedCohort, Weekday } from '../models';

const orderedWeekdays: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function calculatePriority<T extends { id: string }>(
  items: T[],
): Array<T & { rank: number }> {
  return items.map((item, index) => ({
    ...item,
    rank: index + 1,
  }));
}

export function formatSchedule(days: Weekday[]): LearningSchedule {
  const sortedDays = orderedWeekdays.filter((day) => days.includes(day));

  return {
    days: sortedDays,
    label: sortedDays.length === orderedWeekdays.length ? 'Everyday' : sortedDays.join(', '),
  };
}

export function reorderCohorts(
  items: ActiveCohort[],
  draggedId: string,
  targetId: string,
): ActiveCohort[] {
  if (draggedId === targetId) {
    return items;
  }

  const draggedIndex = items.findIndex((item) => (item.cohortId || item.id) === draggedId || item.id === draggedId);
  const targetIndex = items.findIndex((item) => (item.cohortId || item.id) === targetId || item.id === targetId);

  if (draggedIndex < 0 || targetIndex < 0) {
    return items;
  }

  const nextItems = [...items];
  const [draggedItem] = nextItems.splice(draggedIndex, 1);
  nextItems.splice(targetIndex, 0, draggedItem);

  return calculatePriority(nextItems);
}

export function updateSchedule(
  items: ActiveCohort[],
  cohortId: string,
  days: Weekday[],
): ActiveCohort[] {
  const schedule = formatSchedule(days);

  return items.map((item) => ((item.cohortId || item.id) === cohortId || item.id === cohortId ? { ...item, schedule } : item));
}

export function updateDailyGoal(
  items: ActiveCohort[],
  cohortId: string,
  dailyGoalMinutes: number,
): ActiveCohort[] {
  const safeGoal = Math.min(180, Math.max(5, dailyGoalMinutes));

  return items.map((item) =>
    (item.cohortId || item.id) === cohortId || item.id === cohortId ? { ...item, dailyGoalMinutes: safeGoal } : item,
  );
}

export function updateOrderStyle(
  items: ActiveCohort[],
  cohortId: string,
  orderStyle: 'Sequential' | 'Semantic Randomize' | 'Randomize',
): ActiveCohort[] {
  return items.map((item) =>
    (item.cohortId || item.id) === cohortId || item.id === cohortId ? { ...item, orderStyle } : item,
  );
}

export function updateFrequency(
  items: ActiveCohort[],
  cohortId: string,
  frequency: 'Very Often' | 'Often' | 'Sometimes' | 'Rarely' | 'Very Rarely',
): ActiveCohort[] {
  return items.map((item) =>
    (item.cohortId || item.id) === cohortId || item.id === cohortId ? { ...item, frequency } : item,
  );
}

export function pauseCohort(
  activeItems: ActiveCohort[],
  pausedItems: PausedCohort[],
  cohortId: string,
  pausedUntil?: Date,
  pausedReason?: string,
): { activeCohorts: ActiveCohort[]; continueLater: PausedCohort[] } {
  const cohort = activeItems.find(
    (item) => (item.cohortId || item.id) === cohortId || item.id === cohortId
  );

  if (!cohort) {
    return { activeCohorts: activeItems, continueLater: pausedItems };
  }

  const cleanId = cohort.cohortId || cohort.id;
  const remainingActive = activeItems
    .filter((item) => (item.cohortId || item.id) !== cleanId)
    .sort((a, b) => a.rank - b.rank)
    .map((item, index) => ({ ...item, rank: index + 1 }));

  const remainingPaused = pausedItems
    .filter((item) => (item.cohortId || item.id) !== cleanId)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));

  const pausedCohortItem: PausedCohort = {
    id: cleanId,
    cohortId: cleanId,
    rank: remainingActive.length + remainingPaused.length + 1,
    title: cohort.title,
    provider: cohort.provider,
    thumbnail: cohort.thumbnail,
    minutesToday: cohort.minutesToday,
    dailyGoalMinutes: cohort.dailyGoalMinutes,
    progressPercent: cohort.progressPercent,
    lessonsDone: cohort.lessonsDone,
    lessonsTotal: cohort.lessonsTotal,
    lastLearnedAt: cohort.lastLearnedAt,
    learned: cohort.learned,
    schedule: cohort.schedule,
    featured: cohort.featured,
    frequency: cohort.frequency,
    orderStyle: cohort.orderStyle,
    isPaused: true,
    pausedUntil: pausedUntil ? pausedUntil.toISOString() : '',
    pausedReason,
    resumeLabel: pausedUntil ? getResumeLabel(pausedUntil) : 'Paused',
  };

  const updatedPaused = [...remainingPaused, pausedCohortItem].map((item, index) => ({
    ...item,
    rank: remainingActive.length + index + 1,
  }));

  return {
    activeCohorts: remainingActive,
    continueLater: updatedPaused,
  };
}

export function resumeCohort(
  activeItems: ActiveCohort[],
  pausedItems: PausedCohort[],
  cohortId: string,
): { activeCohorts: ActiveCohort[]; continueLater: PausedCohort[] } {
  const cohort = pausedItems.find(
    (item) => (item.cohortId || item.id) === cohortId || item.id === cohortId
  );

  if (!cohort) {
    return { activeCohorts: activeItems, continueLater: pausedItems };
  }

  const cleanId = cohort.cohortId || cohort.id;
  const sortedActive = activeItems
    .filter((item) => (item.cohortId || item.id) !== cleanId)
    .sort((a, b) => a.rank - b.rank);

  const resumedActiveItem = {
    ...toActiveCohort(cohort),
    rank: sortedActive.length + 1,
  };

  const nextActive = [...sortedActive, resumedActiveItem].map((item, index) => ({
    ...item,
    rank: index + 1,
  }));

  const remainingPaused = pausedItems
    .filter((item) => (item.cohortId || item.id) !== cleanId)
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map((item, index) => ({
      ...item,
      rank: nextActive.length + index + 1,
    }));

  return {
    activeCohorts: nextActive,
    continueLater: remainingPaused,
  };
}

export function getActiveCohorts(
  activeItems: ActiveCohort[],
  pausedItems: PausedCohort[],
  today = new Date(),
): { activeCohorts: ActiveCohort[]; continueLater: PausedCohort[] } {
  const readyToResume = pausedItems.filter((item) => item.pausedUntil && today >= new Date(item.pausedUntil));
  const stillPaused = pausedItems.filter((item) => !item.pausedUntil || today < new Date(item.pausedUntil));

  const restored = readyToResume.map(toActiveCohort);
  const nextActive = [...activeItems, ...restored]
    .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    .map((item, index) => ({ ...item, rank: index + 1 }));

  return {
    activeCohorts: nextActive,
    continueLater: stillPaused.map((item, index) => ({
      ...item,
      rank: nextActive.length + index + 1,
    })),
  };
}

function toActiveCohort(cohort: PausedCohort): ActiveCohort {
  return {
    id: cohort.id,
    cohortId: cohort.cohortId ?? cohort.id,
    rank: cohort.rank ?? 999,
    title: cohort.title,
    provider: cohort.provider,
    thumbnail: cohort.thumbnail,
    minutesToday: cohort.minutesToday,
    dailyGoalMinutes: cohort.dailyGoalMinutes,
    progressPercent: cohort.progressPercent,
    lessonsDone: cohort.lessonsDone,
    lessonsTotal: cohort.lessonsTotal,
    lastLearnedAt: cohort.lastLearnedAt,
    learned: cohort.learned,
    schedule: cohort.schedule,
    featured: cohort.featured,
    frequency: cohort.frequency,
    orderStyle: cohort.orderStyle,
    isPaused: false,
    pausedUntil: undefined,
  };
}

export function getPausedCohorts(pausedItems: PausedCohort[], today = new Date()) {
  return pausedItems.filter((item) => !item.pausedUntil || today < new Date(item.pausedUntil));
}

export function addDays(date: Date, days: number) {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + days);
  return nextDate;
}

export function getResumeLabel(date: Date, today = new Date()) {
  const differenceMs = date.getTime() - today.getTime();
  const days = Math.max(1, Math.ceil(differenceMs / (24 * 60 * 60 * 1000)));

  if (days === 1) {
    return 'Resume tomorrow';
  }

  if (days % 7 === 0 && days < 30) {
    const weeks = days / 7;
    return `Resume in ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
  }

  if (days >= 30) {
    return 'Resume in 1 month';
  }

  return `Resume in ${days} days`;
}


export function getSubscribedCohorts(
  activeCohorts: ActiveCohort[],
  continueLater: PausedCohort[]
): ActiveCohort[] {
  // Most recently learned from first, then the ones not started yet. Paused ones come last.
  const sortedActive = [...activeCohorts].sort(
    (a, b) => (b.lastLearnedAt ?? '').localeCompare(a.lastLearnedAt ?? '') || a.rank - b.rank,
  );
  const sortedPaused = [...continueLater].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  return [
    ...sortedActive.map((cohort, index) => ({ ...cohort, rank: index + 1 })),
    ...sortedPaused.map((cohort, index) => ({
      ...cohort,
      rank: sortedActive.length + index + 1,
    } as ActiveCohort)),
  ];
}
