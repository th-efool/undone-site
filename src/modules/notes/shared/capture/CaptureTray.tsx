'use client';

import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Bookmark, Check, ChevronLeft, ExternalLink, Pause, Play, Quote, Settings2, Square, Trash2, X } from 'lucide-react';
import type { useRecorder } from '@/src/client/hooks/useRecorder';
import type { KeptItem, KeptPlace, Undo } from '../../client/capture/store';
import { CaptureSettingsDialog } from './CaptureSettingsDialog';
import { clock, type LessonPlace } from './contracts';
import { readDraft, writeDraft, type CaptureTools } from './useLessonCapture';
import styles from './CaptureTray.module.css';

export interface Receipt {
  key: string;
  text: string;
  bad?: boolean;
  kept?: KeptPlace;
  picture?: string;
  undo?: Undo;
  retry?: () => void;
  link?: { label: string; href: string };
}

interface TrayProps {
  userId: string | null;
  open: CaptureTools['open'];
  onClose: () => void;
  writing: LessonPlace | null;
  onKeepWords: (text: string) => void;
  recorder: ReturnType<typeof useRecorder>;
  onStopRecording: () => void;
  onCancelRecording: () => void;
  items: KeptItem[];
  place: () => LessonPlace | null;
  onGoTo: (chunkId: string, second?: number) => void;
  onDrop: (item: KeptItem) => void;
  onMove: (from: KeptPlace, to: string | null, whole: boolean) => void;
  onChanged: (undo: Undo) => void;
  connected: boolean | null;
  receipt: Receipt | null;
  onReceiptGone: (key: string) => void;
  onFailed: (text: string) => void;
  selected: { text: string; x: number; y: number } | null;
  onKeepQuote: () => void;
}

/** The player takes drags and taps anywhere as swipes and pauses; not in here. */
const keep = (event: SyntheticEvent) => event.stopPropagation();

export function CaptureTray(props: TrayProps) {
  const { open, receipt, selected } = props;
  const [settings, setSettings] = useState<LessonPlace | null>(null);
  return (
    <div data-no-swipe="" onPointerDown={keep} onPointerUp={keep} onClick={keep} onWheel={keep} onTouchStart={keep} onTouchEnd={keep}>
      <div className={styles.tray}>
        {open === 'write' && props.writing && <WriteBox key={props.writing.chunkId} place={props.writing} onKeep={props.onKeepWords} onClose={props.onClose} />}
        {open === 'record' && <RecordBar {...props} />}
        {open === 'list' && <LessonList {...props} onSettings={() => setSettings(props.place())} />}
        {receipt && <ReceiptCard key={receipt.key} {...props} receipt={receipt} />}
      </div>
      {selected && !open && (
        <button
          type="button"
          className={styles.keepQuote}
          style={{ ['--x' as string]: `${selected.x}px`, ['--y' as string]: `${selected.y}px` }}
          onPointerDown={(event) => event.preventDefault()}
          onClick={props.onKeepQuote}
        >
          <Quote size={15} aria-hidden="true" /> Save to notes
        </button>
      )}
      {settings && props.userId && (
        <CaptureSettingsDialog
          userId={props.userId}
          cohort={{ id: settings.cohortId, title: settings.cohortTitle }}
          onSaved={props.onChanged}
          onFailed={props.onFailed}
          onClose={() => setSettings(null)}
        />
      )}
    </div>
  );
}

function WriteBox({ place, onKeep, onClose }: { place: LessonPlace; onKeep: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(() => readDraft(place.chunkId));
  const change = (next: string) => {
    setText(next);
    writeDraft(place.chunkId, next);
  };
  return (
    <form
      className={styles.card}
      role="dialog"
      aria-label="Write a note"
      onSubmit={(event) => { event.preventDefault(); onKeep(text); }}
    >
      <textarea
        autoFocus
        data-composite-input=""
        aria-label="Your note"
        placeholder="Write a note"
        rows={4}
        value={text}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !matchMedia('(pointer: coarse)').matches) {
            event.preventDefault();
            onKeep(text);
          }
        }}
      />
      <div className={styles.row}>
        <span className={styles.quietText}>{place.second === undefined ? '' : `At ${clock(place.second)}`}</span>
        <button type="button" className={styles.quiet} onClick={onClose}>Close</button>
        <button type="submit" className={styles.primary} disabled={!text.trim()}>Save</button>
      </div>
    </form>
  );
}

