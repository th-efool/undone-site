'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import {
  ArrowUpRight, Bookmark, Camera, Check, ChevronLeft, Mic, Pause, Pencil, Play, Plus, Search, Settings2, Square, Trash2, X,
} from 'lucide-react';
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
  tools: CaptureTools;
  canTakePicture: boolean;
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
      {open === 'list' && <div className={styles.scrim} onClick={props.onClose} aria-hidden="true" />}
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
          Save to notes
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
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const change = (next: string) => {
    setText(next);
    writeDraft(place.chunkId, next);
  };

  return (
    <form
      className={`${styles.card} ${styles.write}`}
      role="dialog"
      aria-label="Write a note"
      onSubmit={(event) => { event.preventDefault(); onKeep(text); }}
    >
      <textarea
        ref={areaRef}
        autoFocus
        data-composite-input=""
        aria-label="Your note"
        placeholder="Write a note"
        rows={3}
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
      <footer>
        <span className={styles.quiet}>{place.second === undefined ? '' : `At ${clock(place.second)}`}</span>
        <button type="button" className={`${styles.pill} ${styles.bare}`} onClick={onClose}>Close</button>
        <button type="submit" className={`${styles.pill} ${styles.main}`} disabled={!text.trim()}>Save</button>
      </footer>
    </form>
  );
}

function RecordBar({ recorder, onStopRecording, onCancelRecording }: TrayProps) {
  const on = recorder.state === 'on';
  return (
    <div className={`${styles.card} ${styles.record}`} role="group" aria-label="Voice note">
      <span className={styles.dot} data-on={on || undefined} aria-hidden="true" />
      <time role="timer">{on ? clock(recorder.seconds) : 'Allow the microphone'}</time>
      <span className={styles.wave} aria-hidden="true">
        {recorder.levels.slice(-24).map((level, index) => <i key={index} style={{ height: `${Math.max(12, level * 100)}%` }} />)}
      </span>
      <button type="button" className={styles.round} aria-label="Discard recording" onClick={onCancelRecording}><X size={18} /></button>
      <button type="button" className={`${styles.pill} ${styles.main}`} aria-label="Stop and save" disabled={!on} onClick={onStopRecording}>
        <Square size={12} fill="currentColor" aria-hidden="true" />
        Save
      </button>
    </div>
  );
}

