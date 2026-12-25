'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Check, LoaderCircle, Search as SearchIcon, X } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { Face } from '@/src/modules/social/shared/face/Face';
import { PLACES, type ChatPerson, type Place } from '../../../shared/chat';
import { chatApi } from '../api';
import { fits, friendsOf, why } from '../does';
import { useChats } from '../store';
import styles from './parts.module.css';

export interface Task { busy: boolean; error: string | null; run: (task: () => unknown) => Promise<void> }
/** Something the main button does: once at a time, with what went wrong in words. */
export function useTask(): Task {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (task: () => unknown) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await task(); } catch (cause) { setError(why(cause)); } finally { setBusy(false); }
  };
  return { busy, error, run };
}

/** One popup: a title, what it is about, and a main button that says what it does. Enter does it, Escape closes. */
export function Popup({ title, small, main, onMain, danger, ready = true, task, cancel, onCancel, note, keep, focusMain, onClose, children }: {
  title: string; small?: boolean; main?: string; onMain?: () => unknown; danger?: boolean; ready?: boolean; task?: Task;
  cancel?: string; onCancel?: () => void; note?: React.ReactNode; keep?: boolean; focusMain?: boolean; onClose: () => void; children?: React.ReactNode;
}) {
  return (
    <PaperSheet
      title={title} size={small ? 'small' : 'medium'} keep={keep} onClose={onClose}
      onSubmit={onMain && (() => { if (ready) void (task ? task.run(onMain) : onMain()); })}
      footer={(main || cancel) && (
        <>
          {task?.error ? <p className={styles.error} role="alert">{task.error}</p> : note && <p className={styles.note}>{note}</p>}
          {cancel && <button type="button" className={paper.soft} autoFocus={focusMain && !main} onClick={onCancel ?? onClose}>{cancel}</button>}
          {main && (
            <button type="submit" autoFocus={focusMain} className={danger ? paper.danger : paper.main} disabled={!ready || task?.busy} aria-busy={task?.busy || undefined}>
              <span className={styles.does}>{main}{task?.busy && <LoaderCircle className={styles.spin} aria-hidden="true" />}</span>
            </button>
          )}
        </>
      )}
    >
      {children}
      {!main && !cancel && task?.error && <p className={styles.error} role="alert">{task.error}</p>}
    </PaperSheet>
  );
}

export const Label = ({ children }: { children: React.ReactNode }) => <h3 className={styles.label}>{children}</h3>;
export function Field({ label, className, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className={clsx(styles.field, className)}><span>{label}</span><input autoComplete="off" {...input} /></label>;
}
/** A few lines that grow with what is written. */
export const Lines = ({ className, ...area }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={1} className={clsx(styles.lines, className)} {...area} />;
export function Search({ value, onChange, placeholder, autoFocus = true, onKeyDown }: { value: string; onChange: (value: string) => void; placeholder: string; autoFocus?: boolean; onKeyDown?: React.KeyboardEventHandler }) {
  return (
    <label className={styles.search}>
      <SearchIcon aria-hidden="true" />
      <input data-bare-input value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={onKeyDown} placeholder={placeholder} aria-label={placeholder} autoFocus={autoFocus} autoComplete="off" spellCheck={false} enterKeyHint="search" />
    </label>
  );
}
/** One of a few; the arrows move between them. */
export function Radios<T extends string | number | null>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string; line?: string }[]; value: T; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={styles.radios}>
      {options.map((option) => (
        <label key={String(option.value)}>
          <input type="radio" name={name} checked={option.value === value} autoFocus={option.value === value} onChange={() => onChange(option.value)} />
          <span>{option.label}{option.line && <small>{option.line}</small>}</span>
        </label>
      ))}
    </div>
  );
}
/** The same in one line, for short words. */
export function Choices<T extends string | number | null>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={styles.choices}>
      {options.map((option) => (
        <label key={String(option.value)}><input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} /><span>{option.label}</span></label>
      ))}
    </div>
  );
}
export function Tick({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return <label className={styles.tick}><input type="checkbox" checked={on} onChange={(event) => onChange(event.target.checked)} /><Check aria-hidden="true" />{label}</label>;
}

export const wallpaper = (place: Place) => `/images/chat/${place}.webp`;
export const PLACE_NAMES: Record<Place, string> = { canal: 'The canal', beach: 'The beach', mountains: 'The mountains', night: 'Night in town', meadow: 'The meadow' };
export function Walls({ value, onChange }: { value: Place | null; onChange: (place: Place) => void }) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Wallpaper" className={styles.walls}>
      {PLACES.map((place) => (
        <label key={place} title={PLACE_NAMES[place]}>
          <input type="radio" name={name} aria-label={PLACE_NAMES[place]} checked={place === value} onChange={() => onChange(place)} />
          {/* eslint-disable-next-line @next/next/no-img-element -- small fixed pictures of the site's own */}
          <img src={wallpaper(place)} alt="" />
        </label>
      ))}
    </div>
  );
}

