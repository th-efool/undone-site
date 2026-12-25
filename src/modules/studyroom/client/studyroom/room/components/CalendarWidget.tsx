'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import { onDay } from '../../hooks/useTodo';
import ui from '../../components/ui.module.css';
import { AddTask } from './TodoWidget';
import { Widget } from './Widget';
import frame from './Widget.module.css';
import styles from './CalendarWidget.module.css';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The month, and what is planned on the day picked. Same tasks as the to-do list. */
export function CalendarWidget({ onClose }: { onClose: () => void }) {
  const { getTasksForDate, getDaysWithTasks, addTask, toggleTask } = useUnifiedTasks();
  const [today] = useState(() => new Date());
  const [picked, setPicked] = useState(today);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const turn = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const marked = getDaysWithTasks(month.getFullYear(), month.getMonth());
  const planned = getTasksForDate(picked.getFullYear(), picked.getMonth(), picked.getDate());
  const dayName = same(picked, today) ? 'today' : picked.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });

  return (
    <Widget
      title={month.toLocaleDateString('en', { month: 'long', year: 'numeric' })} onClose={onClose}
      action={
        <>
          <button type="button" className={frame.icon} aria-label="Previous month" onClick={() => turn(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
          <button type="button" className={frame.icon} aria-label="Next month" onClick={() => turn(1)}><ChevronRight size={16} aria-hidden="true" /></button>
        </>
      }
      footer={<AddTask key={picked.getTime()} label={`Add for ${dayName}`} onAdd={(title) => addTask({ title, category: 'General', ...onDay(picked), tone: 'blue', status: 'pending' })} />}
    >
      <div className={styles.month}>
        {WEEKDAYS.map((name, index) => <span key={index} aria-hidden="true">{name}</span>)}
        {Array.from({ length: days }, (_, index) => {
          const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
          return (
            <button
              key={index} type="button" aria-pressed={same(date, picked)} aria-current={same(date, today) ? 'date' : undefined}
              aria-label={date.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })} data-planned={marked[index + 1] ? true : undefined}
              style={index === 0 ? { gridColumnStart: ((date.getDay() + 6) % 7) + 1 } : undefined} onClick={() => setPicked(date)}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      {planned.length === 0 ? <p className={ui.note}>Nothing planned for {dayName}.</p> : (
        <ul className={styles.planned}>
          {planned.map((task) => (
            <li key={task.id}>
              <label><input type="checkbox" checked={task.status === 'completed'} onChange={() => toggleTask(task.id)} /><span>{task.title}</span></label>
              {task.timeStr && <small>{task.timeStr}</small>}
            </li>
          ))}
        </ul>
      )}
    </Widget>
  );
}
