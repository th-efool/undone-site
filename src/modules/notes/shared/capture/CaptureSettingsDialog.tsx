'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Undo } from '../../client/capture/store';
import type { NotebookRecord } from '../personal-workspace/contracts';
import { insert, type El } from './arrange';
import { buildBlock } from './blocks';
import { DEFAULT_SETTINGS, type CaptureKind, type CaptureMeta, type CaptureSettings } from './contracts';
import { noteKey, noteTitle } from './resolvePlace';
import styles from './CaptureSettingsDialog.module.css';

type Choices<K extends keyof CaptureSettings> = readonly (readonly [CaptureSettings[K], string])[];
const NOTE_FOR: Choices<'noteFor'> = [['lesson', 'Each lesson'], ['season', 'Each season'], ['cohort', 'The whole cohort'], ['day', 'Each day']];
const GROUP_BY: Choices<'groupBy'> = [['piece', 'Parts of a lesson'], ['lesson', 'Lessons'], ['season', 'Seasons'], ['day', 'Days'], ['kind', 'Pictures, written, voice'], ['none', 'No headings']];
const GROUP_ORDER: Choices<'groupOrder'> = [['course', 'Place in the cohort'], ['watched', 'When I watched it']];
const ITEM_ORDER: Choices<'itemOrder'> = [['video', 'Time in the video'], ['saved', 'When I saved it'], ['newest', 'Newest first']];
const DIRECTION: Choices<'direction'> = [['across', 'Side by side'], ['down', 'One long page']];

function Row<K extends keyof CaptureSettings>({ label, name, choices, settings, onChange }: {
  label: string; name: K; choices: Choices<K>; settings: CaptureSettings; onChange: (next: CaptureSettings) => void;
}) {
  return (
    <label className={styles.row}>
      <span>{label}</span>
      <select value={settings[name]} onChange={(event) => onChange({ ...settings, [name]: event.target.value as CaptureSettings[K] })}>
        {choices.map(([value, words]) => <option key={value} value={value}>{words}</option>)}
      </select>
    </label>
  );
}

interface Props {
  userId: string;
  /** Which notebook: by id in Notes, by its cohort in the player, where it may not exist yet. */
  notebookId?: string;
  cohort?: { id: string; title: string };
  onSaved: (undo: Undo) => void;
  onFailed: (text: string) => void;
  onClose: () => void;
}

export function CaptureSettingsDialog({ userId, notebookId, cohort, onSaved, onFailed, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [book, setBook] = useState<NotebookRecord | null>(null);
  const [others, setOthers] = useState<NotebookRecord[]>([]);
  const [settings, setSettings] = useState<CaptureSettings>(DEFAULT_SETTINGS);
  const [rearrange, setRearrange] = useState(true);
  const [forNew, setForNew] = useState(false);
  const [keepIn, setKeepIn] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const { id: cohortId, title: cohortTitle } = cohort ?? {};
  const failed = useRef(onFailed);
  useEffect(() => { failed.current = onFailed; });
  useEffect(() => {
    void (async () => {
      const { listNotebooks, notebookOf } = await import('../../client/capture/store');
      const all = await listNotebooks(userId);
      const found = cohortId ? await notebookOf(userId, { id: cohortId, title: cohortTitle ?? '' }) : all.find(({ id }) => id === notebookId);
      if (!found) throw new Error('No such notebook');
      setBook(found);
      setSettings(found.capture?.settings ?? DEFAULT_SETTINGS);
      setForNew(Boolean(found.capture?.forNew));
      setOthers(all.filter(({ id }) => id !== found.id));
    })().catch(() => failed.current('The settings could not be opened.'));
  }, [userId, notebookId, cohortId, cohortTitle]);

  const save = async () => {
    if (!book) return;
    setSaving(true);
    try {
      const { saveSettings } = await import('../../client/capture/store');
      onSaved(await saveSettings(userId, book, { settings, rearrange, forNew, keepIn }));
      onClose();
    } catch (error) {
      console.error('[capture] settings not saved', error);
      onFailed('These settings could not be saved.');
      setSaving(false);
    }
  };

  const row = { settings, onChange: setSettings };
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="capture-settings-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
      }}
    >
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <h2 id="capture-settings-title">How lessons are organised</h2>
        {book && <p className={styles.quiet}>For the notebook “{book.title}”</p>}

        <div className={styles.rows}>
          <Row label="Start a new note for" name="noteFor" choices={NOTE_FOR} {...row} />
          <Row label="Headings" name="groupBy" choices={GROUP_BY} {...row} />
          {settings.groupBy !== 'none' && settings.groupBy !== 'kind' && settings.groupBy !== 'day' && (
            <Row label="Order of headings" name="groupOrder" choices={GROUP_ORDER} {...row} />
          )}
          <Row label={settings.groupBy === 'none' ? 'Order' : 'Under a heading'} name="itemOrder" choices={ITEM_ORDER} {...row} />
          <Row label="Layout" name="direction" choices={DIRECTION} {...row} />
        </div>

        <Example settings={settings} />

        {others.length > 0 && (book?.capture?.cohorts ?? []).map((one) => (
          <label key={one.id} className={styles.row}>
            <span>Keep “{one.title}” in</span>
            <select value={keepIn[one.id] ?? book!.id} onChange={(event) => setKeepIn({ ...keepIn, [one.id]: event.target.value })}>
              <option value={book!.id}>{book!.title}</option>
              {others.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
        ))}

        <label className={styles.check}>
          <input type="checkbox" checked={rearrange} onChange={(event) => setRearrange(event.target.checked)} />
          Rearrange the notes I already have too
        </label>
        <label className={styles.check}>
          <input type="checkbox" checked={forNew} onChange={(event) => setForNew(event.target.checked)} />
          Start later cohorts this way
        </label>

        <div className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={onClose}>Cancel</button>
          <button type="submit" className={styles.save} disabled={!book || saving}>{saving ? 'Saving' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  );
}

