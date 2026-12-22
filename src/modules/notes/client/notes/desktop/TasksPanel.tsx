'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, Circle, CircleCheck, Trash2, X } from 'lucide-react';
import { useUnifiedTasks, type UnifiedTask } from '@/src/client/hooks/useUnifiedTasks';
import ui from './ui.module.css';
import styles from './TasksPanel.module.css';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const dateOf = (task: UnifiedTask) => new Date(task.year, task.month, task.day);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const shortDate = (date: Date) =>
  date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

function dayName(date: Date) {
  const today = new Date();
  if (sameDay(date, today)) return 'Today';
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  return sameDay(date, tomorrow) ? 'Tomorrow' : shortDate(date);
}

interface TasksPanelProps {
  onOpenNote: (noteId: string) => void;
  onClose: () => void;
}

export function TasksPanel({ onOpenNote, onClose }: TasksPanelProps) {
  const { tasks, addTask, updateTask, toggleTask, removeTask } = useUnifiedTasks();
  const [day, setDay] = useState(() => new Date());
  const [month, setMonth] = useState(() => new Date(day.getFullYear(), day.getMonth(), 1));
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const [year, monthIndex] = [month.getFullYear(), month.getMonth()];
  const offset = (month.getDay() + 6) % 7; // Weeks start on Monday.
  const days = Array.from({ length: new Date(year, monthIndex + 1, 0).getDate() }, (_, index) => index + 1);
  const busy = new Set(
    tasks
      .filter((task) => task.year === year && task.month === monthIndex && task.status === 'pending')
      .map((task) => task.day),
  );

  const onDay = tasks.filter((task) => sameDay(dateOf(task), day));
  const others = tasks
    .filter((task) => task.status === 'pending' && !sameDay(dateOf(task), day))
    .sort((a, b) => dateOf(a).getTime() - dateOf(b).getTime());

  const pick = (date: Date) => {
    setDay(date);
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1));
  };

  const row = (task: UnifiedTask, withDate: boolean) => {
    const done = task.status === 'completed';
    return (
      <li key={task.id} className={styles.task} data-done={done || undefined}>
        <button
          type="button"
          className={styles.check}
          aria-label={`Mark “${task.title}” as ${done ? 'not done' : 'done'}`}
          aria-pressed={done}
          onClick={() => toggleTask(task.id)}
        >
          {done ? <CircleCheck size={19} /> : <Circle size={19} />}
        </button>
        {editing === task.id ? (
          <input
            autoFocus
            data-composite-input=""
            aria-label="Task"
            defaultValue={task.title}
            onBlur={(event) => {
              const title = event.target.value.trim();
              if (title && title !== task.title) updateTask(task.id, { title });
              setEditing(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') event.currentTarget.value = task.title;
              if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
            }}
          />
        ) : (
          <button type="button" className={styles.title} title="Edit" onClick={() => setEditing(task.id)}>
            {task.title}
            {withDate && <small>{shortDate(dateOf(task))}</small>}
          </button>
        )}
        {task.noteId && (
          <button type="button" className={styles.link} onClick={() => onOpenNote(task.noteId as string)}>
            Open note
          </button>
        )}
        <button
          type="button"
          className={styles.remove}
          aria-label={`Delete “${task.title}”`}
          onClick={() => removeTask(task.id)}
        >
          <Trash2 size={15} />
        </button>
      </li>
    );
  };

  return (
    <aside className={styles.panel} aria-label="Tasks">
      <header className={styles.head}>
        <h2>Tasks</h2>
        <button type="button" className={ui.iconButton} aria-label="Close tasks" onClick={onClose}>
          <X size={18} />
        </button>
      </header>

      <div className={styles.month}>
        <button
          type="button"
          className={styles.monthName}
          title="Go to today"
          onClick={() => pick(new Date())}
        >
          {month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </button>
        <button
          type="button"
          className={ui.iconButton}
          aria-label="Previous month"
          onClick={() => setMonth(new Date(year, monthIndex - 1, 1))}
        >
          <ChevronLeft size={17} />
        </button>
        <button
          type="button"
          className={ui.iconButton}
          aria-label="Next month"
          onClick={() => setMonth(new Date(year, monthIndex + 1, 1))}
        >
          <ChevronRight size={17} />
        </button>
      </div>

      <div className={styles.days}>
        {WEEKDAYS.map((name, index) => (
          <span key={index} aria-hidden="true">
            {name}
          </span>
        ))}
        {days.map((number) => {
          const date = new Date(year, monthIndex, number);
          return (
            <button
              key={number}
              type="button"
              style={number === 1 ? { gridColumnStart: offset + 1 } : undefined}
              aria-label={shortDate(date) + (busy.has(number) ? ', has tasks' : '')}
              aria-pressed={sameDay(date, day)}
              data-today={sameDay(date, new Date()) || undefined}
              data-busy={busy.has(number) || undefined}
              onClick={() => pick(date)}
            >
              {number}
            </button>
          );
        })}
      </div>

      <div className={styles.lists}>
        <h3>{dayName(day)}</h3>
        <ul>{onDay.map((task) => row(task, false))}</ul>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const title = draft.trim();
            if (!title) return;
            addTask({
              title,
              year: day.getFullYear(),
              month: day.getMonth(),
              day: day.getDate(),
              category: 'Notes',
              status: 'pending',
              color: '#3b82f6',
              tone: 'blue',
            });
            setDraft('');
          }}
        >
          <input
            data-composite-input=""
            aria-label="New task"
            placeholder="Add a task"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </form>
        {others.length > 0 && (
          <>
            <h3>Other days</h3>
            <ul>{others.map((task) => row(task, true))}</ul>
          </>
        )}
      </div>
    </aside>
  );
}
