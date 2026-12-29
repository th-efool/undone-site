'use client';

import { useRef, useState } from 'react';
import clsx from 'clsx';
import { Bell, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Circle, CircleCheck, Download, FileText, ListPlus, Play, Trash2, X } from 'lucide-react';
import { useUnifiedTasks, type UnifiedTask } from '@/src/client/hooks/useUnifiedTasks';
import { downloadIcs, googleLink, outlookLink } from '../tasks/calendar';
import { focusedOn, focusTimer, useFocus } from '../tasks/focusTimer';
import { isPageTask } from '../tasks/pageTasks';
import { mayRemind } from '../tasks/reminders';
import { byTime, clockLabel, dateOf, dayFields, dayLabel, fromStored, lengthLabel, lengthOf, readLine, timeFields, whenLabel } from '../tasks/taskTime';
import ui from './ui.module.css';
import styles from './TasksPanel.module.css';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const FEW = 3;
const LENGTHS = [15, 25, 30, 45, 60, 90, 120, 180];
const REPEATS = ['every day', 'every weekday', 'every week', 'every 2 weeks', 'every month', 'every 3 days after done', 'every week after done'];
const REMINDERS: [number, string][] = [[0, 'At the time'], [10, '10 minutes before'], [60, '1 hour before'], [1440, 'The day before']];
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const midnight = (date = new Date()) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const shortDate = (date: Date) => date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const inputDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

interface TasksPanelProps {
  onOpenNote: (noteId: string) => void;
  onClose: () => void;
  /** A whole screen with a way back, sized for thumbs. */
  phone?: boolean;
}

/** One line for everything: what, which day, what time, how long, how often. What it understood lights up; Backspace right after such a word makes it a plain word again. */
function QuickAdd({ day, onAdd }: { day: Date; onAdd: (task: Omit<UnifiedTask, 'id' | 'createdAt'>) => void }) {
  const [draft, setDraft] = useState('');
  const [leave, setLeave] = useState<string[]>([]);
  const lightsRef = useRef<HTMLDivElement>(null);
  const read = readLine(draft, undefined, leave);
  const lights: { text: string; on: boolean }[] = [];
  let from = 0;
  for (const [start, end] of read.marks) {
    lights.push({ text: draft.slice(from, start), on: false }, { text: draft.slice(start, end), on: true });
    from = end;
  }
  const date = read.date ?? day;
  const understood = [(read.date || !sameDay(day, new Date())) && dayLabel(date), read.time && clockLabel(read.time), read.minutes && lengthLabel(read.minutes), read.repeat].filter(Boolean);
  return (
    <form
      className={styles.add}
      onSubmit={(event) => {
        event.preventDefault();
        if (!read.title) return;
        onAdd({ title: read.title, ...dayFields(date), ...timeFields(read.time, read.minutes), repeat: read.repeat, category: 'Notes', status: 'pending', color: '#3b82f6', tone: 'blue' });
        setDraft('');
        setLeave([]);
      }}
    >
      <div className={styles.typed}>
        <div ref={lightsRef} aria-hidden="true">
          {lights.map(({ text, on }, n) => (on ? <mark key={n}>{text}</mark> : <span key={n}>{text}</span>))}
        </div>
        <input
          data-composite-input=""
          aria-label="New task"
          placeholder="Read chapter 7 fri 3pm 45m"
          autoComplete="off"
          enterKeyHint="done"
          value={draft}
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
      {draft.trim() && understood.length > 0 && <p aria-live="polite">{understood.join(', ')}</p>}
    </form>
  );
}

