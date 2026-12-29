'use client';

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, ChevronDown, KeyRound, ListChecks, Search, Star, X } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { DIMENSION_WORDS, DIMENSIONS, LIMITS, type PieceEdit, type PieceLine, type Scores, type ScoresPage } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { Act, Empty, Pick, Top, Waiting } from './parts';
import { areaKey, areaPath, ask, useArea, useChange, useHead } from './useManage';
import styles from './Manage.module.css';

type Shown = 'all' | 'changed' | 'unrated';
type Quick = { [K in 'rating' | 'key' | 'inOrder']?: PieceEdit[K] };
const idOf = (lessonId: string, pieceId: string) => `${lessonId}\n${pieceId}`;
const partsOf = (id: string) => { const [lessonId, pieceId] = id.split('\n'); return { lessonId, pieceId }; };
/** The two or three scores that say most about a piece, in words. */
const traits = (scores: Scores) => DIMENSIONS.map((key) => ({ key, far: Math.abs(scores[key] - 0.5), high: scores[key] > 0.5 })).filter(({ far }) => far >= 0.2).sort((a, b) => b.far - a.far).slice(0, 3)
  .map(({ key, high }) => DIMENSION_WORDS[key][high ? 'high' : 'low']);
/** The twelve, by what they answer. */
const GROUPS: { title: string; keys: (keyof Scores)[] }[] = [
  { title: 'What does it ask of people?', keys: ['cognitive_load', 'practicality_actionability', 'interactivity_agency', 'visual_dependence'] },
  { title: 'How does it feel?', keys: ['pacing_density', 'emotional_energy', 'novelty_divergence', 'scaffolding_guidance'] },
  { title: 'What is it about?', keys: ['abstraction_depth', 'rigor_formality', 'breadth_scope', 'linearity_dependency'] },
];

/** A press on a star or a switch counts at once and is saved a moment later, together with the others, so many ratings are one change in the history. */
function useQuick() {
  const { id } = useHead();
  const client = useQueryClient();
  const change = useChange();
  const waiting = useRef(new Map<string, Quick>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, setPending] = useState(0);
  const send = change.mutate;
  /** Takes what waits, to be sent along with something else. */
  const take = (one: string) => { const quick = waiting.current.get(one); waiting.current.delete(one); setPending(waiting.current.size); return quick; };
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const edits = [...waiting.current].map(([one, edit]) => ({ ...partsOf(one), ...edit }));
    waiting.current.clear();
    setPending(0);
    if (edits.length) send({ area: 'scores', body: { edits }, said: `${plural(edits.length, 'piece')} saved.` });
  }, [send]);
  const set = (one: string, edit: Quick) => {
    const { lessonId, pieceId } = partsOf(one);
    client.setQueryData<ScoresPage>(areaKey(id, 'scores', {}), (page) => page && { ...page, lessons: page.lessons.map((lesson) => (lesson.id === lessonId ? { ...lesson, pieces: lesson.pieces.map((piece) => (piece.id === pieceId ? { ...piece, ...edit } as PieceLine : piece)) } : lesson)) });
    waiting.current.set(one, { ...waiting.current.get(one), ...edit });
    setPending(waiting.current.size);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 2000);
  };
  // Leaving the page or the app doesn't lose the last few.
  useEffect(() => {
    const last = () => {
      clearTimeout(timer.current);
      const edits = [...waiting.current].map(([one, edit]) => ({ ...partsOf(one), ...edit }));
      waiting.current.clear();
      if (edits.length) void ask(areaPath(id, 'scores'), { edits }, true).then(() => client.invalidateQueries({ queryKey: ['manage'] }), () => undefined);
    };
    window.addEventListener('pagehide', last);
    return () => { window.removeEventListener('pagehide', last); last(); };
  }, [id, client]);
  return { set, take, flush, pending, busy: change.isPending };
}

/** Wide enough for the list and a piece side by side. */
function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1180px)');
    const look = () => setWide(query.matches);
    look();
    query.addEventListener('change', look);
    return () => query.removeEventListener('change', look);
  }, []);
  return wide;
}