function ReceiptCard({ receipt, userId, onReceiptGone, onMove }: TrayProps & { receipt: Receipt }) {
  const { key, kept, undo, retry, link, bad } = receipt;
  const duration = bad ? 9000 : 5500;
  const [held, setHeld] = useState(false);
  const [moving, setMoving] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const remainingRef = useRef(duration);
  const startedAtRef = useRef<number | null>(null);
  const gone = useRef(onReceiptGone);
  useEffect(() => { gone.current = onReceiptGone; });

  const paused = held || moving || undoing;
  useEffect(() => {
    if (paused) {
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
        startedAtRef.current = null;
      }
      return;
    }
    startedAtRef.current = Date.now();
    const timer = setTimeout(() => gone.current(key), remainingRef.current);
    return () => clearTimeout(timer);
  }, [key, paused]);

  if (moving && kept && userId) {
    return <MoveCard userId={userId} kept={kept} onBack={() => setMoving(false)} onMove={(to, whole) => { gone.current(key); onMove(kept, to, whole); }} />;
  }

  return (
    <div
      className={`${styles.card} ${styles.done}`}
      role={bad ? 'alert' : 'status'}
      data-paused={paused || undefined}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- the picture just taken, not a file on a server */}
      {receipt.picture && <img src={receipt.picture} alt="" />}
      {!moving && <div className={styles.left} style={{ animationDuration: `${duration}ms` }} aria-hidden="true" />}
      <div className={styles.said}>
        <div>
          <strong>{kept && !bad && <Check size={17} aria-hidden="true" />}{receipt.text}</strong>
          {kept && (
            <a className={styles.quiet} href={`/notes?note=${encodeURIComponent(kept.noteId)}`} target="_blank" rel="noreferrer">
              {kept.notebookTitle} / {kept.noteTitle}
            </a>
          )}
        </div>
        {kept && <button type="button" className={`${styles.pill} ${styles.soft} ${styles.small}`} onClick={() => setMoving(true)}>Move</button>}
        {undo && (
          <button
            type="button"
            className={`${styles.pill} ${styles.soft} ${styles.small}`}
            disabled={undoing}
            onClick={() => { setUndoing(true); void undo().catch(() => undefined).finally(() => gone.current(key)); }}
          >
            Undo
          </button>
        )}
        {retry && (
          <button type="button" className={`${styles.pill} ${styles.soft} ${styles.small}`} onClick={() => { gone.current(key); retry(); }}>
            Try again
          </button>
        )}
        {link && <a className={`${styles.pill} ${styles.main} ${styles.small}`} href={link.href}>{link.label}</a>}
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
  const shown = useMemo(
    () => notes.filter(({ title, notebook }) => `${title} ${notebook}`.toLowerCase().includes(q)).slice(0, 40),
    [notes, q],
  );
  const grouped = useMemo(() => {
    const map = new Map<string, { id: string; title: string }[]>();
    for (const note of shown) {
      const bookName = note.notebook || 'Notes';
      const list = map.get(bookName) ?? [];
      list.push({ id: note.id, title: note.title });
      map.set(bookName, list);
    }
    return [...map.entries()];
  }, [shown]);

  return (
    <div className={`${styles.card} ${styles.move}`} role="dialog" aria-label="Move to another note">
      <header>
        <button type="button" className={styles.round} aria-label="Back" onClick={onBack}><ChevronLeft size={18} /></button>
        <span>Move to</span>
      </header>
      <div className={styles.pick} role="group" aria-label="What to move">
        <button type="button" className={!whole ? styles.on : undefined} aria-pressed={!whole} onClick={() => setWhole(false)}>Only this</button>
        <button type="button" className={whole ? styles.on : undefined} aria-pressed={whole} onClick={() => setWhole(true)}>The whole lesson</button>
      </div>
      {whole && <p className={`${styles.quiet} ${styles.hint}`}>Also what you save from it later</p>}
      {notes.length > 6 && (
        <label className={styles.find}>
          <Search size={17} aria-hidden="true" />
          <input type="search" data-composite-input="" aria-label="Search notes" placeholder="Search notes" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      )}
      <div className={styles.targets}>
        {!q && (
          <button type="button" className={styles.row} onClick={() => onMove(null, whole)}>
            <Plus size={18} aria-hidden="true" />
            <span>New note</span>
          </button>
        )}
        {grouped.map(([notebookName, list]) => (
          <div key={notebookName}>
            <h3>{notebookName}</h3>
            {list.map((note) => (
              <button key={note.id} type="button" className={styles.row} onClick={() => onMove(note.id, whole)}>
                {note.title}
              </button>
            ))}
          </div>
        ))}
        {q && !shown.length && <p className={`${styles.quiet} ${styles.emptyFind}`}>No note with that name.</p>}
      </div>
    </div>
  );
}

