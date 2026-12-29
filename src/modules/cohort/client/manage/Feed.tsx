'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, KeyRound, Search, Star } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { DIMENSION_WORDS, DIMENSIONS, LIMITS, type PieceEdit, type PieceLine, type Scores, type ScoresPage } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { Empty, Pick, Top, Waiting } from './parts';
import { useArea, useChange } from './useManage';
import styles from './Manage.module.css';

type Shown = 'all' | 'changed' | 'unrated';
const idOf = (lessonId: string, pieceId: string) => `${lessonId}\n${pieceId}`;
/** The two or three scores that say most about a piece, in words. */
const traits = (scores: Scores) => DIMENSIONS.map((key) => ({ key, far: Math.abs(scores[key] - 0.5), high: scores[key] > 0.5 })).filter(({ far }) => far >= 0.2).sort((a, b) => b.far - a.far).slice(0, 3)
  .map(({ key, high }) => DIMENSION_WORDS[key][high ? 'high' : 'low']);

/** How the feed understands every piece, and the creator's own word on it. */
export function Feed() {
  const page = useArea<ScoresPage>('scores');
  const change = useChange();
  const [shown, setShown] = useState<Shown>('all');
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<{ lessonId: string; piece: PieceLine } | 'many' | null>(null);
  const loaded = !!page.data;
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (loaded && id) document.getElementById(`lesson-${id}`)?.scrollIntoView({ block: 'start' });
  }, [loaded]);
  const lessons = useMemo(() => {
    const word = q.trim().toLowerCase();
    return (page.data?.lessons ?? []).map((lesson) => ({
      ...lesson, pieces: lesson.pieces.filter((piece) => (shown === 'changed' ? !!piece.auto : shown === 'unrated' ? piece.rating === null : true) && (!word || `${lesson.title} ${piece.title}`.toLowerCase().includes(word))),
    })).filter((lesson) => lesson.pieces.length);
  }, [page.data, shown, q]);
  if (!page.data) return <><Top title="Feed" /><Waiting of={page} tall /></>;
  const { total, changed, canEdit } = page.data;
  const save = (edits: PieceEdit[], said: string) => change.mutate({ area: 'scores', body: { edits }, said }, { onSuccess: () => { setOpen(null); setPicking(false); setPicked([]); } });
  const chosen = () => picked.map((id) => { const [lessonId, pieceId] = id.split('\n'); return { lessonId, pieceId }; });

  return (
    <>
      <Top title="Feed" line="Undone guesses what kind of moment each piece is. That decides when the feed shows it, and to whom. Correct it where you know better.">
        {canEdit && total > 1 && <button type="button" className={styles.button} data-quiet aria-pressed={picking} onClick={() => { setPicking(!picking); setPicked([]); }}>{picking ? 'Stop selecting' : 'Select several'}</button>}
      </Top>
      {!total ? <Empty picture="night-telescope" title="Nothing to score yet" line="Add a lesson first, then every piece of it shows up here." /> : (
        <>
          <div className={styles.tools}>
            <Pick label="Show" on={shown} onPick={setShown} all={[{ key: 'all', name: 'All', count: total }, { key: 'changed', name: 'Corrected', count: changed }, { key: 'unrated', name: 'Not rated' }]} />
            {total > 8 && <label className={styles.search}><Search aria-hidden="true" /><input type="search" value={q} placeholder="Find a piece" aria-label="Find a piece" onChange={(event) => setQ(event.target.value)} /></label>}
          </div>
          {!lessons.length && <Empty title={shown === 'changed' && !q ? 'Everything is as Undone guessed it' : 'Nothing like that here'} />}
          {lessons.map((lesson) => {
            const all = lesson.pieces.map((piece) => idOf(lesson.id, piece.id));
            const shut = closed.includes(lesson.id);
            return (
              <section key={lesson.id} id={`lesson-${lesson.id}`} className={styles.scored}>
                <header>
                  {picking && <input type="checkbox" aria-label={`All of ${lesson.title}`} checked={all.every((id) => picked.includes(id))} onChange={(event) => setPicked(event.target.checked ? [...new Set([...picked, ...all])].slice(0, LIMITS.piecesPerCall) : picked.filter((id) => !all.includes(id)))} />}
                  <h2><button type="button" aria-expanded={!shut} onClick={() => setClosed(shut ? closed.filter((id) => id !== lesson.id) : [...closed, lesson.id])}><span>{lesson.title}<small>{lesson.season}{lesson.hidden && ', hidden'}</small></span><ChevronDown aria-hidden="true" /></button></h2>
                </header>
                {!shut && <ul>{lesson.pieces.map((piece) => {
                  const id = idOf(lesson.id, piece.id);
                  const row = <span className={styles.piece}><b>{piece.title}</b><span>{piece.key && <em data-gold><KeyRound aria-hidden="true" />Key idea</em>}{traits(piece.scores).map((word) => <em key={word}>{word}</em>)}{piece.auto && <em data-yours>Corrected</em>}</span></span>;
                  return (
                    <li key={piece.id}>
                      {picking
                        ? <label><input type="checkbox" checked={picked.includes(id)} disabled={!picked.includes(id) && picked.length >= LIMITS.piecesPerCall} onChange={(event) => setPicked(event.target.checked ? [...picked, id] : picked.filter((one) => one !== id))} />{row}<Rated rating={piece.rating} /></label>
                        : <button type="button" onClick={() => setOpen({ lessonId: lesson.id, piece })}>{row}<Rated rating={piece.rating} /></button>}
                    </li>
                  );
                })}</ul>}
              </section>
            );
          })}
        </>
      )}
      {picking && picked.length > 0 && <div className={styles.dock} role="status"><span>{plural(picked.length, 'piece')}</span><button type="button" onClick={() => setPicked([])}>None</button><button type="button" data-main onClick={() => setOpen('many')}>Change them</button></div>}
      {open === 'many' && <ManySheet count={picked.length} busy={change.isPending} onClose={() => setOpen(null)} onSave={(edit) => save(chosen().map((one) => ({ ...one, ...edit })), `${plural(picked.length, 'piece')} changed.`)} />}
      {open && open !== 'many' && <PieceSheet piece={open.piece} canEdit={canEdit} busy={change.isPending} onClose={() => setOpen(null)} onSave={(edit, said) => save([{ lessonId: open.lessonId, pieceId: open.piece.id, mark: open.piece.mark, ...edit }], said)} />}
    </>
  );
}

