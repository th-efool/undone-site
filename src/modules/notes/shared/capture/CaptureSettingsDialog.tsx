'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Undo } from '../../client/capture/store';
import { notebookTone } from '../../client/notes/notes.utils';
import type { NotebookRecord } from '../personal-workspace/contracts';
import { insert, type El } from './arrange';
import { pageLook } from '../../client/notes/pageLook';
import { buildBlock } from './blocks';
import { clock, DEFAULT_SETTINGS, type CaptureKind, type CaptureMeta, type CaptureSettings } from './contracts';
import { CUSTOM_LOOK, ignoresGroupOrder, lookIndex, lookOf, NAMED_LOOKS } from './looks';
import { noteKey, noteTitle } from './resolvePlace';
import styles from './CaptureSettingsDialog.module.css';

type Choices<K extends keyof CaptureSettings> = readonly (readonly [CaptureSettings[K], string])[];
const NOTE_FOR: Choices<'noteFor'> = [['lesson', 'Each lesson'], ['season', 'Each season'], ['cohort', 'The whole cohort'], ['day', 'Each day']];
const GROUP_BY: Choices<'groupBy'> = [['piece', 'Parts of a lesson'], ['lesson', 'Lessons'], ['season', 'Seasons'], ['day', 'Days'], ['kind', 'Kinds'], ['none', 'None']];
const GROUP_ORDER: Choices<'groupOrder'> = [['course', 'As in the cohort'], ['watched', 'As I watched']];
const ITEM_ORDER: Choices<'itemOrder'> = [['video', 'Time in the video'], ['saved', 'When I saved it'], ['newest', 'Newest first']];
const DIRECTION: Choices<'direction'> = [['across', 'Side by side'], ['down', 'One long page']];