function RecordBar({ recorder, onStopRecording, onCancelRecording }: TrayProps) {
  const on = recorder.state === 'on';
  return (
    <div className={`${styles.card} ${styles.record}`} role="group" aria-label="Voice note">
      <span className={styles.dot} data-on={on || undefined} aria-hidden="true" />
      <span className={styles.time} role="timer">{on ? clock(recorder.seconds) : 'Allow the microphone'}</span>
      <span className={styles.wave} aria-hidden="true">
        {recorder.levels.slice(-28).map((level, index) => <i key={index} style={{ height: `${Math.max(8, level * 100)}%` }} />)}
      </span>
      <button type="button" className={styles.icon} aria-label="Discard recording" onClick={onCancelRecording}><X size={18} /></button>
      <button type="button" className={styles.primary} disabled={!on} onClick={onStopRecording}><Square size={13} fill="currentColor" aria-hidden="true" /> Stop and save</button>
    </div>
  );
}

function ReceiptCard({ receipt, userId, onReceiptGone, onMove }: TrayProps & { receipt: Receipt }) {
  const { key, kept, undo, retry, link, bad } = receipt;
  const [held, setHeld] = useState(false);
  const [moving, setMoving] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const gone = useRef(onReceiptGone);
  useEffect(() => { gone.current = onReceiptGone; });
  useEffect(() => {
    if (held || moving || undoing) return;
    const timer = setTimeout(() => gone.current(key), bad ? 9000 : 5500);
    return () => clearTimeout(timer);
  }, [key, held, moving, undoing, bad]);

  if (moving && kept && userId) {
    return <MoveCard userId={userId} kept={kept} onBack={() => setMoving(false)} onMove={(to, whole) => { gone.current(key); onMove(kept, to, whole); }} />;
  }
  return (
    <div
      className={`${styles.card} ${styles.receipt}`}
      role={bad ? 'alert' : 'status'}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the picture just taken, not a file on a server */}
      {receipt.picture && <img src={receipt.picture} alt="" />}
      <div className={styles.said}>
        <p>{kept && !bad && <Check size={16} aria-hidden="true" />}{receipt.text}</p>
        {kept && <p className={styles.quietText}>{kept.notebookTitle} / {kept.noteTitle}</p>}
        <div className={styles.links}>
          {undo && <button type="button" disabled={undoing} onClick={() => { setUndoing(true); void undo().catch(() => undefined).finally(() => gone.current(key)); }}>Undo</button>}
          {kept && <button type="button" onClick={() => setMoving(true)}>Move</button>}
          {retry && <button type="button" onClick={() => { gone.current(key); retry(); }}>Try again</button>}
          {link && <a href={link.href}>{link.label}</a>}
        </div>
      </div>
    </div>
  );
}