/** Lesson 4 watched on Monday, 2 on Monday, 3 on Tuesday, then a second look at 4. */
const WATCHED: [lesson: number, second: number, kind: CaptureKind, day: number][] = [[4, 90, 'picture', 21], [2, 30, 'text', 21], [3, 60, 'picture', 22], [4, 20, 'text', 22]];

/** Drawn with the very rules the notes use, so it cannot promise something else. */
function Example({ settings }: { settings: CaptureSettings }) {
  const notes = useMemo(() => {
    const made = new Map<string, { title: string; elements: El[] }>();
    WATCHED.forEach(([lesson, second, kind, day], index) => {
      const at = `2026-12-${day}T10:0${index}:00.000Z`;
      const meta: CaptureMeta = {
        id: `x${index}`, kind, at, day: at.slice(0, 10), cohortId: 'x', cohortTitle: 'Your cohort', seasonOrder: 1, seasonTitle: 'Season 1',
        lessonId: `l${lesson}`, lessonTitle: `Lesson ${lesson}`, lessonOrder: lesson, chunkId: `p${lesson}`, chunkTitle: `Lesson ${lesson}`, chunkOrder: 1, second,
      };
      const key = noteKey(meta, settings.noteFor);
      const note = made.get(key) ?? { title: noteTitle(meta, settings.noteFor).replace(/^1\.\d /, ''), elements: [] };
      const file = { dataUrl: '', mimeType: 'image/webp', width: 16, height: 9 };
      const block = buildBlock({ place: meta, kind, ...(kind === 'picture' ? { file } : { text: 'Words you wrote while watching this lesson' }) }, meta, settings, '');
      note.elements = insert(note.elements, block, settings);
      made.set(key, note);
    });
    return [...made.values()];
  }, [settings]);
  return (
    <figure className={styles.example}>
      <figcaption>If you watch lesson 4, then 2, then 3, then 4 again:</figcaption>
      <div className={styles.notes}>
        {notes.map(({ title, elements }, index) => {
          const right = Math.max(...elements.map((el) => el.x + el.width));
          const bottom = Math.max(...elements.map((el) => el.y + el.height));
          return (
            <div key={index} className={styles.note} style={{ flexGrow: right }}>
              <span>{title}</span>
              <svg viewBox={`-20 -20 ${right + 40} ${bottom + 40}`} role="img" aria-label={`The note “${title}”`}>
                {elements.map((el) => {
                  if (el.customData?.captureHead) return <text key={el.id} x={el.x} y={el.y + 40} className={styles.head}>{el.text}</text>;
                  const meta = el.customData?.capture as CaptureMeta;
                  if (el.type === 'image') return (
                    <g key={el.id}>
                      <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={16} className={styles.picture} />
                      <text x={el.x + el.width / 2} y={el.y + el.height / 2 + 28} textAnchor="middle" className={styles.number}>{meta.lessonOrder}</text>
                    </g>
                  );
                  if (el.id.endsWith('-caption')) return null;
                  return (
                    <g key={el.id}>
                      <rect x={el.x} y={el.y + 4} width={el.width} height={14} rx={7} className={styles.line} />
                      <rect x={el.x} y={el.y + 32} width={el.width * 0.6} height={14} rx={7} className={styles.line} />
                    </g>
                  );
                })}
              </svg>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