function SelectRow<K extends keyof CaptureSettings>({ label, name, choices, settings, onChange }: {
  label: string; name: K; choices: Choices<K>; settings: CaptureSettings; onChange: (next: CaptureSettings) => void;
}) {
  return (
    <label>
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
  const [look] = useState(() => pageLook());
  const radioRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const ownRef = useRef<HTMLDivElement>(null);
  const [book, setBook] = useState<NotebookRecord | null>(null);
  const [others, setOthers] = useState<NotebookRecord[]>([]);
  const [settings, setSettings] = useState<CaptureSettings>(DEFAULT_SETTINGS);
  const [choice, setChoice] = useState<number>(() => lookIndex(DEFAULT_SETTINGS));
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
      const loaded = found.capture?.settings ?? DEFAULT_SETTINGS;
      setBook(found);
      setSettings(loaded);
      setChoice(lookIndex(loaded));
      setForNew(Boolean(found.capture?.forNew));
      setOthers(all.filter(({ id }) => id !== found.id));
    })().catch(() => failed.current('The settings could not be opened.'));
  }, [userId, notebookId, cohortId, cohortTitle]);

  const selectLook = (index: number) => {
    setChoice(index);
    if (index < NAMED_LOOKS.length) {
      setSettings(NAMED_LOOKS[index].settings);
    } else {
      requestAnimationFrame(() => ownRef.current?.scrollIntoView({ block: 'nearest' }));
    }
  };

  const onRadioKeyDown = (index: number, event: KeyboardEvent) => {
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1
      : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const total = NAMED_LOOKS.length + 1;
    const next = (index + step + total) % total;
    selectLook(next);
    radioRefs.current[next]?.focus();
  };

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

  const options = [...NAMED_LOOKS, CUSTOM_LOOK];
  const hideOrder = ignoresGroupOrder(settings.groupBy);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      style={look}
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
      <div className={styles.shell}>
        <PreviewStage
          settings={settings}
          book={book}
          fallbackTitle={cohortTitle ?? 'Astronomy'}
        />

        <form className={styles.choose} onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <h2 id="capture-settings-title" className={styles.title}>How notes are <em>sorted</em></h2>

          <div className={styles.scroll}>
            <div role="radiogroup" aria-labelledby="capture-settings-title">
              {options.map((item, index) => {
                const active = choice === index;
                return (
                  <button
                    key={item.name}
                    ref={(el) => { radioRefs.current[index] = el; }}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    tabIndex={active ? 0 : -1}
                    className={styles.look}
                    onClick={() => selectLook(index)}
                    onKeyDown={(event) => onRadioKeyDown(index, event)}
                  >
                    <i aria-hidden="true" />
                    <span>
                      {item.name}
                      <small>{item.hint}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            {choice === NAMED_LOOKS.length && (
              <div ref={ownRef} className={styles.own}>
                <SelectRow label="New note for" name="noteFor" choices={NOTE_FOR} settings={settings} onChange={setSettings} />
                <SelectRow label="Headings" name="groupBy" choices={GROUP_BY} settings={settings} onChange={setSettings} />
                {!hideOrder && (
                  <SelectRow label="Order of headings" name="groupOrder" choices={GROUP_ORDER} settings={settings} onChange={setSettings} />
                )}
                <SelectRow label={settings.groupBy === 'none' ? 'Order' : 'Under a heading'} name="itemOrder" choices={ITEM_ORDER} settings={settings} onChange={setSettings} />
                <SelectRow label="Layout" name="direction" choices={DIRECTION} settings={settings} onChange={setSettings} />
              </div>
            )}
          </div>

          <div className={styles.also}>
            {others.length > 0 && (book?.capture?.cohorts ?? []).map((one) => (
              <div key={one.id} className={styles.keepRow}>
                <label>
                  <span>Keep “{one.title}” in</span>
                  <select value={keepIn[one.id] ?? book!.id} onChange={(event) => setKeepIn({ ...keepIn, [one.id]: event.target.value })}>
                    <option value={book!.id}>{book!.title}</option>
                    {others.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
                  </select>
                </label>
              </div>
            ))}

            <label className={styles.switch}>
              <span>Sort the notes I already have too</span>
              <input type="checkbox" checked={rearrange} onChange={(event) => setRearrange(event.target.checked)} />
              <i aria-hidden="true" />
            </label>
            <label className={styles.switch}>
              <span>Do the same for new cohorts</span>
              <input type="checkbox" checked={forNew} onChange={(event) => setForNew(event.target.checked)} />
              <i aria-hidden="true" />
            </label>
          </div>

          <div className={styles.foot}>
            <button type="button" className={`${styles.pill} ${styles.bare}`} onClick={onClose}>Cancel</button>
            <button type="submit" className={`${styles.pill} ${styles.main}`} disabled={!book || saving}>{saving ? 'Saving' : 'Save'}</button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

interface SampleItem {
  id: string;
  lessonOrder: number;
  lessonTitle: string;
  chunkId: string;
  chunkTitle: string;
  second: number;
  kind: CaptureKind;
  day: number;
  picture?: string;
  text?: string;
  seconds?: number;
}

const SAMPLE_ITEMS: readonly SampleItem[] = [
  { id: 'k1', lessonOrder: 2, lessonTitle: 'The dark sky', chunkId: 'c2', chunkTitle: 'Why it is dark', second: 50, kind: 'picture', day: 21, picture: '/images/landing/day/clip-dark.webp' },
  { id: 'k2', lessonOrder: 2, lessonTitle: 'The dark sky', chunkId: 'c2', chunkTitle: 'Why it is dark', second: 96, kind: 'text', day: 21, text: 'Why is the night dark?' },
  { id: 'k3', lessonOrder: 1, lessonTitle: 'Black holes', chunkId: 'c1', chunkTitle: 'What they are', second: 200, kind: 'voice', day: 21, seconds: 14 },
  { id: 'k4', lessonOrder: 1, lessonTitle: 'Black holes', chunkId: 'c1', chunkTitle: 'What they are', second: 42, kind: 'picture', day: 22, picture: '/images/landing/day/clip-blackhole.webp' },
  { id: 'k5', lessonOrder: 1, lessonTitle: 'Black holes', chunkId: 'c1', chunkTitle: 'What they are', second: 135, kind: 'text', day: 22, text: 'Heavy things bend light.' },
  { id: 'k6', lessonOrder: 2, lessonTitle: 'The dark sky', chunkId: 'c2', chunkTitle: 'Why it is dark', second: 280, kind: 'voice', day: 22, seconds: 18 },
];

const WAVE_BARS = Array.from({ length: 38 }, (_, i) => `${16 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) * 84}%`);

const PAD_X = 32;
const PAD_TOP = 92;
const PAD_BOTTOM = 28;
const SHEET_GAP = 28;
const PIECE_W = 400;
const PIC_H = 265;
const TEXT_H = 74;
const VOICE_H = 98;

function PreviewStage({ settings, book, fallbackTitle }: {
  settings: CaptureSettings;
  book: NotebookRecord | null;
  fallbackTitle: string;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 580, h: 618 });
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const raf = requestAnimationFrame(() => setReady(true));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const cohortName = book?.title || fallbackTitle;
  const layout = useMemo(() => {
    const made = new Map<string, { sort: number | string; title: string; elements: El[] }>();
    SAMPLE_ITEMS.forEach((sample, index) => {
      const at = `2026-12-${sample.day}T10:0${index}:00.000Z`;
      const meta: CaptureMeta = {
        id: sample.id,
        kind: sample.kind,
        at,
        day: at.slice(0, 10),
        cohortId: 'preview',
        cohortTitle: cohortName,
        seasonOrder: 1,
        seasonTitle: 'Season 1',
        lessonId: `l${sample.lessonOrder}`,
        lessonTitle: sample.lessonTitle,
        lessonOrder: sample.lessonOrder,
        chunkId: sample.chunkId,
        chunkTitle: sample.chunkTitle,
        chunkOrder: sample.lessonOrder,
        second: sample.second,
        ...(sample.text ? { words: sample.text } : {}),
        ...(sample.seconds ? { length: sample.seconds } : {}),
      };
      const key = noteKey(meta, settings.noteFor);
      const sort = settings.noteFor === 'lesson' ? meta.lessonOrder
        : settings.noteFor === 'day' ? meta.day
          : 0;
      const note = made.get(key) ?? {
        sort,
        title: noteTitle(meta, settings.noteFor).replace(/^1\.\d /, ''),
        elements: [],
      };
      const file = { dataUrl: '', mimeType: sample.kind === 'voice' ? 'audio/webm' : 'image/webp', width: 16, height: 9, seconds: sample.seconds };
      const block = buildBlock(
        { place: meta, kind: sample.kind, ...(sample.kind === 'text' ? { text: sample.text } : { file }) },
        meta,
        settings,
        '',
      );
      note.elements = insert(note.elements, block, settings);
      made.set(key, note);
    });

    const ordered = [...made.entries()].sort(([, a], [, b]) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
    const sheets: { key: string; title: string; x: number; y: number; w: number; h: number }[] = [];
    const heads: { key: string; text: string; x: number; y: number }[] = [];
    const pieces: Record<string, { x: number; y: number; time: string }> = {};

    let cursorX = 0;
    let maxH = 0;
    for (const [noteKeyId, note] of ordered) {
      const els = note.elements.filter((el) => !el.isDeleted);
      const captureEls = els.filter((el) => el.customData?.capture);
      const headEls = els.filter((el) => el.customData?.captureHead);

      const colXs = [...new Set([...captureEls, ...headEls].map((el) => Math.round(el.x)))].sort((a, b) => a - b);
      const colShift = new Map<number, number>();
      let gx = PAD_X;
      for (const cx of colXs) {
        colShift.set(cx, gx);
        const colVoiceOnly = captureEls.filter((el) => Math.round(el.x) === cx).every((el) => (el.customData?.capture as CaptureMeta).kind === 'voice');
        gx += (colVoiceOnly ? 320 : PIECE_W) + 44;
      }

      const placedHeads = new Set<string>();
      const capturesById = new Map<string, { meta: CaptureMeta; x: number; y: number }>();
      for (const el of captureEls) {
        const meta = el.customData!.capture as CaptureMeta;
        const existing = capturesById.get(meta.id);
        if (!existing || el.y < existing.y) {
          capturesById.set(meta.id, { meta, x: Math.round(el.x), y: el.y });
        }
      }

      type Entry = { kind: 'head'; key: string; text: string; x: number; y: number } | { kind: 'piece'; id: string; meta: CaptureMeta; x: number; y: number };
      const byCol = new Map<number, Entry[]>();
      for (const h of headEls) {
        const cx = Math.round(h.x);
        const list = byCol.get(cx) ?? [];
        list.push({ kind: 'head', key: `${noteKeyId}:${(h.customData!.captureHead as { key: string }).key}`, text: h.text ?? '', x: cx, y: h.y });
        byCol.set(cx, list);
      }
      for (const [id, c] of capturesById) {
        const list = byCol.get(c.x) ?? [];
        list.push({ kind: 'piece', id, meta: c.meta, x: c.x, y: c.y });
        byCol.set(c.x, list);
      }

      let noteRight = PAD_X + PIECE_W + PAD_X;
      let noteBottom = PAD_TOP;
      for (const [cx, entries] of byCol) {
        entries.sort((a, b) => a.y - b.y);
        const px = cursorX + (colShift.get(cx) ?? PAD_X);
        let py = PAD_TOP;
        let prevKind: 'head' | 'piece' | null = null;
        for (const entry of entries) {
          if (entry.kind === 'head') {
            if (prevKind === 'piece') py += 16;
            if (!placedHeads.has(entry.key)) {
              placedHeads.add(entry.key);
              heads.push({ key: entry.key, text: entry.text, x: px, y: py });
            }
            py += 46;
            prevKind = 'head';
          } else {
            pieces[entry.id] = { x: px, y: py, time: clock(entry.meta.second ?? 0) };
            const h = entry.meta.kind === 'picture' ? PIC_H : entry.meta.kind === 'text' ? TEXT_H : VOICE_H;
            py += h + 28;
            prevKind = 'piece';
          }
        }
        const colW = entryColWidth(entries);
        noteRight = Math.max(noteRight, (colShift.get(cx) ?? PAD_X) + colW + PAD_X);
        noteBottom = Math.max(noteBottom, py - 28 + PAD_BOTTOM);
      }

      sheets.push({ key: noteKeyId, title: note.title, x: cursorX, y: 0, w: noteRight, h: noteBottom });
      cursorX += noteRight + SHEET_GAP;
      maxH = Math.max(maxH, noteBottom);
    }

    return { sheets, heads, pieces, w: Math.max(1, cursorX - SHEET_GAP), h: Math.max(1, maxH) };
  }, [settings, cohortName]);

  const availW = Math.max(120, size.w - 48);
  const availH = Math.max(120, size.h - 84);
  const scale = Math.min(availW / layout.w, 0.6);
  const long = layout.h * scale > availH;
  const tx = 24 + (availW - layout.w * scale) / 2;
  const ty = 60 + (long ? 0 : (availH - layout.h * scale) / 2);

  return (
    <div
      ref={stageRef}
      className={styles.stage}
      role="img"
      aria-label={`Preview of notes sorted as: ${lookOf(settings)}`}
      data-long={long ? '' : undefined}
      data-ready={ready ? '' : undefined}
    >
      <div aria-hidden="true" className={styles.stageInner}>
        {book && (
          <div className={styles.name}>
            <i style={{ background: notebookTone(book.color) }} />
            <span>{book.title}</span>
          </div>
        )}
        <div
          className={styles.world}
          style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})` }}
        >
          {layout.sheets.map((sheet) => (
            <div
              key={sheet.key}
              className={styles.sheet}
              style={{ transform: `translate(${sheet.x}px, ${sheet.y}px)`, width: sheet.w, height: sheet.h }}
            >
              <b>{sheet.title}</b>
            </div>
          ))}
          {SAMPLE_ITEMS.map((item) => {
            const pos = layout.pieces[item.id] ?? { x: 0, y: 0, time: '0:00' };
            return (
              <div
                key={item.id}
                className={styles.piece}
                style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
              >
                {item.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- static preview image
                  <img src={item.picture} alt="" />
                ) : item.text ? (
                  <p>{item.text}</p>
                ) : (
                  <div className={styles.voice}>
                    <span className={styles.wave}>
                      {WAVE_BARS.map((height, idx) => <i key={idx} style={{ height }} />)}
                    </span>
                  </div>
                )}
                <small>{pos.time}</small>
              </div>
            );
          })}
          {layout.heads.map((head) => (
            <div
              key={head.key}
              className={styles.head}
              style={{ transform: `translate(${head.x}px, ${head.y}px)` }}
            >
              {head.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function entryColWidth(entries: { kind: string; meta?: CaptureMeta }[]): number {
  const pieces = entries.filter((e) => e.kind === 'piece');
  if (pieces.length > 0 && pieces.every((e) => e.meta?.kind === 'voice')) return 320;
  return PIECE_W;
}