function MoveCard({ userId, kept, onBack, onMove }: { userId: string; kept: KeptPlace; onBack: () => void; onMove: (to: string | null, whole: boolean) => void }) {
  const [notes, setNotes] = useState<{ id: string; title: string; notebook: string }[]>([]);
  const [whole, setWhole] = useState(false);
  const [query, setQuery] = useState('');
  useEffect(() => {
    void import('../../client/capture/store').then(({ targets }) => targets(userId)).then((all) => setNotes(all.filter(({ id }) => id !== kept.noteId)));
  }, [userId, kept.noteId]);
  const q = query.trim().toLowerCase();
  const shown = notes.filter(({ title, notebook }) => `${title} ${notebook}`.toLowerCase().includes(q)).slice(0, 40);
  return (
    <div className={styles.card} role="dialog" aria-label="Move to another note">
      <div className={styles.row}>
        <button type="button" className={styles.icon} aria-label="Back" onClick={onBack}><ChevronLeft size={18} /></button>
        <h2>Move to</h2>
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={whole} onChange={(event) => setWhole(event.target.checked)} />
        Everything from this lesson, also what I save later
      </label>
      {notes.length > 6 && (
        <input type="search" className={styles.search} data-composite-input="" aria-label="Search notes" placeholder="Search notes" value={query} onChange={(event) => setQuery(event.target.value)} />
      )}
      <ul className={styles.targets}>
        {!q && <li><button type="button" onClick={() => onMove(null, whole)}>New note</button></li>}
        {shown.map((note) => (
          <li key={note.id}><button type="button" onClick={() => onMove(note.id, whole)}>{note.title}<small>{note.notebook}</small></button></li>
        ))}
        {q && !shown.length && <li className={styles.quietText}>No note with that name.</li>}
      </ul>
    </div>
  );
}

function LessonList({ items, place, onClose, onGoTo, onDrop, onSettings, connected }: TrayProps & { onSettings: () => void }) {
  const notes = [...new Map(items.map((item) => [item.noteId, item])).values()];
  const pieces = new Set(items.map(({ meta }) => meta.chunkId)).size > 1;
  return (
    <section className={`${styles.card} ${styles.list}`} aria-label="Notes from this lesson">
      <div className={styles.row}>
        <h2>{place()?.lessonTitle ?? 'This lesson'}</h2>
        <button type="button" className={styles.icon} aria-label="How lessons are organised" title="How lessons are organised" onClick={onSettings}><Settings2 size={17} /></button>
        <button type="button" className={styles.icon} aria-label="Close" onClick={onClose}><X size={18} /></button>
      </div>
      {items.length === 0 && <p className={styles.quietText}>Pictures, words, voice notes and bookmarks you save from this lesson show up here.</p>}
      <ul className={styles.items}>
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" className={styles.goTo} onClick={() => onGoTo(item.meta.chunkId, item.meta.second)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- stored on this device */}
              {item.picture && <img src={item.picture} alt={item.meta.kind === 'picture' ? 'Picture from the lesson' : ''} />}
              {item.meta.words && <span className={styles.words}>{item.meta.kind === 'quote' ? `“${item.meta.words}”` : item.meta.words}</span>}
              <span className={styles.quietText}>
                {item.meta.kind === 'moment' && <Bookmark size={13} fill="currentColor" aria-label="Bookmark" />}
                {[pieces && item.meta.chunkTitle, item.meta.second !== undefined && clock(item.meta.second)].filter(Boolean).join(' · ') || 'Go to it'}
              </span>
            </button>
            {item.sound && <PlaySound src={item.sound} seconds={item.meta.length} />}
            <button type="button" className={styles.icon} aria-label="Delete" title="Delete" onClick={() => onDrop(item)}><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
      {notes.map((note) => (
        <a key={note.noteId} className={styles.openNote} href={`/notes?note=${encodeURIComponent(note.noteId)}`} target="_blank" rel="noreferrer">
          <ExternalLink size={15} aria-hidden="true" /> Open {notes.length > 1 ? `“${note.noteTitle}”` : 'in Notes'}
        </a>
      ))}
      {connected === false && items.length > 0 && <p className={styles.quietText}>Only on this device. <a href="/notes" target="_blank" rel="noreferrer">Connect GitHub in Notes</a> to have them everywhere.</p>}
    </section>
  );
}

function PlaySound({ src, seconds }: { src: string; seconds?: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  return (
    <>
      <audio ref={audio} src={src} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button
        type="button"
        className={styles.sound}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        onClick={() => (playing ? audio.current?.pause() : void audio.current?.play().catch(() => undefined))}
      >
        {playing ? <Pause size={15} fill="currentColor" strokeWidth={0} /> : <Play size={15} fill="currentColor" strokeWidth={0} />}
        {seconds ? clock(seconds) : 'Voice note'}
      </button>
    </>
  );
}