const Rated = ({ rating }: { rating: number | null }) => <span className={styles.rated} role="img" aria-label={rating ? `Rated ${rating} of 5` : 'Not rated'}>{[1, 2, 3, 4, 5].map((star) => <Star key={star} aria-hidden="true" data-on={(rating ?? 0) >= star - 0.25 || undefined} />)}</span>;

/** Five stars to press. Pressing the one that is on takes the rating away. */
function Stars({ value, onPick, disabled }: { value: number | null; onPick: (value: number | null) => void; disabled?: boolean }) {
  return <div className={styles.stars} role="group" aria-label="How good is it?">{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" disabled={disabled} aria-pressed={value === star} aria-label={`${star} of 5`} data-on={(value ?? 0) >= star - 0.25 || undefined} onClick={() => onPick(value === star ? null : star)}><Star aria-hidden="true" /></button>)}<span>{value ? '' : 'No rating'}</span></div>;
}

function PieceSheet({ piece, canEdit, busy, onSave, onClose }: { piece: PieceLine; canEdit: boolean; busy: boolean; onSave: (edit: Partial<PieceEdit>, said: string) => void; onClose: () => void }) {
  const [now, setNow] = useState({ scores: piece.scores, title: piece.title, summary: piece.summary ?? '', note: piece.note ?? '', rating: piece.rating, key: piece.key, inOrder: piece.inOrder });
  const set = (change: Partial<typeof now>) => setNow({ ...now, ...change });
  const moved = DIMENSIONS.filter((key) => Math.round(now.scores[key] * 100) !== Math.round(piece.scores[key] * 100));
  const edit: Partial<PieceEdit> = {
    ...(moved.length && { scores: Object.fromEntries(moved.map((key) => [key, now.scores[key]])) }), ...(now.title.trim() && now.title.trim() !== piece.title && { title: now.title.trim() }),
    ...(now.summary.trim() !== (piece.summary ?? '') && { summary: now.summary.trim() || null }), ...(now.note.trim() !== (piece.note ?? '') && { note: now.note.trim() || null }),
    ...(now.rating !== piece.rating && { rating: now.rating }), ...(now.key !== piece.key && { key: now.key }), ...(now.inOrder !== piece.inOrder && { inOrder: now.inOrder }),
  };
  const dirty = Object.keys(edit).length > 0;
  const guess = piece.auto?.scores ?? piece.scores;
  return (
    <PaperSheet title={piece.title} onClose={onClose} keep={dirty} onSubmit={() => { if (dirty) onSave(edit, 'Saved. The feed uses it from now on.'); }}
      footer={canEdit && <>{piece.auto && <button type="button" className={paper.plain} disabled={busy} onClick={() => onSave({ reset: true }, 'Back to what Undone guessed.')}>Back to automatic</button>}<button type="submit" className={paper.main} disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save'}</button></>}>
      {piece.text && <blockquote className={styles.quote}>{piece.text}</blockquote>}
      <fieldset className={styles.plainset} disabled={!canEdit}>
        <Stars value={now.rating} onPick={(rating) => set({ rating })} disabled={!canEdit} />
        <PaperToggle label="Key idea" line="Shown sooner, and brought back to be remembered" on={now.key} onChange={(key) => set({ key })} />
        <PaperToggle label="Only after the ones before" line="Off: the feed may show it by itself" on={now.inOrder} onChange={(inOrder) => set({ inOrder })} />
        <div className={styles.sliders}>
          <h3>What kind of moment is it?</h3>
          {DIMENSIONS.map((key) => {
            const { name, low, high } = DIMENSION_WORDS[key];
            const value = Math.round(now.scores[key] * 100);
            return (
              <label key={key} style={{ '--guess': guess[key] } as React.CSSProperties}>
                <span>{name}<output>{value}</output></span>
                <input type="range" min={0} max={100} value={value} aria-valuetext={`${value}, from ${low} to ${high}`} onChange={(event) => set({ scores: { ...now.scores, [key]: Number(event.target.value) / 100 } })} />
                <small><i>{low}</i><i>{high}</i></small>
              </label>
            );
          })}
          <p className={styles.quiet}>The small line is Undone’s guess.</p>
        </div>
        <label className={styles.field}><span>Title</span><input value={now.title} maxLength={LIMITS.pieceTitle} onChange={(event) => set({ title: event.target.value })} /></label>
        <label className={styles.field}><span>In one or two sentences</span><textarea rows={2} value={now.summary} maxLength={LIMITS.summary} onChange={(event) => set({ summary: event.target.value })} /></label>
        <label className={styles.field}><span>Note<small>Only for you and your team</small></span><textarea rows={2} value={now.note} maxLength={LIMITS.note} onChange={(event) => set({ note: event.target.value })} /></label>
      </fieldset>
    </PaperSheet>
  );
}

function ManySheet({ count, busy, onSave, onClose }: { count: number; busy: boolean; onSave: (edit: Partial<PieceEdit>) => void; onClose: () => void }) {
  const [rating, setRating] = useState<number | null | undefined>();
  const [key, setKey] = useState<boolean | undefined>();
  const [inOrder, setInOrder] = useState<boolean | undefined>();
  const [reset, setReset] = useState(false);
  const edit: Partial<PieceEdit> = reset ? { reset } : { ...(rating !== undefined && { rating }), ...(key !== undefined && { key }), ...(inOrder !== undefined && { inOrder }) };
  const choice = (name: string, value: boolean | undefined, set: (value: boolean | undefined) => void, yes: string, no: string) => (
    <fieldset className={styles.field}><legend>{name}</legend><div className={styles.choice}>{([[undefined, 'Leave'], [true, yes], [false, no]] as const).map(([one, word]) => <label key={word}><input type="radio" name={name} checked={value === one} onChange={() => set(one)} /><span>{word}</span></label>)}</div></fieldset>
  );
  return (
    <PaperSheet title={`Change ${plural(count, 'piece')}`} size="medium" onClose={onClose} onSubmit={() => { if (Object.keys(edit).length) onSave(edit); }} footer={<button type="submit" className={paper.main} disabled={!Object.keys(edit).length || busy}>{busy ? 'Saving…' : 'Change them'}</button>}>
      <PaperToggle label="Back to automatic" line="Forget every correction in these pieces" on={reset} onChange={setReset} />
      {!reset && <>
        <Stars value={rating ?? null} onPick={(value) => setRating(value ?? undefined)} />
        {choice('Key idea', key, setKey, 'Yes', 'No')}
        {choice('Only after the ones before', inOrder, setInOrder, 'Yes', 'No')}
        <p className={paper.quiet}>For many scores at once, let your Claude do it.</p>
      </>}
    </PaperSheet>
  );
}
