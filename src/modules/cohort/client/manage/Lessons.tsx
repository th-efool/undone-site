'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, BookOpenText, Eye, EyeOff, FolderInput, GripVertical, Layers, PencilLine, Plus, Sparkles, SquarePlay, Trash2 } from 'lucide-react';
import { PaperMenu, type MenuItem } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { PaperToggle } from '@/src/client/components/ui/PaperToggle';
import { useToast } from '@/src/client/hooks/useToast';
import { applyLessonOp, isAdd, LessonProblem, type AddOp, type LessonOp } from '@/src/modules/cohort/shared/lessons';
import { managePath, type DraftLesson, type LessonChangeKind, type LessonsPage, type Outline } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { AddSheet, EditSheet, NameSheet } from './LessonSheets';
import { Dots, Empty, Swipe, Top, Waiting } from './parts';
import { areaKey, areaPath, ask, useArea, useChange, useHead, type Failure } from './useManage';
import styles from './Manage.module.css';

const TAGS: Record<LessonChangeKind, string> = { added: 'New', removed: 'Deleted', hidden: 'Hidden', shown: 'Shown', renamed: 'Title', moved: 'Moved', rewritten: 'Text' };
type Open = { kind: 'add'; how: AddOp['do']; seasonId: string } | { kind: 'edit'; lesson: DraftLesson } | { kind: 'season'; id?: string; title: string } | { kind: 'to'; lesson: DraftLesson } | { kind: 'publish' } | { kind: 'drop' };

/** Steps show at once and are sent one after another, each on top of the draft the one before left. */
function useSteps(page: LessonsPage | undefined) {
  const { id } = useHead();
  const client = useQueryClient();
  const toast = useToast();
  const queue = useRef<{ last: Promise<unknown>; waiting: number; revision: number | null }>({ last: Promise.resolve(), waiting: 0, revision: null });
  const [busy, setBusy] = useState(false);
  const key = areaKey(id, 'lessons', {});
  const step = async (steps: LessonOp[]): Promise<boolean> => {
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
    if (!line.waiting) { await client.invalidateQueries({ queryKey: ['manage'] }); setBusy(false); }
    return done;
  };
  return { step, busy };
}

