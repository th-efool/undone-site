'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Plus, Search } from 'lucide-react';
import { PaperMenu } from '@/src/client/components/ui/PaperMenu';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { useToast } from '@/src/client/hooks/useToast';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { ago } from '@/src/modules/social/shared/ago';
import { Face } from '@/src/modules/social/shared/face/Face';
import type { NoteRecord } from '@/src/modules/notes/shared/personal-workspace/contracts';
import { NotePreview, type SceneElement } from '@/src/modules/notes/client/notes/components/NotePreview/NotePreview';
import type { NoteDocument } from '@/src/modules/notes/client/notes/models/notes.models';
import { notesRepository } from '@/src/modules/notes/client/notes/repositories/notes.repository';
import { LocalWorkspace } from '@/src/modules/notes/client/personal-workspace/local/facade';
import { shareApi } from '@/src/modules/notes/client/sharing/api';
import { sharingOf, useNoteSharing } from '@/src/modules/notes/client/sharing/noteSharing';
import { SHARE_LIMITS, sharedPath, shownTitle, type ArchiveNote } from '../sharing';
import styles from './Archives.module.css';

const SHOWN = [['newest', 'Newest'], ['saved', 'Most saved'], ['yours', 'Yours']] as const;
type Shown = (typeof SHOWN)[number][0];