function MonthGrid({ day, busy, onPick }: { day: Date | null; busy: (date: Date) => boolean; onPick: (date: Date) => void }) {
  const [month, setMonth] = useState(() => midnight(day ?? new Date()));
  const [year, index] = [month.getFullYear(), month.getMonth()];
  const offset = (new Date(year, index, 1).getDay() + 6) % 7; // Weeks start on Monday.
  const days = Array.from({ length: new Date(year, index + 1, 0).getDate() }, (_, n) => new Date(year, index, n + 1));
  return (
    <>
      <div className={styles.month}>
        <span>{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</span>
        <button type="button" className={ui.iconButton} aria-label="Previous month" onClick={() => setMonth(new Date(year, index - 1, 1))}>
          <ChevronLeft size={17} />
        </button>
        <button type="button" className={ui.iconButton} aria-label="Next month" onClick={() => setMonth(new Date(year, index + 1, 1))}>
          <ChevronRight size={17} />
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
    </>
  );
}

/** Putting it off, in one press. */
function Later({ task, onChange }: { task: UnifiedTask; onChange: (updates: Partial<UnifiedTask>) => void }) {
  const now = new Date();
  const ahead = (days: number) => dayFields(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  return (
    <div className={styles.later} role="group" aria-label="Do it later">
      {now.getHours() < 18 && !isPageTask(task) && <button type="button" onClick={() => onChange({ ...ahead(0), ...timeFields('19:00', lengthOf(task)) })}>Tonight</button>}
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
          <button type="button" aria-label={`Mark step “${step.text || n + 1}” as ${step.done ? 'not done' : 'done'}`} aria-pressed={step.done} onClick={() => onChange(steps.map((one, i) => (i === n ? { ...one, done: !one.done } : one)))}>
            {step.done ? <CircleCheck size={16} /> : <Circle size={16} />}
          </button>
          <input
            data-composite-input=""
            aria-label={`Step ${n + 1}`}
            autoFocus={!step.text}
            defaultValue={step.text}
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

function Details({ task, onChange, onRemove, onOpenNote }: { task: UnifiedTask; onChange: (updates: Partial<UnifiedTask>) => void; onRemove: () => void; onOpenNote: (id: string) => void }) {
  const [time, minutes] = [fromStored(task.timeStr), lengthOf(task)];
  const [blocked, setBlocked] = useState(false);
  const fromPage = isPageTask(task);
  const steps = task.steps ?? [];
  return (
    <div className={styles.details}>
      {fromPage ? (
        <p>Written in a note. Its words change there.</p>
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
              {[...new Set([...LENGTHS, ...(minutes ? [minutes] : [])])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{lengthLabel(n)}</option>)}
            </select>
          </label>
          <label data-wide="">
            Repeat
            <select value={task.repeat ?? ''} onChange={(event) => onChange({ repeat: event.target.value || undefined })}>
              <option value="">Never</option>
              {[...new Set([...(task.repeat ? [task.repeat] : []), ...REPEATS])].map((repeat) => <option key={repeat} value={repeat}>{capital(repeat)}</option>)}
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
              <option value="">No</option>
              {REMINDERS.map(([before, name]) => <option key={before} value={before}>{name}</option>)}
            </select>
          </label>
        </div>
      )}
      {task.remind !== undefined && <p className={styles.hint}><Bell size={13} aria-hidden="true" />{blocked ? 'Your browser blocks notifications from Undone. Allow them in its site settings.' : 'Comes while Notes is open in a tab.'}</p>}
      {!fromPage && steps.length > 0 && <Steps steps={steps} onChange={(next) => onChange({ steps: next.length ? next : undefined })} />}
      {task.status === 'pending' && <Later task={task} onChange={onChange} />}
      <div className={styles.links}>
        {!fromPage && <button type="button" onClick={() => onChange({ steps: [...steps.filter(({ text }) => text), { text: '', done: false }] })}><ListPlus size={15} />Add a step</button>}
        <a href={googleLink(task)} target="_blank" rel="noopener noreferrer"><CalendarPlus size={15} />Google</a>
        <a href={outlookLink(task)} target="_blank" rel="noopener noreferrer"><CalendarPlus size={15} />Outlook</a>
        <button type="button" onClick={() => downloadIcs([task], task.title)}><Download size={15} />Apple, other</button>
        {task.noteId && <button type="button" onClick={() => onOpenNote(task.noteId!)}><FileText size={15} />Open note</button>}
        {!fromPage && <button type="button" onClick={onRemove}><Trash2 size={15} />Delete</button>}
      </div>
    </div>
  );
}

/** What the day was. It is only ever opened by hand. */
function LookBack({ tasks, onMove }: { tasks: readonly UnifiedTask[]; onMove: (tasks: UnifiedTask[]) => void }) {
  const now = new Date();
  const finished = tasks.filter((task) => task.status === 'completed' && task.doneAt && sameDay(new Date(task.doneAt), now));
  const left = tasks.filter((task) => task.status === 'pending' && dateOf(task) <= now);
  const minutes = focusedOn(now);
  return (
    <div className={styles.back}>
      <p>
        <b>{finished.length}</b> done{minutes > 0 && <>, <b>{lengthLabel(minutes)}</b> focused</>}
      </p>
      {finished.length > 0 && <ul>{finished.map((task) => <li key={task.id}>{task.title}</li>)}</ul>}
      {left.length > 0 && <button type="button" onClick={() => onMove(left)}>Move {left.length === 1 ? 'the one left' : `the ${left.length} left`} to tomorrow</button>}
    </div>
  );
}

export function TasksPanel({ onOpenNote, onClose, phone }: TasksPanelProps) {
  const { tasks, addTask, updateTask, toggleTask, removeTask } = useUnifiedTasks();
  const [day, setDay] = useState<Date | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [allDone, setAllDone] = useState(false);
  const [allLate, setAllLate] = useState(false);
  const [looking, setLooking] = useState(false);
  const focus = useFocus();

  const today = midnight();
  const sorted = [...tasks].sort(byTime);
  const left = sorted.filter((task) => task.status === 'pending');
  const groups: { name: string; tasks: UnifiedTask[]; late?: boolean }[] = [];
  if (day) groups.push({ name: dayLabel(day), tasks: sorted.filter((task) => sameDay(dateOf(task), day)) });
  else {
    groups.push({ name: 'Today', tasks: left.filter((task) => sameDay(dateOf(task), today)) });
    // Newest first and only a few: what was left lying for months should not bury today.
    const late = left.filter((task) => dateOf(task) < today).reverse();
    if (late.length) groups.push({ name: 'Late', tasks: late, late: true });
    for (const task of left.filter((one) => dateOf(one) > today)) {
      const name = dayLabel(dateOf(task));
      const last = groups[groups.length - 1];
      if (last.name === name) last.tasks.push(task);
      else groups.push({ name, tasks: [task] });
    }
  }
  const finished = day ? [] : sorted.filter((task) => task.status === 'completed').reverse();
  const coming = left.filter((task) => dateOf(task) >= today);

  const row = (task: UnifiedTask, withDate = false) => {
    const done = task.status === 'completed';
    const steps = task.steps?.filter(({ text }) => text) ?? [];
    const small = [withDate && dayLabel(dateOf(task)), whenLabel(task), task.repeat, steps.length > 0 && `${steps.filter((step) => step.done).length} of ${steps.length} steps`, task.rounds && `${task.rounds} focus round${task.rounds > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    const active = focus?.taskId === task.id;
    return (
      <li key={task.id} className={styles.task} data-done={done || undefined} data-open={open === task.id || undefined}>
        <div className={styles.line}>
          <button type="button" className={styles.check} aria-label={`Mark “${task.title}” as ${done ? 'not done' : 'done'}`} aria-pressed={done} onClick={() => toggleTask(task.id)}>
            {done ? <CircleCheck size={19} /> : <Circle size={19} />}
          </button>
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
            <button type="button" className={styles.title} aria-expanded={open === task.id} onClick={() => setOpen(open === task.id ? null : task.id)}>
              {task.title}
              {small && <small>{small}</small>}
            </button>
          )}
          {!done && !active && (
            <button type="button" className={styles.play} aria-label={`Start a timer for “${task.title}”`} title={`Focus for ${lengthLabel(lengthOf(task) ?? 25)}`} onClick={() => focusTimer.start(task)}>
              <Play size={15} />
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
          <button type="button" className={ui.iconButton} aria-label="Save all coming tasks as a calendar file" title="All coming tasks as a calendar file" onClick={() => downloadIcs(coming, 'Undone tasks')}>
            <CalendarPlus size={17} />
          </button>
        )}
        <button
          type="button"
          className={ui.iconButton}
          aria-label="Month"
          title="Month"
          aria-pressed={monthOpen}
          onClick={() => {
            setMonthOpen(!monthOpen);
            setDay(null);
          }}
        >
          <CalendarDays size={17} />
        </button>
        {!phone && (
          <button type="button" className={ui.iconButton} aria-label="Close tasks" onClick={onClose}>
            <X size={18} />
          </button>
        )}
      </header>

      <QuickAdd day={day ?? today} onAdd={addTask} />
      {monthOpen && <MonthGrid day={day} busy={(date) => left.some((task) => sameDay(dateOf(task), date))} onPick={(date) => setDay(day && sameDay(day, date) ? null : date)} />}

      <div className={styles.lists}>
        {groups.map((group) => (
          <section key={group.name}>
            <h3 data-late={group.late || undefined}>{group.name}</h3>
            {group.tasks.length ? <ul>{(group.late && !allLate ? group.tasks.slice(0, FEW) : group.tasks).map((task) => row(task, group.late))}</ul> : <p>Nothing planned</p>}
            {group.name === 'Today' && !day && (
              <>
                <button type="button" className={styles.more} aria-expanded={looking} onClick={() => setLooking(!looking)}>{looking ? 'Close the look back' : 'Look back on today'}</button>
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
            {group.late && group.tasks.length > FEW && (
              <button type="button" className={styles.more} aria-expanded={allLate} onClick={() => setAllLate(!allLate)}>{allLate ? 'Show less' : `${group.tasks.length - FEW} more`}</button>
            )}
          </section>
        ))}
        {finished.length > 0 && (
          <section>
            <button type="button" className={styles.more} aria-expanded={allDone} onClick={() => setAllDone(!allDone)}>Done, {finished.length}</button>
            {allDone && <ul>{finished.slice(0, 50).map((task) => row(task, true))}</ul>}
          </section>
        )}
      </div>
    </aside>
  );
}