export function Lessons() {
  const { id } = useHead();
  const router = useRouter();
  const page = useArea<LessonsPage>('lessons');
  const { step, busy } = useSteps(page.data);
  const change = useChange();
  const [open, setOpen] = useState<Open | null>(null);
  const [menu, setMenu] = useState<{ at: HTMLElement; seasonId: string } | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const close = () => setOpen(null);
  if (!page.data) return <><Top title="Lessons" /><Waiting of={page} tall /></>;
  const { outline, draft, used, canEdit, chat } = page.data;

  const place = (lessonId: string) => { const season = outline.find((one) => one.lessons.some((lesson) => lesson.id === lessonId))!; return { season, index: season.lessons.findIndex((lesson) => lesson.id === lessonId) }; };
  const drop = (seasonId: string, index: number) => {
    if (held) {
      const from = place(held);
      const at = from.season.id === seasonId && from.index < index ? index - 1 : index;
      if (from.season.id !== seasonId || from.index !== at) void step([{ do: 'move-lesson', lessonId: held, seasonId, at }]);
    }
    setHeld(null); setOver(null);
  };
  const lessonMenu = (lesson: DraftLesson): (MenuItem | false)[] => {
    const { season, index } = place(lesson.id);
    const row = outline.indexOf(season);
    const up = (): LessonOp => (index > 0 ? { do: 'move-lesson', lessonId: lesson.id, seasonId: season.id, at: index - 1 } : { do: 'move-lesson', lessonId: lesson.id, seasonId: outline[row - 1].id });
    const down = (): LessonOp => (index < season.lessons.length - 1 ? { do: 'move-lesson', lessonId: lesson.id, seasonId: season.id, at: index + 1 } : { do: 'move-lesson', lessonId: lesson.id, seasonId: outline[row + 1].id, at: 0 });
    return [
      { label: 'Edit', icon: PencilLine, onPick: () => setOpen({ kind: 'edit', lesson }) },
      { label: 'Move up', icon: ArrowUp, disabled: !index && !row, onPick: () => void step([up()]) },
      { label: 'Move down', icon: ArrowDown, disabled: index === season.lessons.length - 1 && row === outline.length - 1, onPick: () => void step([down()]) },
      outline.length > 1 && { label: 'Move to another season', icon: FolderInput, onPick: () => setOpen({ kind: 'to', lesson }) },
      !lesson.isNew && { label: 'See its scores', icon: Sparkles, onPick: () => router.push(`${managePath(id, 'feed')}#${encodeURIComponent(lesson.id)}`) },
      'line',
      { label: lesson.hidden ? 'Show again' : 'Hide', icon: lesson.hidden ? Eye : EyeOff, onPick: () => void step([{ do: lesson.hidden ? 'show-lesson' : 'hide-lesson', lessonId: lesson.id }]) },
      // Somebody learned from it: hiding is the only way, so deleting is not offered.
      !used.includes(lesson.id) && { label: 'Delete', icon: Trash2, danger: true, onPick: () => void step([{ do: 'delete-lesson', lessonId: lesson.id }]) },
    ];
  };

  return (
    <>
      <Top title="Lessons">{canEdit && outline.length > 0 && <button type="button" className={styles.button} data-quiet aria-haspopup="menu" onClick={(event) => setMenu({ at: event.currentTarget, seasonId: outline[outline.length - 1].id })}><Plus aria-hidden="true" />Add a lesson</button>}</Top>
      {draft?.stale && <div className={styles.note} role="alert"><p>The live lessons changed after this draft was started, so it can’t be published any more.</p><button type="button" className={paper.soft} onClick={() => setOpen({ kind: 'drop' })}>Discard the draft</button></div>}
      {!outline.length && <Empty picture="books-lamp" title="No lessons yet" line="Lessons live in seasons. Start with the first one.">{canEdit && <button type="button" className={paper.main} onClick={() => setOpen({ kind: 'season', title: '' })}>Add a season</button>}</Empty>}
      {outline.map((season, row) => (
        <section key={season.id} className={styles.season} aria-label={season.title}>
          <header>
            <h2>{season.title}</h2>
            {canEdit && <button type="button" className={styles.dots} aria-haspopup="menu" aria-label={`Add a lesson to ${season.title}`} onClick={(event) => setMenu({ at: event.currentTarget, seasonId: season.id })}><Plus aria-hidden="true" /></button>}
            {canEdit && <Dots label={season.title} items={[
              { label: 'Rename', icon: PencilLine, onPick: () => setOpen({ kind: 'season', id: season.id, title: season.title }) },
              { label: 'Move up', icon: ArrowUp, disabled: !row, onPick: () => void step([{ do: 'move-season', seasonId: season.id, at: row - 1 }]) },
              { label: 'Move down', icon: ArrowDown, disabled: row === outline.length - 1, onPick: () => void step([{ do: 'move-season', seasonId: season.id, at: row + 1 }]) },
              !season.lessons.some((lesson) => used.includes(lesson.id)) && 'line',
              !season.lessons.some((lesson) => used.includes(lesson.id)) && { label: season.lessons.length ? 'Delete with its lessons' : 'Delete', icon: Trash2, danger: true, onPick: () => void step([{ do: 'remove-season', seasonId: season.id }]) },
            ]} />}
          </header>
          <ol onDragOver={canEdit && held ? (event) => event.preventDefault() : undefined} onDrop={(event) => { event.preventDefault(); drop(season.id, season.lessons.length); }}>
            {season.lessons.map((lesson, index) => (
              <li key={lesson.id} data-hidden={lesson.hidden || undefined} data-held={held === lesson.id || undefined} data-over={over === lesson.id || undefined} draggable={canEdit}
                onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', lesson.title); setHeld(lesson.id); }} onDragEnd={() => { setHeld(null); setOver(null); }}
                onDragOver={held ? (event) => { event.preventDefault(); if (over !== lesson.id) setOver(lesson.id); } : undefined} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); drop(season.id, index); }}>
                <Swipe actions={canEdit ? [{ label: lesson.hidden ? 'Show' : 'Hide', onPick: () => void step([{ do: lesson.hidden ? 'show-lesson' : 'hide-lesson', lessonId: lesson.id }]) }, { label: 'Edit', onPick: () => setOpen({ kind: 'edit', lesson }) }] : []}>
                  <div className={styles.lesson}>
                    {canEdit && <GripVertical className={styles.grip} aria-hidden="true" />}
                    <Still lesson={lesson} />
                    <div>
                      {canEdit ? <button type="button" onClick={() => setOpen({ kind: 'edit', lesson })}>{lesson.title}</button> : <b>{lesson.title}</b>}
                      <small>{lesson.hidden && <em>Hidden</em>}{lesson.isNew && <em data-new>New</em>}{plural(lesson.pieces, 'piece')}, {lesson.minutes} min</small>
                    </div>
                    {canEdit && <Dots label={lesson.title} items={lessonMenu(lesson)} />}
                  </div>
                </Swipe>
              </li>
            ))}
            {!season.lessons.length && <li className={styles.nothing}>{held ? 'Drop it here' : 'Nothing in this season yet'}</li>}
          </ol>
        </section>
      ))}
      {canEdit && outline.length > 0 && <button type="button" className={styles.more} onClick={() => setOpen({ kind: 'season', title: '' })}><Layers aria-hidden="true" />Add a season</button>}

      {draft && !draft.stale && draft.changes.length > 0 && (
        <div className={styles.dock} role="status"><span>{plural(draft.changes.length, 'change')}<small> nobody sees yet</small></span><button type="button" onClick={() => setOpen({ kind: 'drop' })}>Discard</button><button type="button" data-main disabled={busy} onClick={() => setOpen({ kind: 'publish' })}>{busy ? 'Saving…' : 'Look and publish'}</button></div>
      )}
      {menu && <PaperMenu at={menu.at} label="Add a lesson" onClose={() => setMenu(null)} items={[
        { label: 'Something to read', icon: BookOpenText, onPick: () => setOpen({ kind: 'add', how: 'add-reading', seasonId: menu.seasonId }) },
        { label: 'A YouTube video', icon: SquarePlay, onPick: () => setOpen({ kind: 'add', how: 'add-video', seasonId: menu.seasonId }) },
        { label: 'From one of my drafts', icon: Layers, onPick: () => setOpen({ kind: 'add', how: 'add-from-studio', seasonId: menu.seasonId }) },
      ]} />}

      {open?.kind === 'add' && <AddSheet how={open.how} seasonId={open.seasonId} seasons={outline} onAdd={(op) => step([op])} onClose={close} />}
      {open?.kind === 'edit' && <EditSheet lesson={open.lesson} onSave={step} onClose={close} />}
      {open?.kind === 'season' && <NameSheet title={open.id ? 'Rename the season' : 'New season'} value={open.title} onClose={close} onSave={(title) => { close(); void step([open.id ? { do: 'rename-season', seasonId: open.id, title } : { do: 'add-season', title }]); }} />}
      {open?.kind === 'to' && (
        <PaperSheet title="Move to" size="medium" onClose={close}>
          <ul className={styles.options}>{outline.filter((season) => !season.lessons.some((lesson) => lesson.id === open.lesson.id)).map((season) => <li key={season.id}><button type="button" onClick={() => { close(); void step([{ do: 'move-lesson', lessonId: open.lesson.id, seasonId: season.id }]); }}><b>{season.title}</b><small>{plural(season.lessons.length, 'lesson')}</small></button></li>)}</ul>
        </PaperSheet>
      )}
      {open?.kind === 'publish' && draft && <PublishSheet draft={draft} chat={chat} busy={change.isPending} onClose={close} onPublish={(tell) => change.mutate({ area: 'lessons', body: { do: 'publish', revision: draft.revision, tell }, said: 'Published. Everybody sees it now.' }, { onSuccess: close })} />}
      {open?.kind === 'drop' && draft && (
        <PaperSheet title="Discard these changes?" size="medium" onClose={close} footer={<><button type="button" className={paper.soft} onClick={close}>Keep them</button><button type="button" className={paper.danger} disabled={change.isPending} onClick={() => change.mutate({ area: 'lessons', body: { do: 'drop', revision: draft.revision }, said: 'Discarded. Nothing was live.' }, { onSuccess: close })}>Discard</button></>}>
          <p className={paper.lead}>{draft.changes.length > 0 ? `${plural(draft.changes.length, 'change')} by ${draft.by} ${draft.changes.length === 1 ? 'is' : 'are'} gone for good.` : 'The draft is gone for good.'} What learners see stays as it is.</p>
        </PaperSheet>
      )}
    </>
  );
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
