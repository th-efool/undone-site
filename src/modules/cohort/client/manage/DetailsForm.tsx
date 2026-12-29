'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ImageIcon } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { LEVEL_NAMES, LEVELS, LIMITS, type Details, type DetailsPage, type DetailsPatch, type LessonsPage } from '@/src/modules/cohort/shared/manage';
import { lessonsOf } from '@/src/modules/cohort/shared/lessons';
import { Cover, Top, Waiting } from './parts';
import { useArea, useChange, useHead } from './useManage';
import styles from './Manage.module.css';

const lines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);
/** Lists are typed as text: one per line, search words with commas. */
const LANGUAGES = ['en', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'pl', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'ur', 'ta', 'te', 'id', 'vi', 'th', 'zh', 'ja', 'ko'];
const names = new Intl.DisplayNames('en', { type: 'language' });
/** Older cohorts may hold a word instead of a code. */
const languageName = (code: string) => { try { return names.of(code) ?? code; } catch { return code; } };

interface Typed { title: string; subtitle: string; description: string; coverImage: string | null; difficulty: Details['difficulty']; language: string; primaryTopic: string; tags: string; requirements: string; learningOutcomes: string }
const toTyped = (details: Details): Typed => ({
  title: details.title, subtitle: details.subtitle ?? '', description: details.description ?? '', coverImage: details.coverImage, difficulty: details.difficulty, language: details.language ?? '', primaryTopic: details.primaryTopic ?? '',
  tags: details.tags.join(', '), requirements: details.requirements.join('\n'), learningOutcomes: details.learningOutcomes.join('\n'),
});
const toDetails = (typed: Typed): Details => ({
  ...typed, title: typed.title.trim(), subtitle: typed.subtitle.trim() || null, description: typed.description.trim() || null, language: typed.language.trim() || null, primaryTopic: typed.primaryTopic.trim() || null,
  tags: typed.tags.split(',').map((tag) => tag.trim()).filter(Boolean), requirements: lines(typed.requirements), learningOutcomes: lines(typed.learningOutcomes),
});

export function DetailsForm() {
  const page = useArea<DetailsPage>('details');
  const { may } = useHead();
  if (!page.data) return <><Top title="Details" /><Waiting of={page} tall /></>;
  return may('edit') ? <Form page={page.data} /> : <><Top title="Details" line="Only the owner and co-managers change these." /><Preview typed={toTyped(page.data.details)} page={page.data} /></>;
}

