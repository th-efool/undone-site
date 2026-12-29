'use client';

import { useState } from 'react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { LIMITS, type DraftLesson, type DraftPiece, type LessonKind, type Outline } from '@/src/modules/cohort/shared/manage';
import { VIDEO_ADDRESS, type AddOp, type LessonOp } from '@/src/modules/cohort/shared/lessons';
import { plural } from '@/src/modules/cohort/shared/page';
import { Waiting } from './parts';
import { useArea } from './useManage';
import styles from './Manage.module.css';

/** 90, 1:30 and 1:02:30 are all times. */
export const secondsOf = (text: string): number | null => {
  if (!/^\d+(:\d{1,2}){0,2}$/.test(text.trim())) return null;
  return text.trim().split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
};
interface StudioDraft { workspaceId: string; title: string; updatedAt: string; lessons: { id: string; title: string; minutes: number; video: boolean }[] }

export function NameSheet({ title, value, onSave, onClose }: { title: string; value: string; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(value);
  return (
    <PaperSheet title={title} size="medium" onClose={onClose} onSubmit={() => { if (name.trim()) onSave(name.trim()); }} footer={<button type="submit" className={paper.main} disabled={!name.trim()}>Save</button>}>
      <label className={styles.field}><span>Name</span><input value={name} maxLength={LIMITS.lessonTitle} onChange={(event) => setName(event.target.value)} /></label>
    </PaperSheet>
  );
}

const TITLES: Record<AddOp['do'], string> = { 'add-reading': 'Something to read', 'add-video': 'A YouTube video', 'add-from-studio': 'From one of my drafts' };
/** A new lesson, into the draft. */
export function AddSheet({ how, seasonId, address = '', seasons, onAdd, onClose }: { how: AddOp['do']; seasonId: string; /** Of a video that was pasted. */ address?: string; seasons: Outline; onAdd: (op: AddOp) => Promise<boolean>; onClose: () => void }) {
  const [season, setSeason] = useState(seasonId);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState(address);
  const [from, setFrom] = useState('0:00');
  const [to, setTo] = useState('');
  const [draft, setDraft] = useState<StudioDraft | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const studio = useArea<{ drafts: StudioDraft[] }>('studio', { enabled: how === 'add-from-studio' });
  const video = VIDEO_ADDRESS.exec(url.trim())?.[1];

  const make = (): AddOp | string => {
    if (how === 'add-from-studio') return draft && picked.length ? { do: how, workspaceId: draft.workspaceId, seasonId: season, lessonIds: picked } : 'Pick at least one lesson.';
    if (!title.trim()) return 'Give it a title.';
    if (how === 'add-reading') return text.trim().length < 40 ? 'Write a little more: at least 40 letters.' : { do: how, seasonId: season, title: title.trim(), text: text.trim() };
    const [start, end] = [secondsOf(from || '0'), secondsOf(to)];
    if (!video) return 'Paste the address of a YouTube video.';
    if (start === null || end === null) return 'Write times like 1:30.';
    if (end <= start) return 'It has to end after it begins.';
    return { do: how, seasonId: season, title: title.trim(), url: url.trim(), start, end, ...(text.trim() && { about: text.trim() }) };
  };
  const add = async () => {
    const op = make();
    if (typeof op === 'string') { setProblem(op); return; }
    setBusy(true);
    if (await onAdd(op)) onClose(); else setBusy(false);
  };

  return (
    <PaperSheet title={TITLES[how]} onClose={onClose} onSubmit={() => void add()} keep={!!(title || text || url)} footer={(how !== 'add-from-studio' || draft) && <><p className={styles.problem} role="alert">{problem}</p><button type="submit" className={paper.main} disabled={busy}>{busy ? 'Adding…' : picked.length > 1 ? `Add ${picked.length} lessons` : 'Add to the draft'}</button></>}>
      {how === 'add-video' && (
        <>
          <label className={styles.field}><span>Address of the video</span><input type="url" inputMode="url" value={url} placeholder="https://www.youtube.com/watch?v=" onChange={(event) => { setUrl(event.target.value); setProblem(''); }} /></label>
          {/* eslint-disable-next-line @next/next/no-img-element -- YouTube's own still */}
          {video && <img className={styles.bigstill} src={`https://i.ytimg.com/vi/${video}/mqdefault.jpg`} alt="" referrerPolicy="no-referrer" />}
          <div className={styles.half}>
            <label className={styles.field}><span>From</span><input value={from} inputMode="text" placeholder="0:00" onChange={(event) => { setFrom(event.target.value); setProblem(''); }} /></label>
            <label className={styles.field}><span>To</span><input value={to} inputMode="text" placeholder="4:30" onChange={(event) => { setTo(event.target.value); setProblem(''); }} /></label>
          </div>
        </>
      )}
      {how !== 'add-from-studio' && <label className={styles.field}><span>Title</span><input value={title} maxLength={LIMITS.lessonTitle} onChange={(event) => { setTitle(event.target.value); setProblem(''); }} /></label>}
      {how !== 'add-from-studio' && <label className={styles.field}><span>{how === 'add-reading' ? 'Text' : 'What is said in it'}<small>{how === 'add-reading' ? 'Markdown works. Long texts are cut into pieces of a few minutes' : 'Only for the feed, so it knows when to show it. You can leave it out'}</small></span><textarea rows={how === 'add-reading' ? 12 : 4} value={text} maxLength={LIMITS.reading} onChange={(event) => { setText(event.target.value); setProblem(''); }} /></label>}
      {how === 'add-from-studio' && (!studio.data ? <Waiting of={studio} /> : !studio.data.drafts.length ? <p className={paper.quiet}>You have no drafts with lessons in them. Make one under “New cohort”.</p>
        : !draft ? <ul className={styles.options}>{studio.data.drafts.map((one) => <li key={one.workspaceId}><button type="button" onClick={() => setDraft(one)}><b>{one.title}</b><small>{plural(one.lessons.length, 'lesson')}</small></button></li>)}</ul>
        : <fieldset className={styles.checks}><legend>{draft.title}</legend>{draft.lessons.map((lesson) => <label key={lesson.id}><input type="checkbox" checked={picked.includes(lesson.id)} onChange={(event) => { setProblem(''); setPicked(event.target.checked ? draft.lessons.map((one) => one.id).filter((id) => id === lesson.id || picked.includes(id)) : picked.filter((id) => id !== lesson.id)); }} /><span>{lesson.title}<small>{lesson.video ? 'Video' : 'Reading'}, {lesson.minutes} min</small></span></label>)}</fieldset>)}
      {seasons.length > 1 && (how !== 'add-from-studio' || draft) && <label className={styles.field}><span>Season</span><select value={season} onChange={(event) => setSeason(event.target.value)}>{seasons.map((one) => <option key={one.id} value={one.id}>{one.title}</option>)}</select></label>}
    </PaperSheet>
  );
}

interface LessonPage { id: string; title: string; description: string; kind: LessonKind; videoId: string | null; pieces: DraftPiece[] }
/** Title, description and the pieces of one lesson. Saving puts it into the draft. */
export function EditSheet({ lesson, onSave, onClose }: { lesson: DraftLesson; onSave: (steps: LessonOp[]) => Promise<boolean>; onClose: () => void }) {
  const page = useArea<LessonPage>('lesson', { query: { lesson: lesson.id } });
  return page.data ? <EditForm key={lesson.id} page={page.data} onSave={onSave} onClose={onClose} /> : <PaperSheet title="Edit lesson" onClose={onClose}><Waiting of={page} /></PaperSheet>;
}
function EditForm({ page, onSave, onClose }: { page: LessonPage; onSave: (steps: LessonOp[]) => Promise<boolean>; onClose: () => void }) {
  const [was] = useState(page);
  const [title, setTitle] = useState(page.title);
  const [description, setDescription] = useState(page.description);
  const [pieces, setPieces] = useState(page.pieces);
  const [busy, setBusy] = useState(false);
  const steps: LessonOp[] = [
    ...(title.trim() !== was.title || description.trim() !== was.description ? [{ do: 'edit-lesson' as const, lessonId: was.id, title: title.trim(), description: description.trim() }] : []),
    ...pieces.flatMap((piece, index): LessonOp[] => {
      const old = was.pieces[index];
      const [name, text] = [piece.title.trim(), piece.text?.trim()];
      return name === old.title && text === old.text?.trim() ? [] : [{ do: 'edit-piece', lessonId: was.id, pieceId: piece.id, ...(name !== old.title && { title: name }), ...(text !== old.text?.trim() && { text }) }];
    }),
  ];
  const whole = title.trim() && pieces.every((piece) => piece.title.trim() && (was.kind === 'VIDEO' || piece.text === undefined || piece.text.trim()));
  const set = (index: number, change: Partial<DraftPiece>) => setPieces(pieces.map((piece, at) => (at === index ? { ...piece, ...change } : piece)));
  const save = async () => { if (!steps.length) { onClose(); return; } setBusy(true); if (await onSave(steps)) onClose(); else setBusy(false); };
  return (
    <PaperSheet title="Edit lesson" onClose={onClose} onSubmit={() => { if (whole && !busy) void save(); }} keep={steps.length > 0} footer={<button type="submit" className={paper.main} disabled={!whole || busy}>{busy ? 'Saving…' : 'Save to the draft'}</button>}>
      <label className={styles.field}><span>Title</span><input value={title} maxLength={LIMITS.lessonTitle} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className={styles.field}><span>Description</span><textarea rows={2} value={description} maxLength={LIMITS.lessonDescription} onChange={(event) => setDescription(event.target.value)} /></label>
      <div className={styles.pieces}>
        <h3>{plural(pieces.length, 'piece')}</h3>
        {pieces.map((piece, index) => (
          <fieldset key={piece.id}>
            <legend>Piece {index + 1}<small>{piece.minutes} min</small></legend>
            <input aria-label={`Title of piece ${index + 1}`} value={piece.title} maxLength={LIMITS.lessonTitle} onChange={(event) => set(index, { title: event.target.value })} />
            {was.kind !== 'VIDEO' && piece.text !== undefined && <textarea aria-label={`Text of piece ${index + 1}`} rows={6} value={piece.text} maxLength={LIMITS.reading} onChange={(event) => set(index, { text: event.target.value })} />}
          </fieldset>
        ))}
      </div>
    </PaperSheet>
  );
}