const WEEK = 7 * 86_400_000;
function when(at: string): string {
  const date = new Date(at);
  if (Date.now() - date.getTime() < WEEK) { const words = ago(at); return words[0].toUpperCase() + words.slice(1); }
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(date.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}

/** The notes people in a cohort share with each other. */
export function Archives({ cohortId, runs, guest }: { cohortId: string; runs: boolean; guest: boolean }) {
  const [shown, setShown] = useState<Shown>('newest');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState<{ note: ArchiveNote; at: HTMLElement; sure?: boolean } | null>(null);
  const queryClient = useQueryClient();
  const toast = useToast();

  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const { data, error, isPending, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ['cohort-archives', cohortId, shown, q],
    queryFn: ({ pageParam }) => shareApi.archives(cohortId, { sort: shown === 'saved' ? 'saved' : 'newest', q, page: String(pageParam), ...(shown === 'yours' && { mine: '1' }) }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (pages.length * SHARE_LIMITS.page < last.total ? pages.length : undefined),
    placeholderData: keepPreviousData, staleTime: 0,
  });
  const refresh = () => Promise.all(['cohort-archives', 'cohort-viewer'].map((key) => queryClient.invalidateQueries({ queryKey: [key, cohortId] })));
  const takeOut = useMutation({ mutationFn: (note: ArchiveNote) => shareApi.takeOut(note.id, cohortId), onSettled: refresh, onError: (failure) => toast.error(failure.message) });

  const total = data?.pages.at(-1)?.total ?? 0;
  // A note shared meanwhile moves the pages by one.
  const notes = [...new Map(data?.pages.flatMap((page) => page.notes).map((note) => [note.id, note])).values()];
  const add = !guest && <button type="button" className={styles.share} onClick={() => setPicking(true)}><Plus aria-hidden="true" /><span>Share<span className={styles.wide}> a note</span></span></button>;
  const picker = picking && <Picker cohortId={cohortId} onClose={() => setPicking(false)} onShared={refresh} />;

  if (isPending) return <div className={styles.waiting} role="status" aria-label="Loading" />;
  if (error && !data) return <p className={styles.line} role="alert">{error.message}</p>;
  if (!total && shown !== 'yours' && !q && !text) return <><div className={styles.empty}><h2>No notes yet</h2>{add}</div>{picker}</>;

  return (
    <section className={styles.archives} aria-label="Archives">
      <div className={styles.head}>
        <div className={styles.pills}>
          {SHOWN.filter(([id]) => id !== 'yours' || !guest).map(([id, label]) => <button key={id} type="button" aria-pressed={shown === id} onClick={() => setShown(id)}>{label}</button>)}
        </div>
        <label className={styles.search}><Search aria-hidden="true" /><input type="search" value={text} placeholder="Search notes" aria-label="Search notes" maxLength={100} onChange={(event) => setText(event.target.value)} /></label>
        {add}
      </div>
      {notes.length ? (
        <ul className={styles.notes}>
          {notes.map((note) => (
            <li key={note.id}>
              <Tile note={note} />
              {(note.mine ? !guest : runs) && <button type="button" className={styles.more} aria-haspopup="menu" aria-label={`Options for ${shownTitle(note)}`} onClick={(event) => setMenu({ note, at: event.currentTarget })}><MoreHorizontal aria-hidden="true" /></button>}
            </li>
          ))}
        </ul>
      ) : <p className={styles.line}>{q ? 'Nothing found' : 'Nothing yet'}</p>}
      {hasNextPage && <button type="button" className={styles.next} disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>Show {Math.min(SHARE_LIMITS.page, total - notes.length)} more</button>}
      {menu && (
        <PaperMenu key={menu.sure ? 'sure' : 'first'} at={menu.at} label={shownTitle(menu.note)} onClose={() => setMenu((now) => (now === menu ? null : now))} items={[
          menu.note.mine ? { label: 'Stop sharing', onPick: () => takeOut.mutate(menu.note) }
            : menu.sure ? { label: 'Take down for good', danger: true, onPick: () => takeOut.mutate(menu.note) }
              : { label: 'Take down', danger: true, onPick: () => setMenu({ ...menu, sure: true }) },
        ]} />
      )}
      {picker}
    </section>
  );
}

/** The whole page of the note. One with nothing drawn has its title written there instead of below. */
function Tile({ note }: { note: ArchiveNote }) {
  const [broken, setBroken] = useState(false);
  const drawn = note.preview && !broken;
  return (
    <Link href={sharedPath(note.id)} prefetch={false}>
      <span className={styles.page}>
        {/* eslint-disable-next-line @next/next/no-img-element -- small already, and only for whoever may read the note */}
        {drawn ? <img src={apiUrl(note.preview!)} alt="" loading="lazy" onError={() => setBroken(true)} /> : <span>{shownTitle(note)}</span>}
      </span>
      <span className={styles.about}>
        <Face person={note.owner} className={styles.face} />
        <span>{drawn && <b>{shownTitle(note)}</b>}<small>{[note.owner.name, when(note.sharedAt), note.saves > 0 && `${note.saves.toLocaleString('en')} ${note.saves === 1 ? 'save' : 'saves'}`].filter(Boolean).join(' · ')}</small></span>
      </span>
    </Link>
  );
}

const STEP = 30;
type Own = { note: NoteDocument; elements: SceneElement[] };

/** One of my own notes, from this device. */
function Picker({ cohortId, onClose, onShared }: { cohortId: string; onClose: () => void; onShared: () => void }) {
  const userId = useSession().data?.user?.id ?? null;
  const router = useRouter();
  const sharing = useNoteSharing(userId);
  const [own, setOwn] = useState<Own[] | null>(null);
  const [most, setMost] = useState(STEP);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    void (async () => {
      const { notes } = await notesRepository.load(userId);
      const records = new Map((await LocalWorkspace.getLocalWorkspace(userId).getRepository().getAllNotes<NoteRecord>()).map((record) => [record.id, record]));
      const live = notes.filter((note) => !note.archived).map((note) => ({ ...note, updatedAt: records.get(note.id)?.updatedAt ?? note.updatedAt })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      if (!current) return;
      if (!live.length) { router.push('/notes'); return; }
      setOwn(live.map((note) => {
        const record = records.get(note.id);
        const elements = record?.contentType === 'canvas' ? (record.canvasData.elements as unknown as SceneElement[]).filter((element) => !element.isDeleted).slice(0, 200) : [];
        return { note, elements };
      }));
    })().catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [userId, router]);

  const share = useMutation({
    mutationFn: (noteId: string) => sharingOf(userId!).addCohort(noteId, cohortId),
    onSuccess: () => { onShared(); onClose(); },
  });
  const open = own?.filter(({ note }) => { const state = sharing.notes.get(note.id); return !state?.cohorts.includes(cohortId) && !state?.hidden.includes(cohortId); });
  const problem = share.error?.message ?? (failed ? 'Your notes didn’t open. Try again.' : null);

  return (
    <PaperSheet title="Share a note" onClose={onClose}>
      {problem && <p role="alert">{problem}</p>}
      {Boolean(open?.length) && <p>{sharing.cohorts.find(({ id }) => id === cohortId)?.public ? 'Anyone can join this cohort and read it. ' : ''}They also see what you change later.</p>}
      {!own || !sharing.ready ? !failed && <p role="status">Opening…</p> : open?.length ? (
        <ul className={styles.own} aria-busy={share.isPending}>
          {open.slice(0, most).map(({ note, elements }) => (
            <li key={note.id}>
              <button type="button" disabled={share.isPending} onClick={() => share.mutate(note.id)}>
                <NotePreview note={note} elements={elements} className={styles.small} />
                <span><b>{note.title.trim() || 'Untitled Note'}</b><small>{share.isPending && share.variables === note.id ? 'Sharing…' : when(note.updatedAt)}</small></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <Link className={paper.main} href="/notes">Write a new one</Link>}
      {open && open.length > most && <button type="button" className={paper.plain} onClick={() => setMost(most + STEP)}>Show more</button>}
    </PaperSheet>
  );
}