function Form({ page }: { page: DetailsPage }) {
  const router = useRouter();
  const change = useChange<{ changeId: string | null; result: { seen: string } }>();
  // What the form started from. A newer version from elsewhere is taken in only while nothing is typed.
  const [base, setBase] = useState({ typed: toTyped(page.details), seen: page.seen });
  const [typed, setTyped] = useState(base.typed);
  const [picking, setPicking] = useState(false);
  const was = toDetails(base.typed);
  const now = toDetails(typed);
  const keys = (Object.keys(now) as (keyof Details)[]).filter((key) => JSON.stringify(now[key]) !== JSON.stringify(was[key]));
  const dirty = keys.length > 0;
  if (page.seen !== base.seen && !dirty && !change.isPending) { const fresh = { typed: toTyped(page.details), seen: page.seen }; setBase(fresh); setTyped(fresh.typed); }

  const guard = useRef(false);
  useEffect(() => { guard.current = dirty; }, [dirty]);
  useEffect(() => {
    const stay = (event: BeforeUnloadEvent) => { if (guard.current) event.preventDefault(); };
    // Links inside the app don't unload the page, so they are asked about here.
    const link = (event: MouseEvent) => {
      const to = (event.target as Element).closest?.('a[href]');
      if (guard.current && to && !event.ctrlKey && !event.metaKey && !window.confirm('Leave without saving?')) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('beforeunload', stay);
    document.addEventListener('click', link, true);
    return () => { window.removeEventListener('beforeunload', stay); document.removeEventListener('click', link, true); };
  }, []);

  const set = <K extends keyof Typed>(key: K) => (value: Typed[K]) => setTyped((before) => ({ ...before, [key]: value }));
  const save = () => change.mutate({ area: 'details', body: { patch: Object.fromEntries(keys.map((key) => [key, now[key]])) as DetailsPatch, seen: base.seen }, said: 'Saved. Everybody sees it now.' }, {
    onSuccess: (answer) => { setBase({ typed, seen: answer.result.seen }); router.refresh(); },
  });
  const text = (key: 'title' | 'subtitle' | 'primaryTopic' | 'tags', name: string, more: { hint?: string; max?: number; required?: boolean } = {}) => (
    <label className={styles.field}><span>{name}{more.hint && <small>{more.hint}</small>}</span><input value={typed[key]} maxLength={more.max} required={more.required} minLength={more.required ? 3 : undefined} onChange={(event) => set(key)(event.target.value)} /></label>
  );
  const area = (key: 'description' | 'requirements' | 'learningOutcomes', name: string, hint?: string) => (
    <label className={styles.field}><span>{name}{hint && <small>{hint}</small>}</span><textarea value={typed[key]} rows={key === 'description' ? 6 : 4} maxLength={LIMITS.description} onChange={(event) => set(key)(event.target.value)} /></label>
  );

  return (
    <>
      <Top title="Details" />
      <div className={styles.two}>
        <form id="details" className={styles.box} onSubmit={(event) => { event.preventDefault(); if (dirty && !change.isPending) save(); }}>
          <button type="button" className={styles.coverpick} onClick={() => setPicking(true)}><Cover pictures={typed.coverImage === base.typed.coverImage ? page.pictures : typed.coverImage ? [typed.coverImage] : []} painted={page.painted} /><span><b>Cover</b><small>Change the picture</small></span><ImageIcon aria-hidden="true" /></button>
          {text('title', 'Title', { max: LIMITS.title, required: true })}
          {text('subtitle', 'One line under it', { max: LIMITS.subtitle })}
          {area('description', 'What it is about')}
          {area('learningOutcomes', 'What people will learn', 'One per line')}
          {area('requirements', 'What they need first', 'One per line. Empty means nothing')}
          <fieldset className={styles.field}><legend>Level</legend><div className={styles.choice}>{LEVELS.map((level) => <label key={level}><input type="radio" name="level" checked={typed.difficulty === level} onChange={() => set('difficulty')(level)} /><span>{LEVEL_NAMES[level]}</span></label>)}</div></fieldset>
          <div className={styles.half}>{text('primaryTopic', 'Topic', { max: LIMITS.topic })}<label className={styles.field}><span>Language</span><select value={typed.language} onChange={(event) => set('language')(event.target.value)}><option value="">Not said</option>{(LANGUAGES.includes(typed.language) || !typed.language ? LANGUAGES : [typed.language, ...LANGUAGES]).map((code) => <option key={code} value={code}>{languageName(code)}</option>)}</select></label></div>
          {text('tags', 'Search words', { hint: 'With commas between them' })}
        </form>
        <Preview typed={typed} page={page} />
      </div>
      {dirty && (
        <div className={styles.dock} role="status"><span>Not saved yet</span><button type="button" onClick={() => setTyped(base.typed)}>Discard</button><button type="submit" form="details" data-main disabled={change.isPending}>{change.isPending ? 'Saving…' : 'Save'}</button></div>
      )}
      {picking && <CoverSheet page={page} now={typed.coverImage} onPick={(cover) => { set('coverImage')(cover); setPicking(false); }} onClose={() => setPicking(false)} />}
    </>
  );
}

/** What somebody who finds the cohort sees, and what a search engine shows. */
function Preview({ typed, page }: { typed: Typed; page: DetailsPage }) {
  const about = typed.subtitle.trim() || typed.description.trim();
  const { listed } = page.search;
  return (
    <aside className={styles.preview} aria-label="How it looks">
      <h2>How it looks</h2>
      <div>
        <Cover pictures={typed.coverImage === page.details.coverImage ? page.pictures : typed.coverImage ? [typed.coverImage] : []} painted={page.painted} />
        <h3>{typed.title || 'No title yet'}</h3>
        {about && <p>{about}</p>}
        <small>{page.lessons} {page.lessons === 1 ? 'lesson' : 'lessons'}{page.minutes > 0 && `, ${page.minutes} min`} · {LEVEL_NAMES[typed.difficulty]}</small>
      </div>
      <h2>In a search engine</h2>
      {listed
        ? <div className={styles.found}><small>Undone</small><b>{typed.title === page.details.title ? page.search.title : typed.title}</b><p>{typed.subtitle === (page.details.subtitle ?? '') && typed.description === (page.details.description ?? '') ? page.search.description : about}</p></div>
        : <p className={styles.quiet}>Not listed. Only cohorts open to everybody can be found by searching.</p>}
    </aside>
  );
}

function CoverSheet({ page, now, onPick, onClose }: { page: DetailsPage; now: string | null; onPick: (cover: string | null) => void; onClose: () => void }) {
  const lessons = useArea<LessonsPage>('lessons');
  const [address, setAddress] = useState(now?.startsWith('https://') ? now : '');
  const [problem, setProblem] = useState('');
  const [checking, setChecking] = useState(false);
  const videos = [...new Set(lessonsOf(lessons.data?.outline ?? []).flatMap((lesson) => lesson.videoId ?? []))].slice(0, 8);
  const own = () => {
    const url = address.trim();
    if (!/^https:\/\/\S+$/.test(url)) { setProblem('It has to start with https://'); return; }
    const image = new Image();
    setChecking(true);
    image.referrerPolicy = 'no-referrer';
    image.onload = () => { setChecking(false); if (image.naturalWidth < 320) setProblem('That picture is too small. It should be at least 320 wide.'); else onPick(url); };
    image.onerror = () => { setChecking(false); setProblem('No picture opens at this address.'); };
    image.src = url;
  };
  return (
    <PaperSheet title="Pick a cover" onClose={onClose} onSubmit={own} keep>
      <div className={styles.covers}>
        <button type="button" aria-pressed={!now} onClick={() => onPick(null)}><Cover pictures={[]} painted={page.painted} /><small>Our painting</small></button>
        {videos.map((video) => { const url = `https://i.ytimg.com/vi/${video}/maxresdefault.jpg`; return <button key={video} type="button" aria-pressed={now === url} aria-label="A picture from one of the videos" onClick={() => onPick(url)}><Cover pictures={[url, `https://i.ytimg.com/vi/${video}/mqdefault.jpg`]} painted={page.painted} /></button>; })}
      </div>
      <label className={styles.field}><span>Or the address of your own picture</span><input type="url" inputMode="url" value={address} placeholder="https://" aria-invalid={!!problem || undefined} aria-describedby="cover-problem" onChange={(event) => { setAddress(event.target.value); setProblem(''); }} /></label>
      <p id="cover-problem" className={styles.problem} role="alert">{problem}</p>
      <button type="submit" className={paper.main} disabled={checking || !address.trim()}>{checking ? 'Checking…' : 'Use this picture'}</button>
    </PaperSheet>
  );
}
