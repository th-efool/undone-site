'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, BookOpenText, CheckSquare, ChevronDown, Eye, EyeOff, FolderInput, GripVertical, Layers, PencilLine, Plus, Redo2, Search, Sparkles, SquarePlay, TextCursorInput, Trash2, Undo2, X } from 'lucide-react';
import { PaperMenu, type MenuItem } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { useToast } from '@/src/client/hooks/useToast';
import { applyLessonOp, backSteps, isAdd, LessonProblem, lessonsOf, moveSteps, VIDEO_ADDRESS, type AddOp, type LessonOp, type LessonStep } from '@/src/modules/cohort/shared/lessons';
import { LIMITS, managePath, type DraftLesson, type LessonChangeKind, type LessonsPage, type Outline, type OverviewPage } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { AddSheet, EditSheet, NameSheet } from './LessonSheets';
import { Act, Dots, Empty, Sure, Swipe, Top, Waiting } from './parts';
import { useGlide, useLift } from './useLift';
import { areaKey, areaPath, ask, useArea, useChange, useHead, type Failure } from './useManage';
import styles from './Manage.module.css';

const TAGS: Record<LessonChangeKind, string> = { added: 'New', removed: 'Deleted', hidden: 'Hidden', shown: 'Shown', renamed: 'Title', moved: 'Moved', rewritten: 'Text' };
type Open = { kind: 'add'; how: AddOp['do']; seasonId: string; url?: string } | { kind: 'edit'; lesson: DraftLesson } | { kind: 'season' } | { kind: 'to'; ids: string[] } | { kind: 'publish' } | { kind: 'drop' } | { kind: 'delete'; steps: LessonStep[]; title: string; line: string };

/** Steps show at once and are sent one after another, each on top of the draft the one before left. What can be taken back is remembered here. */
function useSteps(page: LessonsPage | undefined) {
  const { id } = useHead();
  const client = useQueryClient();
  const toast = useToast();
  const queue = useRef<{ last: Promise<unknown>; waiting: number; revision: number | null }>({ last: Promise.resolve(), waiting: 0, revision: null });
  const [busy, setBusy] = useState(false);
  const [past, setPast] = useState<{ back: LessonStep[]; again: LessonStep[] }[]>([]);
  const [future, setFuture] = useState<{ back: LessonStep[]; again: LessonStep[] }[]>([]);
  const forget = () => { setPast([]); setFuture([]); };
  const key = areaKey(id, 'lessons', {});
  const send = async (steps: LessonOp[]): Promise<boolean> => {
    if (!page) return false;
    try {
      const used = new Set(page.used);
      client.setQueryData<LessonsPage>(key, (now) => now && { ...now, outline: steps.reduce<Outline>((outline, op) => (isAdd(op) ? outline : applyLessonOp(outline, op, used, () => crypto.randomUUID())), now.outline) });
    } catch (error) {
      if (error instanceof LessonProblem) { toast.error(error.message, 8000); return false; }
      throw error;
    }
    const line = queue.current;
    if (!line.waiting) line.revision = page.draft?.revision ?? 0;
    line.waiting++;
    setBusy(true);
    await client.cancelQueries({ queryKey: key });
    const mine = line.last.then(async () => {
      // An earlier step failed: this one was made for a list that is not there.
      if (line.revision === null) return false;
      try {
        line.revision = (await ask<{ revision: number }>(areaPath(id, 'lessons'), { do: 'step', steps, revision: line.revision })).revision;
        return true;
      } catch (error) {
        line.revision = null;
        toast.error((error as Failure).message, 8000);
        return false;
      }
    });
    line.last = mine;
    const done = await mine;
    line.waiting--;
    if (!done) forget();
    if (!line.waiting) { await client.invalidateQueries({ queryKey: ['manage'] }); setBusy(false); }
    return done;
  };
  const outline = () => client.getQueryData<LessonsPage>(key)?.outline ?? [];
  const step = (steps: LessonOp[]) => {
    if (!steps.length) return Promise.resolve(true);
    const back = backSteps(outline(), steps);
    // Something that can’t be taken back stands between: what came before it can’t either.
    if (back) setPast((all) => [...all.slice(-49), { back, again: steps as LessonStep[] }]); else setPast([]);
    setFuture([]);
    return send(steps);
  };
  const undo = () => { const last = past[past.length - 1]; if (!last) return; setPast(past.slice(0, -1)); setFuture([...future, last]); void send(last.back); };
  const redo = () => { const last = future[future.length - 1]; if (!last) return; setFuture(future.slice(0, -1)); setPast([...past, last]); void send(last.again); };
  return { step, busy, undo: past.length ? undo : undefined, redo: future.length ? redo : undefined, forget };
}

