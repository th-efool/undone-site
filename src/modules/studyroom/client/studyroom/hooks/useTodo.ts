'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useUnifiedTasks, type UnifiedTask } from '@/src/client/hooks/useUnifiedTasks';

/** Unfinished tasks of the last two weeks come along, older ones stay in the calendar. */
const CARRY_DAYS = 14;
const dayOf = (task: Pick<UnifiedTask, 'year' | 'month' | 'day'>) => new Date(task.year, task.month, task.day).getTime();

export const onDay = (date: Date) => ({
  year: date.getFullYear(), month: date.getMonth(), day: date.getDate(), dateStr: date.toLocaleDateString('en', { month: 'short', day: 'numeric' }),
});

/** Today's list. These are the same tasks the calendar, Home and Notes show. */
export function useTodo(finishedRounds: number) {
  const { tasks, addTask, toggleTask, removeTask, updateTask } = useUnifiedTasks();
  const [today] = useState(() => new Date());
  const [focusId, setFocusId] = useState<string | null>(null);

  const list = useMemo(() => {
    const now = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    return tasks
      .filter((task) => { const at = dayOf(task); return at === now || (at < now && at > now - CARRY_DAYS * 86_400_000 && task.status === 'pending'); })
      .sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed') || a.createdAt - b.createdAt);
  }, [tasks, today]);
  const focused = list.find(({ id, status }) => id === focusId && status === 'pending') ?? null;

  // A finished round counts for whatever was picked.
  const counted = useRef(finishedRounds);
  useEffect(() => {
    if (finishedRounds === counted.current) return;
    counted.current = finishedRounds;
    if (focused) updateTask(focused.id, { rounds: (focused.rounds ?? 0) + 1 });
  }, [finishedRounds, focused, updateTask]);

  return {
    list, focused, toggle: toggleTask, remove: removeTask,
    plan: (id: string, day: Date) => updateTask(id, onDay(day)),
    focus: (id: string) => setFocusId(id === focusId ? null : id),
    add: (title: string) => {
      const task = addTask({ title, category: 'General', ...onDay(new Date()), tone: 'blue', status: 'pending' });
      if (!focused) setFocusId(task.id);
    },
    /** Written down and picked in one go. */
    workOn: (title: string) => setFocusId(addTask({ title, category: 'General', ...onDay(new Date()), tone: 'blue', status: 'pending' }).id),
  };
}
export type Todo = ReturnType<typeof useTodo>;