/** People I know at once, everybody else a moment later. Without a word typed: friends. */
export function usePeople(query: string, skip?: ReadonlySet<string>) {
  const chats = useChats((state) => state.chats);
  const fresh = useChats((state) => state.fresh);
  const me = useChats((state) => state.me?.id);
  const [found, setFound] = useState<{ for: string; people: ChatPerson[] | null }>({ for: '', people: [] });
  const asked = query.trim();
  useEffect(() => {
    if (!asked) return;
    const stop = new AbortController();
    const later = setTimeout(async () => {
      const answer = await chatApi.search(asked, undefined, stop.signal).catch(() => null);
      if (!stop.signal.aborted) setFound({ for: asked, people: answer?.people ?? null });
    }, 160);
    return () => { clearTimeout(later); stop.abort(); };
  }, [asked]);
  const friends = useMemo(() => friendsOf({ chats, fresh }), [chats, fresh]);
  const known = useMemo(() => [...friends, ...Object.values(chats).flatMap(({ person }) => (person && !person.friend && !person.blocked ? [person] : []))], [friends, chats]);
  const near = asked ? known.filter((person) => fits(asked, person.fullName, person.username)) : friends;
  const rest = asked && found.for === asked ? found.people ?? [] : [];
  const people = [...new Map([...near, ...rest].map((person) => [person.id, person])).values()].filter(({ id }) => id !== me && !skip?.has(id));
  return { people, asked, looking: !!asked && found.for !== asked, failed: !!asked && found.for === asked && !found.people };
}
const editable = (target: EventTarget) => target instanceof HTMLInputElement && target.type !== 'radio' && target.type !== 'checkbox';
/** Up and down move between the search and the rows under it; Enter in the search takes the first row, as soon as there is one. */
export function useRowKeys(query: string, looking = false) {
  const waiting = useRef<{ box: HTMLElement; query: string } | null>(null);
  useEffect(() => {
    const now = waiting.current;
    if (!now || looking) return;
    waiting.current = null;
    if (now.query === query) now.box.querySelector<HTMLElement>('[data-row]')?.click();
  }, [query, looking]);
  return (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && query && looking && editable(event.target) && !event.currentTarget.querySelector('[data-row]')) { event.preventDefault(); waiting.current = { box: event.currentTarget, query }; }
    else rowKeys(event, !!query);
  };
}
function rowKeys(event: React.KeyboardEvent<HTMLElement>, enter: boolean) {
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-row]')];
  const input = event.currentTarget.querySelector<HTMLInputElement>('input');
  if (event.key === 'Enter' && enter && editable(event.target)) { event.preventDefault(); rows[0]?.click(); return; }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const now = rows.indexOf(document.activeElement as HTMLElement);
  const next = now + (event.key === 'ArrowDown' ? 1 : -1);
  if (next < 0) input?.focus(); else rows[Math.min(next, rows.length - 1)]?.focus();
}

/** Somebody or some chat in a list. `picked` makes it something to tick. */
export function Row({ face, name, line, picked, disabled, onClick, children }: { face: React.ReactNode; name: string; line?: React.ReactNode; picked?: boolean; disabled?: boolean; onClick?: () => void; children?: React.ReactNode }) {
  const inside = (
    <>
      {face}
      <span className={styles.words}><b>{name}</b>{line && <small>{line}</small>}</span>
      {picked !== undefined && <i className={styles.dot} data-on={picked || undefined}><Check aria-hidden="true" /></i>}
    </>
  );
  return (
    <li>
      {onClick ? <button type="button" className={styles.row} data-row role={picked === undefined ? undefined : 'checkbox'} aria-checked={picked} disabled={disabled} onClick={onClick}>{inside}</button> : <div className={styles.row}>{inside}{children}</div>}
    </li>
  );
}
export function Nobody({ asked, looking, failed, empty }: { asked: string; looking: boolean; failed: boolean; empty: string }) {
  return <p className={styles.nobody} role="status">{failed ? 'The search didn’t answer. Try again.' : looking ? 'Looking…' : asked ? `Nobody called “${asked}”.` : empty}</p>;
}

/** Picks people: those chosen on top, a search, and a list to tick. */
export function PeoplePicker({ picked, onChange, skip, max }: { picked: ChatPerson[]; onChange: (people: ChatPerson[]) => void; skip?: ReadonlySet<string>; max: number }) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLDivElement>(null);
  const { people, ...state } = usePeople(query, skip);
  const keys = useRowKeys(query, state.looking);
  const has = (id: string) => picked.some((person) => person.id === id);
  const toggle = (person: ChatPerson) => {
    if (has(person.id)) onChange(picked.filter(({ id }) => id !== person.id));
    else if (picked.length < max) {
      onChange([...picked, person]);
      if (query) { setQuery(''); search.current?.querySelector('input')?.focus(); }
    }
  };
  return (
    <div ref={search} className={styles.picker} onKeyDown={(event) => { if (event.key === 'Backspace' && !query && picked.length && editable(event.target)) onChange(picked.slice(0, -1)); else keys(event); }}>
      {picked.length > 0 && (
        <ul className={styles.chips} aria-label="Chosen">
          {picked.map((person) => <li key={person.id}><Face person={person} />{person.name}<button type="button" aria-label={`Take out ${person.name}`} onClick={() => toggle(person)}><X aria-hidden="true" /></button></li>)}
        </ul>
      )}
      <Search value={query} onChange={setQuery} placeholder="Add people" />
      <ul className={styles.list} aria-busy={state.looking || undefined}>
        {people.map((person) => <Row key={person.id} face={<Face person={person} />} name={person.fullName} line={person.username && `@${person.username}`} picked={has(person.id)} disabled={!has(person.id) && picked.length >= max} onClick={() => toggle(person)} />)}
        {!people.length && <li><Nobody {...state} empty="Your friends show up here. Type a name to find anybody else." /></li>}
      </ul>
    </div>
  );
}
