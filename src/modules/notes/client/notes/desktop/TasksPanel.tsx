'use client';

import { useRef, useState } from 'react';
import clsx from 'clsx';
import {
  AlertCircle,
  Bell,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  Clock,
  Download,
  FileText,
  Flame,
  ListChecks,
  ListPlus,
  Play,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { useUnifiedTasks, type UnifiedTask } from '@/src/client/hooks/useUnifiedTasks';
import { downloadIcs, googleLink, outlookLink } from '../tasks/calendar';
import { focusedOn, focusTimer, useFocus } from '../tasks/focusTimer';
import { isPageTask } from '../tasks/pageTasks';
import { mayRemind } from '../tasks/reminders';
import { byTime, clockLabel, dateOf, dayFields, dayLabel, fromStored, lengthLabel, lengthOf, readLine, timeFields, whenLabel } from '../tasks/taskTime';
import ui from './ui.module.css';
import styles from './TasksPanel.module.css';

type TaskTab = 'today' | 'upcoming' | 'overdue' | 'all' | 'done';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const LENGTHS = [15, 25, 30, 45, 60, 90, 120, 180];
const REPEATS = ['every day', 'every weekday', 'every week', 'every 2 weeks', 'every month', 'every 3 days after done', 'every week after done'];
const REMINDERS: [number, string][] = [[0, 'At the time'], [10, '10 minutes before'], [60, '1 hour before'], [1440, 'The day before']];
const QUICK_CHIPS = ['today', 'tomorrow', '25m', '45m', 'every day'];
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const midnight = (date = new Date()) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const shortDate = (date: Date) => date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const inputDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

interface TasksPanelProps {
  onOpenNote: (noteId: string) => void;
  onClose: () => void;
  phone?: boolean;
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const size = 44;
  const stroke = 4;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <svg className={styles.ring} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className={styles.ringTrack} strokeWidth={stroke} fill="none" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className={styles.ringFill}
        strokeWidth={stroke}
        strokeDasharray={circ}
        strokeDashoffset={circ * (1 - pct)}
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/** One line for everything: what, which day, what time, how long, how often. */
function QuickAdd({ day, onAdd }: { day: Date; onAdd: (task: Omit<UnifiedTask, 'id' | 'createdAt'>) => void }) {
  const [draft, setDraft] = useState('');
  const [focused, setFocused] = useState(false);
  const [leave, setLeave] = useState<string[]>([]);
  const lightsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const read = readLine(draft, undefined, leave);
  const lights: { text: string; on: boolean }[] = [];
  let from = 0;
  for (const [start, end] of read.marks) {
    lights.push({ text: draft.slice(from, start), on: false }, { text: draft.slice(start, end), on: true });
    from = end;
  }
  const date = read.date ?? day;
  const understood = [
    (read.date || !sameDay(day, new Date())) && dayLabel(date),
    read.time && clockLabel(read.time),
    read.minutes && lengthLabel(read.minutes),
    read.repeat,
  ].filter(Boolean);

  const appendChip = (token: string) => {
    setDraft((prev) => `${prev.trim()}${prev.trim() ? ' ' : ''}${token} `);
    inputRef.current?.focus();
  };

  return (
    <form
      className={styles.add}
      onSubmit={(event) => {
        event.preventDefault();
        if (!read.title) return;
        onAdd({
          title: read.title,
          ...dayFields(date),
          ...timeFields(read.time, read.minutes),
          repeat: read.repeat,
          category: 'Notes',
          status: 'pending',
          color: '#3b82f6',
          tone: 'blue',
        });
        setDraft('');
        setLeave([]);
      }}
    >
      <div className={styles.addRow}>
        <div className={styles.typed}>
          <div ref={lightsRef} aria-hidden="true">
            {lights.map(({ text, on }, n) => (on ? <mark key={n}>{text}</mark> : <span key={n}>{text}</span>))}
          </div>
          <input
            ref={inputRef}
            data-composite-input=""
            aria-label="New task"
            placeholder="Add a task (e.g. Read ch. 7 fri 3pm 45m)"
            autoComplete="off"
            enterKeyHint="done"
            value={draft}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 120)}
            onChange={(event) => {
              setDraft(event.target.value);
              if (!event.target.value) setLeave([]);
            }}
            onScroll={(event) => {
              if (lightsRef.current) lightsRef.current.style.transform = `translateX(${-event.currentTarget.scrollLeft}px)`;
            }}
            onKeyDown={(event) => {
              const at = event.currentTarget.selectionStart;
              if (event.key !== 'Backspace' || at !== event.currentTarget.selectionEnd) return;
              const mark = read.marks.find(([, end]) => end === at);
              if (!mark) return;
              event.preventDefault();
              setLeave([...leave, draft.slice(...mark).trim().toLowerCase()]);
            }}
          />
        </div>
        <button type="submit" className={styles.addSubmit} aria-label="Add task" disabled={!read.title}>
          <Plus size={16} strokeWidth={2.5} />
        </button>
      </div>
      {draft.trim() && understood.length > 0 && (
        <p className={styles.parsed} aria-live="polite">
          {understood.join(' · ')}
        </p>
      )}
      {(focused || draft.trim()) && (
        <div className={styles.quickChips}>
          {QUICK_CHIPS.map((token) => (
            <button key={token} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => appendChip(token)}>
              +{token}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

function MonthGrid({ day, busy, onPick }: { day: Date | null; busy: (date: Date) => boolean; onPick: (date: Date) => void }) {
  const [month, setMonth] = useState(() => midnight(day ?? new Date()));
  const [year, index] = [month.getFullYear(), month.getMonth()];
  const offset = (new Date(year, index, 1).getDay() + 6) % 7;
  const days = Array.from({ length: new Date(year, index + 1, 0).getDate() }, (_, n) => new Date(year, index, n + 1));
  return (
    <div className={styles.calendarCard}>
      <div className={styles.month}>
        <span>{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
        <button type="button" className={ui.iconButton} aria-label="Previous month" onClick={() => setMonth(new Date(year, index - 1, 1))}>
          <ChevronLeft size={16} />
        </button>
        <button type="button" className={ui.iconButton} aria-label="Next month" onClick={() => setMonth(new Date(year, index + 1, 1))}>
          <ChevronRight size={16} />
        </button>
      </div>
      <div className={styles.days}>
        {WEEKDAYS.map((name, n) => <span key={n} aria-hidden="true">{name}</span>)}
        {days.map((date) => (
          <button
            key={date.getDate()}
            type="button"
            style={date.getDate() === 1 ? { gridColumnStart: offset + 1 } : undefined}
            aria-label={shortDate(date) + (busy(date) ? ', has tasks' : '')}
            aria-pressed={Boolean(day && sameDay(date, day))}
            data-today={sameDay(date, new Date()) || undefined}
            data-busy={busy(date) || undefined}
            onClick={() => onPick(date)}
          >
            {date.getDate()}
          </button>
        ))}
      </div>
    </div>
  );
}

function Later({ task, onChange }: { task: UnifiedTask; onChange: (updates: Partial<UnifiedTask>) => void }) {
  const now = new Date();
  const ahead = (days: number) => dayFields(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  return (
    <div className={styles.later} role="group" aria-label="Do it later">
      {now.getHours() < 18 && !isPageTask(task) && (
        <button type="button" onClick={() => onChange({ ...ahead(0), ...timeFields('19:00', lengthOf(task)) })}>Tonight</button>
      )}
      <button type="button" onClick={() => onChange(ahead(1))}>Tomorrow</button>
      <button type="button" onClick={() => onChange(ahead(7))}>Next week</button>
    </div>
  );
}

function Steps({ steps, onChange }: { steps: NonNullable<UnifiedTask['steps']>; onChange: (steps: NonNullable<UnifiedTask['steps']>) => void }) {
  return (
    <ul className={styles.steps}>
      {steps.map((step, n) => (
        <li key={n} data-done={step.done || undefined}>
          <button
            type="button"
            aria-label={`Mark step “${step.text || n + 1}” as ${step.done ? 'not done' : 'done'}`}
            aria-pressed={step.done}
            onClick={() => onChange(steps.map((one, i) => (i === n ? { ...one, done: !one.done } : one)))}
          >
            {step.done ? <CircleCheck size={15} /> : <Circle size={15} />}
          </button>
          <input
            data-composite-input=""
            aria-label={`Step ${n + 1}`}
            autoFocus={!step.text}
            defaultValue={step.text}
            placeholder="Describe this step…"
            onBlur={(event) => {
              const text = event.target.value.trim();
              if (text !== step.text || !text) onChange(text ? steps.map((one, i) => (i === n ? { ...one, text } : one)) : steps.filter((_, i) => i !== n));
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              const text = event.currentTarget.value.trim();
              if (text) onChange([...steps.slice(0, n), { ...step, text }, { text: '', done: false }, ...steps.slice(n + 1)]);
              else event.currentTarget.blur();
            }}
          />
        </li>
      ))}
    </ul>
  );
}

function Details({
  task,
  onChange,
  onRemove,
  onOpenNote,
}: {
  task: UnifiedTask;
  onChange: (updates: Partial<UnifiedTask>) => void;
  onRemove: () => void;
  onOpenNote: (id: string) => void;
}) {
  const [time, minutes] = [fromStored(task.timeStr), lengthOf(task)];
  const [blocked, setBlocked] = useState(false);
  const fromPage = isPageTask(task);
  const steps = task.steps ?? [];
  return (
    <div className={styles.details}>
      {fromPage ? (
        <p className={styles.fromPageNote}>
          <FileText size={13} aria-hidden="true" />
          Linked to a note — edit its text directly on the page.
        </p>
      ) : (
        <div className={styles.fields}>
          <label>
            Day
            <input
              type="date"
              value={inputDate(dateOf(task))}
              onChange={(event) => {
                const [y, m, d] = event.target.value.split('-').map(Number);
                if (y > 1999) onChange({ year: y, month: m - 1, day: d });
              }}
            />
          </label>
          <label>
            Time
            <input type="time" value={time ?? ''} onChange={(event) => onChange(timeFields(event.target.value || null, minutes))} />
          </label>
          <label>
            Length
            <select value={minutes ?? ''} onChange={(event) => onChange(timeFields(time, Number(event.target.value) || null))}>
              <option value="">Any</option>
              {[...new Set([...LENGTHS, ...(minutes ? [minutes] : [])])].sort((a, b) => a - b).map((n) => (
                <option key={n} value={n}>{lengthLabel(n)}</option>
              ))}
            </select>
          </label>
          <label>
            Repeat
            <select value={task.repeat ?? ''} onChange={(event) => onChange({ repeat: event.target.value || undefined })}>
              <option value="">Never</option>
              {[...new Set([...(task.repeat ? [task.repeat] : []), ...REPEATS])].map((repeat) => (
                <option key={repeat} value={repeat}>{capital(repeat)}</option>
              ))}
            </select>
          </label>
          <label data-wide="">
            Remind me
            <select
              value={task.remind ?? ''}
              onChange={async (event) => {
                const remind = event.target.value === '' ? undefined : Number(event.target.value);
                onChange({ remind });
                setBlocked(remind !== undefined && !(await mayRemind()));
              }}
            >
              <option value="">No reminder</option>
              {REMINDERS.map(([before, name]) => <option key={before} value={before}>{name}</option>)}
            </select>
          </label>
        </div>
      )}
      {task.remind !== undefined && (
        <p className={styles.hint}>
          <Bell size={13} aria-hidden="true" />
          {blocked ? 'Notifications are blocked in your browser site settings.' : 'Rings while Notes is open in a tab.'}
        </p>
      )}
      {!fromPage && steps.length > 0 && (
        <Steps steps={steps} onChange={(next) => onChange({ steps: next.length ? next : undefined })} />
      )}
      {task.status === 'pending' && <Later task={task} onChange={onChange} />}
      <div className={styles.links}>
        {!fromPage && (
          <button type="button" onClick={() => onChange({ steps: [...steps.filter(({ text }) => text), { text: '', done: false }] })}>
            <ListPlus size={14} />
            Add step
          </button>
        )}
        <a href={googleLink(task)} target="_blank" rel="noopener noreferrer">
          <CalendarPlus size={14} />
          Google
        </a>
        <a href={outlookLink(task)} target="_blank" rel="noopener noreferrer">
          <CalendarPlus size={14} />
          Outlook
        </a>
        <button type="button" onClick={() => downloadIcs([task], task.title)}>
          <Download size={14} />
          .ics
        </button>
        {task.noteId && (
          <button type="button" onClick={() => onOpenNote(task.noteId!)}>
            <FileText size={14} />
            Open note
          </button>
        )}
        {!fromPage && (
          <button type="button" data-danger="" onClick={onRemove}>
            <Trash2 size={14} />
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

function LookBack({ tasks, onMove }: { tasks: readonly UnifiedTask[]; onMove: (tasks: UnifiedTask[]) => void }) {
  const now = new Date();
  const finished = tasks.filter((task) => task.status === 'completed' && task.doneAt && sameDay(new Date(task.doneAt), now));
  const left = tasks.filter((task) => task.status === 'pending' && dateOf(task) <= now);
  const minutes = focusedOn(now);
  return (
    <div className={styles.back}>
      <div className={styles.backStats}>
        <span><b>{finished.length}</b> finished</span>
        {minutes > 0 && <span><b>{lengthLabel(minutes)}</b> focused</span>}
      </div>
      {finished.length > 0 && <ul>{finished.map((task) => <li key={task.id}>{task.title}</li>)}</ul>}
      {left.length > 0 && (
        <button type="button" onClick={() => onMove(left)}>
          Move {left.length === 1 ? '1 remaining task' : `${left.length} remaining tasks`} to tomorrow
        </button>
      )}
    </div>
  );
}

export function TasksPanel({ onOpenNote, onClose, phone }: TasksPanelProps) {
  const { tasks, addTask, updateTask, toggleTask, removeTask } = useUnifiedTasks();
  const [tab, setTab] = useState<TaskTab>('today');
  const [day, setDay] = useState<Date | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const focus = useFocus();

  const today = midnight();
  const sorted = [...tasks].sort(byTime);
  const pending = sorted.filter((task) => task.status === 'pending');
  const todayPending = pending.filter((task) => sameDay(dateOf(task), today));
  const todayDone = sorted.filter((task) => task.status === 'completed' && task.doneAt && sameDay(new Date(task.doneAt), today));
  const overdue = pending.filter((task) => dateOf(task) < today).reverse();
  const upcoming = pending.filter((task) => dateOf(task) > today);
  const completed = sorted.filter((task) => task.status === 'completed').reverse();
  const coming = pending.filter((task) => dateOf(task) >= today);
  const focusedMin = focusedOn(today);
  const totalToday = todayPending.length + todayDone.length;

  const groups: { name: string; tasks: UnifiedTask[]; late?: boolean }[] = [];
  if (day) {
    groups.push({ name: dayLabel(day), tasks: sorted.filter((task) => sameDay(dateOf(task), day)) });
  } else if (tab === 'today') {
    groups.push({ name: 'Today', tasks: todayPending });
    if (overdue.length) groups.push({ name: 'Overdue', tasks: overdue, late: true });
  } else if (tab === 'upcoming') {
    for (const task of upcoming) {
      const name = dayLabel(dateOf(task));
      const last = groups[groups.length - 1];
      if (last?.name === name) last.tasks.push(task);
      else groups.push({ name, tasks: [task] });
    }
  } else if (tab === 'overdue') {
    groups.push({ name: 'Overdue', tasks: overdue, late: true });
  } else if (tab === 'all') {
    if (overdue.length) groups.push({ name: 'Overdue', tasks: overdue, late: true });
    if (todayPending.length) groups.push({ name: 'Today', tasks: todayPending });
    for (const task of upcoming) {
      const name = dayLabel(dateOf(task));
      const last = groups[groups.length - 1];
      if (last?.name === name) last.tasks.push(task);
      else groups.push({ name, tasks: [task] });
    }
  } else if (tab === 'done') {
    groups.push({ name: 'Completed', tasks: completed.slice(0, 60) });
  }

  const row = (task: UnifiedTask, withDate = false) => {
    const done = task.status === 'completed';
    const isLate = !done && dateOf(task) < today;
    const steps = task.steps?.filter(({ text }) => text) ?? [];
    const when = whenLabel(task);
    const active = focus?.taskId === task.id;
    return (
      <li
        key={task.id}
        className={styles.task}
        data-done={done || undefined}
        data-late={isLate || undefined}
        data-open={open === task.id || undefined}
        data-active={active || undefined}
      >
        <div className={styles.line}>
          <button
            type="button"
            className={styles.check}
            aria-label={`Mark “${task.title}” as ${done ? 'not done' : 'done'}`}
            aria-pressed={done}
            onClick={() => toggleTask(task.id)}
          >
            {done ? <CircleCheck size={19} /> : <Circle size={19} />}
          </button>
          <div className={styles.main}>
            {open === task.id && !isPageTask(task) ? (
              <input
                data-composite-input=""
                aria-label="Task"
                defaultValue={task.title}
                onBlur={(event) => {
                  const title = event.target.value.trim();
                  if (title && title !== task.title) updateTask(task.id, { title });
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') event.currentTarget.value = task.title;
                  if (event.key === 'Enter' || event.key === 'Escape') {
                    event.currentTarget.blur();
                    setOpen(null);
                  }
                }}
              />
            ) : (
              <button
                type="button"
                className={styles.title}
                aria-expanded={open === task.id}
                onClick={() => setOpen(open === task.id ? null : task.id)}
              >
                {task.title}
              </button>
            )}
            <div className={styles.chips}>
              {withDate && (
                <span className={styles.chip} data-late={isLate || undefined}>
                  {isLate ? <AlertCircle size={11} aria-hidden="true" /> : <CalendarDays size={11} aria-hidden="true" />}
                  {dayLabel(dateOf(task))}
                </span>
              )}
              {when && (
                <span className={styles.chip}>
                  <Clock size={11} aria-hidden="true" />
                  {when}
                </span>
              )}
              {task.repeat && (
                <span className={styles.chip}>
                  <Repeat size={11} aria-hidden="true" />
                  {task.repeat}
                </span>
              )}
              {steps.length > 0 && (
                <span className={styles.chip}>
                  <ListChecks size={11} aria-hidden="true" />
                  {steps.filter((s) => s.done).length}/{steps.length}
                </span>
              )}
              {task.rounds ? (
                <span className={styles.chip} data-gold="">
                  <Flame size={11} aria-hidden="true" />
                  {task.rounds}
                </span>
              ) : null}
              {task.noteId && (
                <button
                  type="button"
                  className={styles.chipLink}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenNote(task.noteId!);
                  }}
                >
                  <FileText size={11} aria-hidden="true" />
                  Note
                </button>
              )}
            </div>
          </div>
          {!done && !active && (
            <button
              type="button"
              className={styles.play}
              aria-label={`Start a timer for “${task.title}”`}
              title={`Focus for ${lengthLabel(lengthOf(task) ?? 25)}`}
              onClick={() => focusTimer.start(task)}
            >
              <Play size={13} fill="currentColor" />
            </button>
          )}
        </div>
        {open === task.id && (
          <Details
            task={task}
            onChange={(updates) => updateTask(task.id, updates)}
            onRemove={() => {
              if (active) focusTimer.stop();
              removeTask(task.id);
              setOpen(null);
            }}
            onOpenNote={onOpenNote}
          />
        )}
      </li>
    );
  };

  return (
    <aside className={clsx(styles.panel, phone && styles.phone)} aria-label="Tasks">
      <header className={styles.head}>
        {phone && (
          <button type="button" className={ui.iconButton} aria-label="Back" onClick={onClose}>
            <ChevronLeft size={26} strokeWidth={1.75} />
          </button>
        )}
        <h2>Tasks</h2>
        {coming.length > 0 && (
          <button
            type="button"
            className={ui.iconButton}
            aria-label="Export coming tasks as calendar file"
            title="Export coming tasks (.ics)"
            onClick={() => downloadIcs(coming, 'Undone tasks')}
          >
            <CalendarPlus size={16} />
          </button>
        )}
        <button
          type="button"
          className={ui.iconButton}
          aria-label="Month calendar"
          title="Month"
          aria-pressed={monthOpen}
          onClick={() => {
            setMonthOpen(!monthOpen);
            setDay(null);
          }}
        >
          <CalendarDays size={16} />
        </button>
        {!phone && (
          <button type="button" className={ui.iconButton} aria-label="Close tasks" onClick={onClose}>
            <X size={18} />
          </button>
        )}
      </header>

      {/* Hero Summary Card */}
      <div className={styles.hero}>
        <div className={styles.ringWrap}>
          <ProgressRing done={todayDone.length} total={totalToday} />
          <b>{totalToday > 0 ? `${todayDone.length}/${totalToday}` : '0'}</b>
        </div>
        <div className={styles.heroMeta}>
          <strong>{today.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</strong>
          <div className={styles.heroPills}>
            {overdue.length > 0 && (
              <span className={styles.heroPill} data-late="">
                <AlertCircle size={11} aria-hidden="true" />
                {overdue.length} late
              </span>
            )}
            {focusedMin > 0 && (
              <span className={styles.heroPill} data-gold="">
                <Flame size={11} aria-hidden="true" />
                {lengthLabel(focusedMin)}
              </span>
            )}
            {overdue.length === 0 && focusedMin === 0 && (
              <span className={styles.heroSub}>
                {todayPending.length === 0 ? 'All clear for today' : `${todayPending.length} left today`}
              </span>
            )}
          </div>
        </div>
      </div>

      <QuickAdd day={day ?? today} onAdd={addTask} />

      {monthOpen && (
        <MonthGrid
          day={day}
          busy={(date) => pending.some((task) => sameDay(dateOf(task), date))}
          onPick={(date) => setDay(day && sameDay(day, date) ? null : date)}
        />
      )}

      {!day && (
        <div className={styles.tabs} role="tablist" aria-label="Task views">
          {([
            ['today', 'Today', todayPending.length],
            ['upcoming', 'Next', upcoming.length],
            ['overdue', 'Late', overdue.length],
            ['all', 'All', pending.length],
            ['done', 'Done', completed.length],
          ] as [TaskTab, string, number][]).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-late={(id === 'overdue' && n > 0) || undefined}
              onClick={() => setTab(id)}
            >
              {label}
              {n > 0 && <span>{n}</span>}
            </button>
          ))}
        </div>
      )}

      <div className={styles.lists}>
        {day && (
          <div className={styles.dayFilter}>
            <span>Showing {dayLabel(day)}</span>
            <button type="button" onClick={() => setDay(null)}>Clear</button>
          </div>
        )}

        {groups.length === 0 ? (
          <div className={styles.empty}>
            <CheckCircle2 size={24} aria-hidden="true" />
            <b>{tab === 'overdue' ? 'No overdue tasks' : tab === 'done' ? 'Nothing completed yet' : 'All clear'}</b>
            <span>Type above to add a task with a day or length.</span>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.name}>
              <h3 data-late={group.late || undefined}>
                <span>{group.name}</span>
                <b>{group.tasks.length}</b>
              </h3>
              {group.tasks.length ? (
                <ul>{group.tasks.map((task) => row(task, group.late || tab === 'done'))}</ul>
              ) : (
                <p className={styles.emptyGroup}>Nothing planned</p>
              )}
              {group.name === 'Today' && !day && tab === 'today' && (
                <>
                  <button type="button" className={styles.lookToggle} aria-expanded={looking} onClick={() => setLooking(!looking)}>
                    {looking ? 'Hide look back' : 'Look back on today'}
                  </button>
                  {looking && (
                    <LookBack
                      tasks={tasks}
                      onMove={(moving) => {
                        const next = dayFields(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
                        moving.forEach((task) => updateTask(task.id, next));
                      }}
                    />
                  )}
                </>
              )}
            </section>
          ))
        )}
      </div>
    </aside>
  );
}
