'use client';

import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { play } from '@undone/notes-board/feel';
import { carryFrom } from '@/src/client/feel/carry';
import { useSideSwipe } from '@/src/client/feel/useSideSwipe';
import { useUnifiedTasks } from '@/src/client/hooks/useUnifiedTasks';
import { onDay } from '../../hooks/useTodo';
import ui from '../../components/ui.module.css';
import { taskLoad } from '../carryTask';
import { AddTask } from './TodoWidget';
import { Widget } from './Widget';
import frame from './Widget.module.css';
import styles from './CalendarWidget.module.css';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The month, and what is planned on the day picked. Same tasks as the to-do list. */
export function CalendarWidget({ onClose, onWork, workable }: { onClose: () => void; onWork: (id: string) => void; workable: (id: string) => boolean }) {
  const { getTasksForDate, getDaysWithTasks, addTask, toggleTask, updateTask, removeTask } = useUnifiedTasks();
  const [today] = useState(() => new Date());
  const [picked, setPicked] = useState(today);
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const grid = useRef<HTMLDivElement>(null);
  const turn = (by: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
    play(grid.current, [{ translate: `${by * 44}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], 280);
  };
  const swipe = useSideSwipe({ left: { run: () => turn(1) }, right: { run: () => turn(-1) } });
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const marked = getDaysWithTasks(month.getFullYear(), month.getMonth());
  const planned = getTasksForDate(picked.getFullYear(), picked.getMonth(), picked.getDate());
  const dayName = same(picked, today) ? 'today' : picked.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });

  return (
    <Widget
      id="calendar" title={month.toLocaleDateString('en', { month: 'long', year: 'numeric' })} onClose={onClose}
      action={
        <>
          <button type="button" className={frame.icon} aria-label="Previous month" onClick={() => turn(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
          <button type="button" className={frame.icon} aria-label="Next month" onClick={() => turn(1)}><ChevronRight size={16} aria-hidden="true" /></button>
        </>
      }
      footer={<AddTask key={picked.getTime()} label={`Add for ${dayName}`} onAdd={(title) => addTask({ title, category: 'General', ...onDay(picked), tone: 'blue', status: 'pending' })} />}
    >
      <div className={styles.pages} {...swipe}>
      <div ref={grid} className={styles.month} data-slide>
        {WEEKDAYS.map((name, index) => <span key={index} aria-hidden="true">{name}</span>)}
        {Array.from({ length: days }, (_, index) => {
          const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
          return (
            <button
              key={index} type="button" aria-pressed={same(date, picked)} aria-current={same(date, today) ? 'date' : undefined}
              aria-label={date.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })} data-planned={marked[index + 1] ? true : undefined} data-day={`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`}
              style={index === 0 ? { gridColumnStart: ((date.getDay() + 6) % 7) + 1 } : undefined} onClick={() => setPicked(date)}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
      </div>
      {planned.length === 0 ? <p className={ui.note}>Nothing planned for {dayName}.</p> : (
        <ul className={styles.planned}>
          {planned.map((task) => (
            <li
              key={task.id} className={styles.plan}
              onPointerDown={(event) => {
                const el = event.currentTarget;
                carryFrom(event, () => taskLoad(el, { work: task.status === 'pending' && workable(task.id) ? () => onWork(task.id) : undefined, plan: (day) => updateTask(task.id, onDay(day)), remove: () => removeTask(task.id) }));
              }}
            >
              <label><input type="checkbox" checked={task.status === 'completed'} onChange={() => toggleTask(task.id)} /><span>{task.title}</span></label>
              {task.timeStr && <small>{task.timeStr}</small>}
            </li>
          ))}
        </ul>
      )}
    </Widget>
  );
}