export function Lessons() {
  const { id } = useHead();
  const router = useRouter();
  const page = useArea<LessonsPage>('lessons');
  const going = useArea<OverviewPage>('overview').data?.numbers.lessons;
  const { step, busy, undo, redo, forget } = useSteps(page.data);
  const change = useChange();
  const [open, setOpen] = useState<Open | null>(null);
  const [menu, setMenu] = useState<{ at: HTMLElement; seasonId: string } | null>(null);
  const [folded, setFolded] = useState<string[]>([]);
  const [naming, setNaming] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [told, setTold] = useState('');
  const from = useRef<string | null>(null);
  const word = q.trim().toLowerCase();
  const canEdit = !!page.data?.canEdit;
  const live = page.data?.outline;
  const chosen = useMemo(() => { const there = new Set(lessonsOf(live ?? []).map((lesson) => lesson.id)); return picked.filter((one) => there.has(one)); }, [live, picked]);

  const { root, lifted } = useLift({
    on: canEdit && !word, count: (one) => (chosen.includes(one) ? chosen.length : 1),
    onDrop: ({ kind, id: one, seasonId, before }) => {
      if (kind === 'lesson') { void step(moveSteps(live!, chosen.includes(one) ? chosen : [one], seasonId, before)); return; }
      const rest = live!.filter((season) => season.id !== one);
      void step([{ do: 'move-season', seasonId: one, at: before ? rest.findIndex((season) => season.id === before) : rest.length }]);
    },
  });
  /** The list as it would be if what is in the hand were let go now. */
  const outline = useMemo<Outline>(() => {
    if (!live || !lifted) return live ?? [];
    const { kind, id: one, seasonId, before } = lifted;
    if (kind === 'lesson') return moveSteps(live, [one], seasonId, before).reduce<Outline>((now, op) => applyLessonOp(now, op, new Set(), () => ''), live);
    const rest = live.filter((season) => season.id !== one);
    return rest.toSpliced(before ? rest.findIndex((season) => season.id === before) : rest.length, 0, live.find((season) => season.id === one)!);
  }, [live, lifted]);
  useGlide(root, outline.map((season) => season.lessons.map((lesson) => lesson.id).join()).join('|'));

  // Ctrl+Z, and an address of a video pasted anywhere on the page.
  const keys = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape' && chosen.length && !document.querySelector('[role=dialog], [role=menu]')) { setPicked([]); setPicking(false); return; }
    if (!(event.ctrlKey || event.metaKey) || (event.target as Element).closest('input, textarea, [role=dialog]')) return;
    const again = event.key.toLowerCase() === 'y' || (event.shiftKey && event.key.toLowerCase() === 'z');
    if (!again && event.key.toLowerCase() !== 'z') return;
    event.preventDefault();
    (again ? redo : undo)?.();
  });
  const paste = useEffectEvent((event: ClipboardEvent) => {
    const url = event.clipboardData?.getData('text').trim() ?? '';
    if (!canEdit || !live?.length || open || (event.target as Element).closest('input, textarea') || !VIDEO_ADDRESS.test(url)) return;
    event.preventDefault();
    setOpen({ kind: 'add', how: 'add-video', seasonId: live[live.length - 1].id, url });
  });
  useEffect(() => {
    const [onKey, onPaste] = [(event: KeyboardEvent) => keys(event), (event: ClipboardEvent) => paste(event)];
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste); };
  }, []);

  // “Open the lesson” on the overview leads to its row.
  const loaded = !!page.data;
  useEffect(() => {
    const one = decodeURIComponent(window.location.hash.slice(1));
    const row = loaded && one ? root.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(one)}"]`) : null;
    if (!row) return;
    row.scrollIntoView({ block: 'center' });
    row.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true });
    row.animate([{ background: '#ffe9bd' }, {}], { duration: 1600 });
  }, [loaded, root]);

  const close = () => setOpen(null);
  if (!page.data) return <><Top title="Lessons" /><Waiting of={page} tall /></>;
  const { draft, used, chat } = page.data;
  const all = lessonsOf(outline);
  const marks = Map.groupBy(draft?.changes.filter((one) => one.of) ?? [], (one) => one.of!);
  const counts = new Map(going?.map((lesson) => [lesson.id, lesson]));
  const picky = picking || chosen.length > 0;

  const pick = (one: string, range = false) => {
    const order = all.map((lesson) => lesson.id);
    if (range && from.current && order.includes(from.current)) {
      const [a, b] = [order.indexOf(from.current), order.indexOf(one)].sort((x, y) => x - y);
      setPicked([...new Set([...chosen, ...order.slice(a, b + 1)])].slice(0, LIMITS.opsPerCall));
      return;
    }
    from.current = one;
    setPicked(chosen.includes(one) ? chosen.filter((other) => other !== one) : [...chosen, one].slice(0, LIMITS.opsPerCall));
  };
  const where = (lessonId: string) => { const row = live!.findIndex((season) => season.lessons.some((lesson) => lesson.id === lessonId)); return { season: live![row], row, index: live![row].lessons.findIndex((lesson) => lesson.id === lessonId) }; };
  /** One place up or down, over into the next season at the end of one. */
  const nudge = (lesson: DraftLesson, by: -1 | 1): Extract<LessonStep, { do: 'move-lesson' }> | null => {
    const { season, row, index } = where(lesson.id);
    if (index + by >= 0 && index + by < season.lessons.length) return { do: 'move-lesson', lessonId: lesson.id, seasonId: season.id, at: index + by };
    const next = live![row + by];
    return next ? { do: 'move-lesson', lessonId: lesson.id, seasonId: next.id, ...(by > 0 && { at: 0 }) } : null;
  };
  const hide = (lessons: DraftLesson[], hidden: boolean) => step(lessons.filter((lesson) => lesson.hidden !== hidden).map((lesson) => ({ do: hidden ? 'hide-lesson' as const : 'show-lesson' as const, lessonId: lesson.id })));
  const remove = (lessons: DraftLesson[]) => setOpen({
    kind: 'delete', steps: lessons.map((lesson) => ({ do: 'delete-lesson', lessonId: lesson.id })), title: lessons.length === 1 ? `Delete “${lessons[0].title}”?` : `Delete ${plural(lessons.length, 'lesson')}?`,
    line: lessons.some((lesson) => lesson.isNew) ? 'What was never published is gone for good.' : 'It leaves the cohort when you publish. Until then, discarding the draft brings it back.',
  });
  const items = (lesson: DraftLesson): (MenuItem | false)[] => {
    const [up, down] = [nudge(lesson, -1), nudge(lesson, 1)];
    return [
      { label: 'Edit', icon: PencilLine, onPick: () => setOpen({ kind: 'edit', lesson }) },
      { label: 'Rename', icon: TextCursorInput, note: 'F2', onPick: () => setNaming(lesson.id) },
      { label: 'Move up', icon: ArrowUp, disabled: !up, onPick: () => void step([up!]) },
      { label: 'Move down', icon: ArrowDown, disabled: !down, onPick: () => void step([down!]) },
      outline.length > 1 && { label: 'Move to another season', icon: FolderInput, onPick: () => setOpen({ kind: 'to', ids: [lesson.id] }) },
      { label: 'Pick several', icon: CheckSquare, onPick: () => { setPicking(true); pick(lesson.id); } },
      !lesson.isNew && { label: 'See its scores', icon: Sparkles, onPick: () => router.push(`${managePath(id, 'feed')}#${encodeURIComponent(lesson.id)}`) },
      'line',
      { label: lesson.hidden ? 'Show again' : 'Hide', icon: lesson.hidden ? Eye : EyeOff, onPick: () => void hide([lesson], !lesson.hidden) },
      // Somebody learned from it: hiding is the only way, so deleting is not offered.
      !used.includes(lesson.id) && { label: 'Delete', icon: Trash2, danger: true, onPick: () => remove([lesson]) },
    ];
  };
  const focus = (lessonId: string) => requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(lessonId)}"] [data-title]`)?.focus());
  const onRow = (event: React.KeyboardEvent, lesson: DraftLesson) => {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (by) {
      event.preventDefault();
      if (!event.altKey) { const next = all[all.findIndex((one) => one.id === lesson.id) + by]; if (next) focus(next.id); return; }
      const move = word ? null : nudge(lesson, by as -1 | 1);
      if (!move) return;
      const target = live!.find((season) => season.id === move.seasonId)!;
      setTold(`${lesson.title}, number ${move.at !== undefined ? move.at + 1 : target.lessons.length + 1} in ${target.title}`);
      void step([move]);
      focus(lesson.id);
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.key === 'F2') { event.preventDefault(); setNaming(lesson.id); }
      if (event.key === 'h') void hide([lesson], !lesson.hidden);
      if (event.key === 'x') pick(lesson.id, false);
    }
  };
  const rename = (one: string, was: string, op: (title: string) => LessonStep) => (title: string) => { setNaming(null); if (title.trim() && title.trim() !== was) void step([op(title.trim())]); };
  const some = all.filter((lesson) => chosen.includes(lesson.id));
  const add = (seasonId: string) => (event: React.MouseEvent<HTMLElement>) => setMenu({ at: event.currentTarget, seasonId });

  return (
    <>
      <Top title="Lessons">
        {canEdit && (undo || redo) && <span className={styles.steps1}><button type="button" className={styles.dots} aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!undo} onClick={undo}><Undo2 aria-hidden="true" /></button><button type="button" className={styles.dots} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!redo} onClick={redo}><Redo2 aria-hidden="true" /></button></span>}
        {canEdit && outline.length > 0 && <Act Icon={Plus} aria-haspopup="menu" onClick={add(outline[outline.length - 1].id)}>Add a lesson</Act>}
      </Top>
      {all.length > 12 && (
        <div className={styles.tools}>
          <label className={styles.search}><Search aria-hidden="true" /><input type="search" value={q} placeholder="Find a lesson" aria-label="Find a lesson" onChange={(event) => setQ(event.target.value)} /></label>
          {outline.length > 1 && !word && <button type="button" className={styles.button} data-quiet onClick={() => setFolded(folded.length ? [] : outline.map((season) => season.id))}>{folded.length ? 'Open all' : 'Fold all'}</button>}
        </div>
      )}
      {draft?.stale && <div className={styles.note} role="alert"><p>The live lessons changed after this draft was started, so it can’t be published any more.</p><button type="button" className={paper.soft} onClick={() => setOpen({ kind: 'drop' })}>Discard the draft</button></div>}
      {!outline.length && <Empty picture="books-lamp" title="No lessons yet" line="Lessons live in seasons. Start with the first one.">{canEdit && <button type="button" className={paper.main} onClick={() => setOpen({ kind: 'season' })}>Add a season</button>}</Empty>}
      {word && !all.some((lesson) => lesson.title.toLowerCase().includes(word)) && <Empty title={`No lesson called “${q.trim()}”`} />}
      <div ref={root} className={styles.outline} data-lifted={lifted?.kind}>
        {outline.map((season, row) => {
          const shown = word ? season.lessons.filter((lesson) => lesson.title.toLowerCase().includes(word)) : season.lessons;
          if (word && !shown.length) return null;
          const shut = !word && (lifted?.kind === 'season' || folded.includes(season.id));
          const mayGo = !season.lessons.some((lesson) => used.includes(lesson.id));
          return (
            <section key={season.id} className={styles.season} data-season={season.id} data-held={(lifted?.kind === 'season' && lifted.id === season.id) || undefined} aria-label={season.title}>
              <header>
                {canEdit && !word && outline.length > 1 && (
                  <button type="button" className={styles.handle} data-lift={`season:${season.id}`} aria-label={`Move the season ${season.title}. Alt and the arrow keys move it`}
                    onKeyDown={(event) => { const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0; if (!by || !event.altKey || !outline[row + by]) return; event.preventDefault(); setTold(`${season.title}, season ${row + by + 1}`); void step([{ do: 'move-season', seasonId: season.id, at: row + by }]); }}><GripVertical aria-hidden="true" /></button>
                )}
                <button type="button" className={styles.fold} aria-expanded={!shut} aria-label={`${shut ? 'Open' : 'Fold'} ${season.title}`} disabled={!!word} onClick={() => setFolded(shut ? folded.filter((one) => one !== season.id) : [...folded, season.id])}><ChevronDown aria-hidden="true" /></button>
                <h2>{naming === season.id ? <Rename value={season.title} label="Name of the season" onDone={rename(season.id, season.title, (title) => ({ do: 'rename-season', seasonId: season.id, title }))} /> : canEdit ? <button type="button" title="Rename" onClick={() => setNaming(season.id)}>{season.title}</button> : season.title}</h2>
                <small>{plural(season.lessons.length, 'lesson')}<span>, {season.lessons.reduce((sum, lesson) => sum + lesson.minutes, 0)} min</span></small>
                {canEdit && <Dots label={season.title} items={[
                  { label: 'Rename', icon: TextCursorInput, onPick: () => setNaming(season.id) },
                  { label: 'Move up', icon: ArrowUp, disabled: !row, onPick: () => void step([{ do: 'move-season', seasonId: season.id, at: row - 1 }]) },
                  { label: 'Move down', icon: ArrowDown, disabled: row === outline.length - 1, onPick: () => void step([{ do: 'move-season', seasonId: season.id, at: row + 1 }]) },
                  mayGo && 'line',
                  mayGo && { label: season.lessons.length ? 'Delete with its lessons' : 'Delete', icon: Trash2, danger: true, onPick: () => (season.lessons.length ? setOpen({ kind: 'delete', steps: [{ do: 'remove-season', seasonId: season.id }], title: `Delete “${season.title}”?`, line: `Its ${plural(season.lessons.length, 'lesson')} ${season.lessons.length === 1 ? 'goes' : 'go'} with it. Until you publish, discarding the draft brings back what was live.` }) : void step([{ do: 'remove-season', seasonId: season.id }])) },
                ]} />}
              </header>
              {!shut && (
                <ol>
                  {shown.map((lesson) => {
                    const count = counts.get(lesson.id);
                    const mine = chosen.includes(lesson.id);
                    const tags = marks.get(lesson.id)?.map((one) => one.kind).filter((kind) => kind !== 'hidden') ?? [];
                    return (
                      <li key={lesson.id} data-row={lesson.id} data-lift={canEdit ? `lesson:${lesson.id}` : undefined} data-hidden={lesson.hidden || undefined} data-picked={mine || undefined} data-held={(lifted?.kind === 'lesson' && lifted.id === lesson.id) || undefined} data-along={(lifted?.kind === 'lesson' && lifted.id !== lesson.id && mine && chosen.includes(lifted.id)) || undefined}>
                        <Swipe actions={canEdit && !picky ? [{ label: lesson.hidden ? 'Show' : 'Hide', onPick: () => void hide([lesson], !lesson.hidden) }, { label: 'Edit', onPick: () => setOpen({ kind: 'edit', lesson }) }] : []}>
                          <div className={styles.lesson} data-picky={picky || undefined} onClick={(event) => {
                            // A pick in the row's menu arrives here too, though the menu lies elsewhere on the page.
                            if (!canEdit || !event.currentTarget.contains(event.target as Node) || (event.target as Element).closest('[data-still], input')) return;
                            if (event.shiftKey || event.ctrlKey || event.metaKey || picky) pick(lesson.id, event.shiftKey); else setOpen({ kind: 'edit', lesson });
                          }}>
                            {canEdit && (picky ? <input type="checkbox" aria-label={`Pick ${lesson.title}`} checked={mine} onChange={() => pick(lesson.id)} /> : <GripVertical className={styles.grip} aria-hidden="true" />)}
                            <Still lesson={lesson} />
                            <div>
                              {naming === lesson.id ? <Rename value={lesson.title} label="Name of the lesson" onDone={(title) => { rename(lesson.id, lesson.title, (name) => ({ do: 'edit-lesson', lessonId: lesson.id, title: name }))(title); focus(lesson.id); }} />
                                : canEdit ? <button type="button" data-title aria-keyshortcuts="F2 Alt+ArrowUp Alt+ArrowDown" onKeyDown={(event) => onRow(event, lesson)}>{lesson.title}</button> : <b>{lesson.title}</b>}
                              <small>{lesson.hidden && <em>Hidden</em>}{lesson.isNew ? <em data-new>New</em> : tags.map((kind) => <em key={kind} data-gold>{TAGS[kind]}</em>)}{plural(lesson.pieces, 'piece')}, {lesson.minutes} min{count && count.stopped >= 3 && <span className={styles.stopped}> · {count.stopped} went quiet here</span>}</small>
                            </div>
                            {count && count.opened > 0 && <span className={styles.through} title={`${count.opened} opened it, ${count.finished} finished it`}><i><i style={{ width: `${(count.finished / count.opened) * 100}%` }} /></i><small>{count.finished} of {count.opened}</small></span>}
                            {canEdit && <Dots label={lesson.title} items={items(lesson)} />}
                          </div>
                        </Swipe>
                      </li>
                    );
                  })}
                  {!season.lessons.length && <li className={styles.nothing}>{lifted ? 'Drop it here' : 'Nothing in this season yet'}</li>}
                </ol>
              )}
              {canEdit && !shut && !word && <button type="button" className={styles.addhere} aria-haspopup="menu" aria-label={`Add a lesson to ${season.title}`} onClick={add(season.id)}><Plus aria-hidden="true" />Add a lesson</button>}
            </section>
          );
        })}
      </div>
      {canEdit && outline.length > 0 && !word && <button type="button" className={styles.more} onClick={() => setOpen({ kind: 'season' })}><Layers aria-hidden="true" />Add a season</button>}
      <p className={styles.unseen} role="status">{told}</p>

      {picky ? (
        <div className={styles.dock} role="status"><button type="button" data-round aria-label="Stop picking" onClick={() => { setPicked([]); setPicking(false); }}><X aria-hidden="true" /></button><span>{chosen.length || 'None'}<small> picked</small></span>
          <button type="button" disabled={!some.length} onClick={() => void hide(some, some.some((lesson) => !lesson.hidden))}>{some.length && some.every((lesson) => lesson.hidden) ? 'Show' : 'Hide'}</button>
          {some.length > 0 && !some.some((lesson) => used.includes(lesson.id)) && <button type="button" onClick={() => remove(some)}>Delete</button>}
          {outline.length > 1 && <button type="button" data-main disabled={!some.length} onClick={() => setOpen({ kind: 'to', ids: chosen })}>Move to…</button>}
        </div>
      ) : draft && !draft.stale && draft.changes.length > 0 && (
        <div className={styles.dock} role="status"><span>{plural(draft.changes.length, 'change')}<small> nobody sees yet</small></span><button type="button" onClick={() => setOpen({ kind: 'drop' })}>Discard</button><button type="button" data-main disabled={busy} onClick={() => setOpen({ kind: 'publish' })}>{busy ? 'Saving…' : 'Look and publish'}</button></div>
      )}
      {menu && <PaperMenu at={menu.at} label="Add a lesson" onClose={() => setMenu(null)} items={[
        { label: 'Something to read', icon: BookOpenText, onPick: () => setOpen({ kind: 'add', how: 'add-reading', seasonId: menu.seasonId }) },
        { label: 'A YouTube video', icon: SquarePlay, onPick: () => setOpen({ kind: 'add', how: 'add-video', seasonId: menu.seasonId }) },
        { label: 'From one of my drafts', icon: Layers, onPick: () => setOpen({ kind: 'add', how: 'add-from-studio', seasonId: menu.seasonId }) },
      ]} />}

      {open?.kind === 'add' && <AddSheet how={open.how} seasonId={open.seasonId} address={open.url} seasons={outline} onAdd={(op) => step([op])} onClose={close} />}
      {open?.kind === 'edit' && <EditSheet lesson={open.lesson} onSave={step} onClose={close} />}
      {open?.kind === 'season' && <NameSheet title="New season" value="" onClose={close} onSave={(title) => { close(); void step([{ do: 'add-season', title }]); }} />}
      {open?.kind === 'to' && (
        <PaperSheet title={open.ids.length > 1 ? `Move ${plural(open.ids.length, 'lesson')} to` : 'Move to'} size="medium" onClose={close}>
          <ul className={styles.options}>{outline.filter((season) => !open.ids.every((one) => season.lessons.some((lesson) => lesson.id === one))).map((season) => <li key={season.id}><button type="button" onClick={() => { close(); setPicked([]); setPicking(false); void step(moveSteps(live!, open.ids, season.id, null)); }}><b>{season.title}</b><small>{plural(season.lessons.length, 'lesson')}</small></button></li>)}</ul>
        </PaperSheet>
      )}
      {open?.kind === 'delete' && <Sure title={open.title} yes="Delete" danger onClose={close} onYes={() => { close(); setPicked([]); setPicking(false); void step(open.steps); }}><p className={paper.lead}>{open.line}</p></Sure>}
      {open?.kind === 'publish' && draft && <PublishSheet draft={draft} chat={chat} busy={change.isPending} onClose={close} onPublish={(tell) => change.mutate({ area: 'lessons', body: { do: 'publish', revision: draft.revision, tell }, said: 'Published. Everybody sees it now.' }, { onSuccess: () => { forget(); close(); } })} />}
      {open?.kind === 'drop' && draft && (
        <PaperSheet title="Discard these changes?" size="medium" onClose={close} footer={<><button type="button" className={paper.soft} onClick={close}>Keep them</button><button type="button" className={paper.danger} disabled={change.isPending} onClick={() => change.mutate({ area: 'lessons', body: { do: 'drop', revision: draft.revision }, said: 'Discarded. Nothing was live.' }, { onSuccess: () => { forget(); close(); } })}>Discard</button></>}>
          <p className={paper.lead}>{draft.changes.length > 0 ? `${plural(draft.changes.length, 'change')} by ${draft.by} ${draft.changes.length === 1 ? 'is' : 'are'} gone for good.` : 'The draft is gone for good.'} What learners see stays as it is.</p>
        </PaperSheet>
      )}
    </>
  );
}

