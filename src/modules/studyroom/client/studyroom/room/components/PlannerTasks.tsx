'use client';

import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { UsePersonalTasksReturn } from '../../hooks/usePersonalTasks';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import ui from '../../components/ui.module.css';
import styles from './SessionPanel.module.css';

export interface PlannerTasksProps {
  tasks: UsePersonalTasksReturn;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Tasks already planned in the calendar shared with Home and Notes, one week at a time. */
export function PlannerTasks({ tasks }: PlannerTasksProps) {
  const { getTasksForDate, addTask } = useUnifiedTasks();
  const [today] = useState(() => addDays(new Date(), 0));
  const [selected, setSelected] = useState(today);
  const [planDraft, setPlanDraft] = useState<string | null>(null);

  const week = useMemo(() => {
    const sunday = addDays(selected, -selected.getDay());
    return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
  }, [selected]);

  const tasksOn = (date: Date) => getTasksForDate(date.getFullYear(), date.getMonth(), date.getDate());
  const planned = tasksOn(selected);
  const isToday = selected.getTime() === today.getTime();
  const dayName = isToday ? 'today' : selected.toLocaleDateString('en', { weekday: 'long' });

  const plan = (e: React.FormEvent) => {
    e.preventDefault();
    const title = planDraft?.trim();
    if (!title) return;
    addTask({
      title,
      category: 'General',
      year: selected.getFullYear(),
      month: selected.getMonth(),
      day: selected.getDate(),
      dateStr: selected.toLocaleDateString('en', { month: 'short', day: 'numeric' }),
      color: '#3b82f6',
      tone: 'blue',
      status: 'pending',
    });
    setPlanDraft(null);
  };

  return (
    <section className={ui.section} aria-label="Planner">
      <div className={styles.headingRow}>
        <h3 className={ui.heading}>
          Planner <span>{selected.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</span>
        </h3>
        <div className={styles.weekNav}>
          <button type="button" className={styles.icon} onClick={() => setSelected(addDays(selected, -7))} aria-label="Previous week">
            <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button type="button" className={styles.icon} onClick={() => setSelected(addDays(selected, 7))} aria-label="Next week">
            <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className={styles.week}>
        {week.map((date) => (
          <button
            key={date.getTime()}
            type="button"
            aria-pressed={date.getTime() === selected.getTime()}
            aria-label={date.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}
            data-planned={tasksOn(date).some((t) => t.status === 'pending') || undefined}
            onClick={() => setSelected(date)}
          >
            <span aria-hidden="true">{date.toLocaleDateString('en', { weekday: 'narrow' })}</span>
            {date.getDate()}
          </button>
        ))}
      </div>

      {planned.length > 0 ? (
        <ul className={ui.rows} aria-label="Planned tasks">
          {planned.map((item) => {
            const isAdded = tasks.tasks.some((t) => t.text.toLowerCase() === item.title.toLowerCase());
            return (
              <li key={item.id} className={ui.row}>
                <span className={ui.rowMain}>{item.title}</span>
                <button
                  type="button"
                  className={styles.icon}
                  disabled={isAdded}
                  onClick={() => tasks.add(item.title)}
                  aria-label={isAdded ? `${item.title} is in this session` : `Add "${item.title}" to session`}
                >
                  {isAdded ? (
                    <Check size={18} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={ui.note}>Nothing planned for {dayName}.</p>
      )}

      {planDraft === null ? (
        <button type="button" className={ui.text} onClick={() => setPlanDraft('')}>
          Plan something for {dayName}
        </button>
      ) : (
        <form className={styles.add} onSubmit={plan}>
          <input
            type="text"
            className={ui.input}
            placeholder={`For ${dayName}`}
            aria-label="New planned task"
            maxLength={120}
            value={planDraft}
            onChange={(e) => setPlanDraft(e.target.value)}
            autoFocus
          />
          <button type="submit" aria-label="Save planned task">
            <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </form>
      )}
    </section>
  );
}

export default PlannerTasks;