function LessonList({ items, place, tools, canTakePicture, onClose, onGoTo, onDrop, onSettings, connected }: TrayProps & { onSettings: () => void }) {
  const sheetRef = useRef<HTMLElement>(null);
  const dragStart = useRef<number | null>(null);

  const notes = [...new Map(items.map((item) => [item.noteId, item])).values()];
  const grouped = useMemo(() => {
    const map = new Map<string, { title: string; list: KeptItem[] }>();
    for (const item of items) {
      const key = item.meta.chunkId;
      const entry = map.get(key) ?? { title: item.meta.chunkTitle || 'From this lesson', list: [] };
      entry.list.push(item);
      map.set(key, entry);
    }
    return [...map.values()];
  }, [items]);
  const showHeads = grouped.length > 1;

  const drop = (distance: number | null) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transform = distance ? `translateY(${Math.max(0, distance)}px)` : '';
    el.style.transition = distance ? 'none' : '';
  };

  return (
    <section ref={sheetRef} className={`${styles.card} ${styles.saved}`} aria-label="Saved from this lesson">
      <header
        onPointerDown={(event) => {
          if ((event.target as Element).closest('button')) return;
          // Next to the phone player it is a panel, not a sheet to pull down.
          if (!matchMedia('(max-width: 767px)').matches || event.currentTarget.closest('[data-player-frame]')) return;
          dragStart.current = event.clientY;
          try { event.currentTarget.setPointerCapture?.(event.pointerId); } catch { /* released */ }
        }}
        onPointerMove={(event) => { if (dragStart.current !== null) drop(event.clientY - dragStart.current); }}
        onPointerUp={(event) => {
          if (dragStart.current === null) return;
          const dist = event.clientY - dragStart.current;
          dragStart.current = null;
          if (dist > 80) onClose();
          else drop(null);
        }}
        onPointerCancel={() => { dragStart.current = null; drop(null); }}
      >
        <h2 className={styles.serif}>{place()?.lessonTitle ?? 'This lesson'}</h2>
        <button type="button" className={styles.round} aria-label="How notes are sorted" title="How notes are sorted" onClick={onSettings}>
          <Settings2 size={18} />
        </button>
        <button type="button" className={styles.round} aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
      </header>

      {items.length === 0 ? (
        <div className={styles.start}>
          <p>Nothing saved from this lesson yet.</p>
          {canTakePicture && (
            <button type="button" onClick={() => { onClose(); tools.picture(); }}>
              <Camera size={19} aria-hidden="true" />
              <span>Save a picture</span>
              <kbd>S</kbd>
            </button>
          )}
          <button type="button" onClick={tools.write}>
            <Pencil size={19} aria-hidden="true" />
            <span>Write a note</span>
            <kbd>N</kbd>
          </button>
          <button type="button" onClick={tools.record}>
            <Mic size={19} aria-hidden="true" />
            <span>Record a voice note</span>
            <kbd>V</kbd>
          </button>
          <button type="button" onClick={tools.bookmark}>
            <Bookmark size={19} aria-hidden="true" />
            <span>Bookmark</span>
            <kbd>B</kbd>
          </button>
        </div>
      ) : (
        <div className={styles.kept}>
          {grouped.map((group) => (
            <div key={group.title}>
              {showHeads && <h3>{group.title}</h3>}
              <ul>
                {group.list.map((item) => {
                  const time = item.meta.second !== undefined ? clock(item.meta.second) : '—';
                  const hasSound = Boolean(item.sound);
                  return (
                    <li key={item.id} className={hasSound ? styles.voiceRow : undefined}>
                      {hasSound ? (
                        <>
                          <button type="button" className={styles.timeBtn} onClick={() => onGoTo(item.meta.chunkId, item.meta.second)} aria-label={`Go to ${time}`}>
                            <time>{time}</time>
                          </button>
                          <div className={styles.itemBody}>
                            <PlaySound src={item.sound!} seconds={item.meta.length} />
                          </div>
                        </>
                      ) : (
                        <button type="button" className={styles.goToBtn} onClick={() => onGoTo(item.meta.chunkId, item.meta.second)}>
                          <time>{time}</time>
                          <div className={styles.itemBody}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- stored on this device */}
                            {item.meta.kind === 'picture' && item.picture && <img src={item.picture} alt="Picture from the lesson" />}
                            {item.meta.words && (
                              <p className={item.meta.kind === 'quote' ? styles.quote : undefined}>
                                {item.meta.words}
                              </p>
                            )}
                            {item.meta.kind === 'moment' && !item.meta.words && (
                              <div className={styles.marked}>
                                <Bookmark size={16} fill="currentColor" aria-hidden="true" />
                                Bookmark
                              </div>
                            )}
                          </div>
                        </button>
                      )}
                      <button type="button" className={`${styles.round} ${styles.bin}`} aria-label="Delete" title="Delete" onClick={() => onDrop(item)}>
                        <Trash2 size={16} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {notes.length > 0 && (
        <div className={styles.listFoot}>
          {notes.map((note) => (
            <a key={note.noteId} className={`${styles.pill} ${styles.soft} ${styles.openBtn}`} href={`/notes?note=${encodeURIComponent(note.noteId)}`} target="_blank" rel="noreferrer">
              Open {notes.length > 1 ? `“${note.noteTitle}”` : 'in Notes'}
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          ))}
          {connected === false && (
            <p className={`${styles.quiet} ${styles.localHint}`}>
              Only on this device. <a href="/notes" target="_blank" rel="noreferrer">Connect GitHub in Notes</a>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function PlaySound({ src, seconds }: { src: string; seconds?: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const el = audio.current;
      if (el && el.duration > 0 && Number.isFinite(el.duration)) {
        setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  return (
    <>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setProgress(0); }}
      />
      <button
        type="button"
        className={styles.sound}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        onClick={() => (playing ? audio.current?.pause() : void audio.current?.play().catch(() => undefined))}
      >
        <b>{playing ? <Pause size={14} fill="currentColor" strokeWidth={0} /> : <Play size={14} fill="currentColor" strokeWidth={0} />}</b>
        <span className={styles.track} aria-hidden="true">
          <span className={styles.fill} style={{ width: `${progress}%` }} />
        </span>
        <span className={styles.quiet}>{seconds ? clock(seconds) : '0:00'}</span>
      </button>
    </>
  );
}