/** A name written where it stands. Enter or leaving keeps it, Escape does not. */
function Rename({ value, label, onDone }: { value: string; label: string; onDone: (title: string) => void }) {
  const [text, setText] = useState(value);
  const over = useRef(false);
  const end = (title: string) => { if (over.current) return; over.current = true; onDone(title); };
  return <input className={styles.rename} data-still aria-label={label} value={text} maxLength={LIMITS.lessonTitle} autoFocus onFocus={(event) => event.target.select()} onChange={(event) => setText(event.target.value)} onBlur={() => end(text)}
    onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') { event.preventDefault(); end(text); } if (event.key === 'Escape') end(value); }} />;
}

function Still({ lesson }: { lesson: DraftLesson }) {
  // eslint-disable-next-line @next/next/no-img-element -- YouTube's own small still
  return lesson.videoId ? <img src={`https://i.ytimg.com/vi/${lesson.videoId}/mqdefault.jpg`} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" /> : <i className={styles.still} aria-hidden="true"><BookOpenText /></i>;
}

function PublishSheet({ draft, chat, busy, onPublish, onClose }: { draft: NonNullable<LessonsPage['draft']>; chat: boolean; busy: boolean; onPublish: (tell: boolean) => void; onClose: () => void }) {
  const added = draft.changes.some((change) => change.kind === 'added' || change.kind === 'shown');
  const [tell, setTell] = useState(false);
  return (
    <PaperSheet title={`Publish ${plural(draft.changes.length, 'change')}?`} onClose={onClose} footer={<button type="button" className={paper.main} disabled={busy} onClick={() => onPublish(tell)}>{busy ? 'Publishing…' : 'Publish'}</button>}>
      <ul className={styles.review}>{draft.changes.map((change, index) => <li key={index}><em data-kind={change.kind}>{TAGS[change.kind]}</em>{change.text}</li>)}</ul>
      {draft.effects.map((effect) => <p key={effect} className={paper.quiet}>{effect}</p>)}
      {chat && added && <PaperToggle label="Tell the group chat" line="One message from you with what is new" on={tell} onChange={setTell} />}
    </PaperSheet>
  );
}