/** How the feed understands every piece, and the creator's own word on it. */
export function Feed() {
  const page = useArea<ScoresPage>('scores');
  const change = useChange();
  const quick = useQuick();
  const wide = useWide();
  const [shown, setShown] = useState<Shown>('all');
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [many, setMany] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  // While somebody goes through “Not rated”, a piece stays in the list after it got its stars.
  const [kept, setKept] = useState<string[]>([]);
  const dirty = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const loaded = !!page.data;
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (loaded && id) document.getElementById(`lesson-${id}`)?.scrollIntoView({ block: 'start' });
  }, [loaded]);
  const lessons = useMemo(() => {
    const word = q.trim().toLowerCase();
    return (page.data?.lessons ?? []).map((lesson) => ({
      ...lesson, pieces: lesson.pieces.filter((piece) => (shown === 'changed' ? !!piece.auto : shown === 'unrated' ? piece.rating === null || kept.includes(idOf(lesson.id, piece.id)) : true) && (!word || `${lesson.title} ${piece.title}`.toLowerCase().includes(word))),
    })).filter((lesson) => lesson.pieces.length);
  }, [page.data, shown, q, kept]);
  const order = lessons.flatMap((lesson) => lesson.pieces.map((piece) => idOf(lesson.id, piece.id)));
  const at = open ? order.indexOf(open) : -1;
  const now = open ? page.data?.lessons.find((lesson) => lesson.id === partsOf(open).lessonId)?.pieces.find((piece) => piece.id === partsOf(open).pieceId) : undefined;
  const canEdit = !!page.data?.canEdit;

  const show = (id: string | null) => {
    if (id !== open && dirty.current && !window.confirm('Leave without saving what you changed here?')) return;
    dirty.current = false;
    setOpen(id);
    if (id) { const { lessonId } = partsOf(id); setClosed((all) => all.filter((one) => one !== lessonId)); requestAnimationFrame(() => list.current?.querySelector(`[data-piece="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' })); }
  };
  const rate = (id: string, edit: Quick) => { if (shown === 'unrated') setKept((all) => (all.includes(id) ? all : [...all, id])); quick.set(id, edit); };
  const keys = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || picking || !now || !open || (event.target as Element).closest('input:not([type=checkbox]), textarea, select, [role=menu]') || (!wide && !document.querySelector('[role=dialog]'))) return;
    const by = event.key === 'ArrowDown' || event.key === 'j' ? 1 : event.key === 'ArrowUp' || event.key === 'k' ? -1 : 0;
    if (by) { event.preventDefault(); if (order[at + by]) show(order[at + by]); } else if (event.key === 'Escape' && wide) show(null);
    else if (canEdit && /^[0-5]$/.test(event.key)) rate(open, { rating: Number(event.key) || null });
    else if (canEdit && event.key === 'i') rate(open, { key: !now.key });
  });
  useEffect(() => { const down = (event: KeyboardEvent) => keys(event); window.addEventListener('keydown', down); return () => window.removeEventListener('keydown', down); }, []);

  if (!page.data) return <><Top title="Feed" /><Waiting of={page} tall /></>;
  const { total, changed } = page.data;
  const save = (edits: PieceEdit[], said: string, done?: () => void) => change.mutate({ area: 'scores', body: { edits }, said }, { onSuccess: done });
  const savePiece = (edit: Partial<PieceEdit>, said: string) => {
    const { lessonId, pieceId } = partsOf(open!);
    const along = quick.take(open!);
    // With a press still on its way the piece is not the one that was read: then no mark is sent.
    save([{ lessonId, pieceId, ...(!along && !quick.busy && { mark: now!.mark }), ...along, ...edit }], said, () => { dirty.current = false; });
  };
  const form = now && open && (
    <PieceForm key={`${open}${now.auto ? '' : '-auto'}`} piece={now} canEdit={canEdit} busy={change.isPending} onQuick={(edit) => rate(open, edit)} onSave={savePiece} onDirty={(is) => { dirty.current = is; }}
      Frame={wide ? Panel : PaperSheet} onClose={() => show(null)} place={at < 0 ? undefined : `${at + 1} of ${order.length}`} onNext={order[at + 1] && at >= 0 ? () => show(order[at + 1]) : undefined} onBefore={at > 0 ? () => show(order[at - 1]) : undefined} />
  );

  return (
    <>
      <Top title="Feed" line="Undone guesses what kind of moment each piece is, and shows it when it fits. Correct it where you know better.">
        {canEdit && total > 1 && <Act Icon={picking ? X : ListChecks} aria-pressed={picking} onClick={() => { setPicking(!picking); setPicked([]); show(null); }}>{picking ? 'Done' : 'Pick several'}</Act>}
      </Top>
      {!total ? <Empty picture="night-telescope" title="Nothing to score yet" line="Add a lesson first, then every piece of it shows up here." /> : (
        <>
          <div className={styles.tools}>
            <Pick label="Show" on={shown} onPick={(key) => { setShown(key); setKept([]); }} all={[{ key: 'all', name: 'All', count: total }, { key: 'changed', name: 'Corrected', count: changed }, { key: 'unrated', name: 'Not rated' }]} />
            {total > 8 && <label className={styles.search}><Search aria-hidden="true" /><input type="search" value={q} placeholder="Find a piece" aria-label="Find a piece" onChange={(event) => setQ(event.target.value)} /></label>}
          </div>
          {!lessons.length && <Empty title={shown === 'changed' && !q ? 'Everything is as Undone guessed it' : shown === 'unrated' && !q ? 'Every piece has its stars' : 'Nothing like that here'} />}
          <div className={styles.split} data-open={(wide && !!form) || undefined}>
            <div ref={list}>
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
                      const words = <span className={styles.piece}><b>{piece.title}</b><span>{piece.key && <em data-gold><KeyRound aria-hidden="true" />Key idea</em>}{traits(piece.scores).map((word) => <em key={word}>{word}</em>)}{piece.auto && <em data-yours>Corrected</em>}</span></span>;
                      return (
                        <li key={piece.id} data-piece={id} aria-current={open === id || undefined}>
                          {picking
                            ? <label><input type="checkbox" checked={picked.includes(id)} disabled={!picked.includes(id) && picked.length >= LIMITS.piecesPerCall} onChange={(event) => setPicked(event.target.checked ? [...picked, id] : picked.filter((one) => one !== id))} />{words}</label>
                            : <><button type="button" onClick={() => show(id)}>{words}</button><Stars small of={piece.title} value={piece.rating} disabled={!canEdit} onPick={(rating) => rate(id, { rating })} /></>}
                        </li>
                      );
                    })}</ul>}
                  </section>
                );
              })}
            </div>
            {wide && form}
          </div>
        </>
      )}
      <p className={styles.unseen} role="status">{quick.pending > 0 ? 'Saving in a moment' : ''}</p>
      {picking && picked.length > 0 && <div className={styles.dock} role="status"><span>{plural(picked.length, 'piece')}</span><button type="button" onClick={() => setPicked([])}>None</button><button type="button" data-main onClick={() => setMany(true)}>Change them</button></div>}
      {many && <ManySheet count={picked.length} busy={change.isPending} onClose={() => setMany(false)} onSave={(edit) => save(picked.map((one) => ({ ...partsOf(one), ...edit })), `${plural(picked.length, 'piece')} changed.`, () => { setMany(false); setPicking(false); setPicked([]); })} />}
      {!wide && form}
    </>
  );
}

/** Five stars to press. Pressing the one that is on takes the rating away. */
function Stars({ value, onPick, disabled, small, of }: { value: number | null; onPick: (value: number | null) => void; disabled?: boolean; small?: boolean; of?: string }) {
  if (small && disabled) return <span className={styles.stars} data-small role="img" aria-label={value ? `Rated ${value} of 5` : 'Not rated'}>{[1, 2, 3, 4, 5].map((star) => <i key={star} data-on={(value ?? 0) >= star - 0.25 || undefined}><Star aria-hidden="true" /></i>)}</span>;
  return <div className={styles.stars} data-small={small || undefined} role="group" aria-label={of ? `How good is “${of}”?` : 'How good is it?'}>{[1, 2, 3, 4, 5].map((star) => <button key={star} type="button" disabled={disabled} aria-pressed={value === star} aria-label={`${star} of 5`} data-on={(value ?? 0) >= star - 0.25 || undefined} onClick={() => onPick(value === star ? null : star)}><Star aria-hidden="true" /></button>)}{!small && <span>{value ? '' : 'No rating'}</span>}</div>;
}

type FrameProps = { title: string; onClose: () => void; keep?: boolean; onSubmit?: () => void; footer?: React.ReactNode; children: React.ReactNode };
/** The same as a sheet, but beside the list. */
function Panel({ title, onClose, onSubmit, footer, children }: FrameProps) {
  return (
    <form className={styles.panel} aria-label={title} onSubmit={(event) => { event.preventDefault(); onSubmit?.(); }}>
      <header><h2>{title}</h2><button type="button" className={styles.dots} aria-label="Close" onClick={onClose}><X aria-hidden="true" /></button></header>
      <div>{children}</div>
      {footer && <footer>{footer}</footer>}
    </form>
  );
}

function PieceForm({ piece, canEdit, busy, Frame, place, onQuick, onSave, onDirty, onClose, onNext, onBefore }: {
  piece: PieceLine; canEdit: boolean; busy: boolean; Frame: React.ComponentType<FrameProps>; place?: string;
  onQuick: (edit: Quick) => void; onSave: (edit: Partial<PieceEdit>, said: string) => void; onDirty: (dirty: boolean) => void; onClose: () => void; onNext?: () => void; onBefore?: () => void;
}) {
  const [now, setNow] = useState({ scores: piece.scores, title: piece.title, summary: piece.summary ?? '', note: piece.note ?? '' });
  const set = (change: Partial<typeof now>) => setNow({ ...now, ...change });
  const moved = DIMENSIONS.filter((key) => Math.round(now.scores[key] * 100) !== Math.round(piece.scores[key] * 100));
  const edit: Partial<PieceEdit> = {
    ...(moved.length && { scores: Object.fromEntries(moved.map((key) => [key, now.scores[key]])) }), ...(now.title.trim() && now.title.trim() !== piece.title && { title: now.title.trim() }),
    ...(now.summary.trim() !== (piece.summary ?? '') && { summary: now.summary.trim() || null }), ...(now.note.trim() !== (piece.note ?? '') && { note: now.note.trim() || null }),
  };
  const dirty = Object.keys(edit).length > 0;
  useEffect(() => { onDirty(dirty); });
  const guess = piece.auto?.scores ?? piece.scores;
  return (
    <Frame title={piece.title} onClose={onClose} keep={dirty} onSubmit={() => { if (dirty && !busy) onSave(edit, 'Saved. The feed uses it from now on.'); }}
      footer={<><span className={styles.along}><button type="button" className={styles.dots} aria-label="The one before" disabled={!onBefore} onClick={onBefore}><ArrowUp aria-hidden="true" /></button><button type="button" className={styles.dots} aria-label="The next one" disabled={!onNext} onClick={onNext}><ArrowDown aria-hidden="true" /></button>{place && <small>{place}</small>}</span>{canEdit && dirty && <button type="submit" className={paper.main} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}</>}>
      {piece.text && <blockquote className={styles.quote}>{piece.text}</blockquote>}
      <Stars value={piece.rating} onPick={(rating) => onQuick({ rating })} disabled={!canEdit} />
      <PaperToggle label="Key idea" line="Shown sooner, and brought back to be remembered" on={piece.key} disabled={!canEdit} onChange={(key) => onQuick({ key })} />
      <PaperToggle label="Only after the ones before" line="Off: the feed may show it by itself" on={piece.inOrder} disabled={!canEdit} onChange={(inOrder) => onQuick({ inOrder })} />
      <fieldset className={styles.plainset} disabled={!canEdit}>
        <div className={styles.groups}>
          {GROUPS.map(({ title, keys }, index) => (
            <details key={title} open={index === 0}>
              <summary><b>{title}</b><ChevronDown aria-hidden="true" /></summary>
              <div className={styles.sliders}>{keys.map((key) => {
                const { name, low, high } = DIMENSION_WORDS[key];
                const value = Math.round(now.scores[key] * 100);
                return (
                  <label key={key} style={{ '--guess': guess[key], '--value': now.scores[key] } as React.CSSProperties}>
                    <span>{name}</span>
                    <input type="range" min={0} max={100} value={value} aria-valuetext={`${value}, from ${low} to ${high}`} onChange={(event) => set({ scores: { ...now.scores, [key]: Number(event.target.value) / 100 } })} />
                    <small><i>{low}</i><i>{high}</i></small>
                  </label>
                );
              })}</div>
            </details>
          ))}
          <p className={styles.quiet}>The gold line is Undone’s guess.</p>
        </div>
        <label className={styles.field}><span>Title</span><input value={now.title} maxLength={LIMITS.pieceTitle} onChange={(event) => set({ title: event.target.value })} /></label>
        <label className={styles.field}><span>In one or two sentences</span><textarea rows={2} value={now.summary} maxLength={LIMITS.summary} onChange={(event) => set({ summary: event.target.value })} /></label>
        <label className={styles.field}><span>Note<small>Only for you and your team</small></span><textarea rows={2} value={now.note} maxLength={LIMITS.note} onChange={(event) => set({ note: event.target.value })} /></label>
        {piece.auto && canEdit && <button type="button" className={paper.plain} disabled={busy} onClick={() => onSave({ reset: true }, 'Back to what Undone guessed.')}>Back to automatic</button>}
      </fieldset>
    </Frame>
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
        <p className={paper.quiet}>For many scores at once, let your AI do it.</p>
      </>}
    </PaperSheet>
  );
}
