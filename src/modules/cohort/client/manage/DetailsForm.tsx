'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ImageIcon, Plus, X } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { LEVEL_NAMES, LEVELS, LIMITS, type Details, type DetailsPage, type DetailsPatch, type LessonsPage } from '@/src/modules/cohort/shared/manage';
import { lessonsOf } from '@/src/modules/cohort/shared/lessons';
import { Cover, Top, Waiting } from './parts';
import { useArea, useChange, useHead } from './useManage';
import styles from './Manage.module.css';

const kept = (list: string[]) => list.map((line) => line.trim()).filter(Boolean);
const LANGUAGES = ['en', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'pl', 'tr', 'ru', 'uk', 'ar', 'he', 'fa', 'hi', 'bn', 'ur', 'ta', 'te', 'id', 'vi', 'th', 'zh', 'ja', 'ko'];
const names = new Intl.DisplayNames('en', { type: 'language' });
/** Older cohorts may hold a word instead of a code. */
const languageName = (code: string) => { try { return names.of(code) ?? code; } catch { return code; } };

interface Typed { title: string; subtitle: string; description: string; coverImage: string | null; difficulty: Details['difficulty']; language: string; primaryTopic: string; tags: string[]; requirements: string[]; learningOutcomes: string[] }
const toTyped = (details: Details): Typed => ({
  title: details.title, subtitle: details.subtitle ?? '', description: details.description ?? '', coverImage: details.coverImage, difficulty: details.difficulty, language: details.language ?? '', primaryTopic: details.primaryTopic ?? '',
  tags: details.tags, requirements: details.requirements, learningOutcomes: details.learningOutcomes,
});
const toDetails = (typed: Typed): Details => ({
  ...typed, title: typed.title.trim(), subtitle: typed.subtitle.trim() || null, description: typed.description.trim() || null, language: typed.language.trim() || null, primaryTopic: typed.primaryTopic.trim() || null,
  tags: kept(typed.tags), requirements: kept(typed.requirements), learningOutcomes: kept(typed.learningOutcomes),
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
  const plain = (event: React.KeyboardEvent) => { if (event.key === 'Enter') event.preventDefault(); };
  const pictures = typed.coverImage === base.typed.coverImage ? page.pictures : typed.coverImage ? [typed.coverImage] : [];

  return (
    <>
      <Top title="Details" />
      <div className={styles.two}>
        <form id="details" className={styles.sheet} onSubmit={(event) => { event.preventDefault(); if (dirty && !change.isPending) save(); }}>
          <button type="button" className={styles.hero} onClick={() => setPicking(true)}><Cover pictures={pictures} painted={page.painted} /><span><ImageIcon aria-hidden="true" />Change the cover</span></button>
          <Grow className={styles.bigtitle} aria-label="Title" placeholder="Name of the cohort" value={typed.title} maxLength={LIMITS.title} required minLength={3} onKeyDown={plain} onChange={(event) => set('title')(oneLine(event.target.value))} />
          <Grow className={styles.under} aria-label="One line under the title" placeholder="One line that says who it is for" value={typed.subtitle} maxLength={LIMITS.subtitle} onKeyDown={plain} onChange={(event) => set('subtitle')(oneLine(event.target.value))} />
          <div className={styles.facts}>
            <div className={styles.choice} role="radiogroup" aria-label="Level">{LEVELS.map((level) => <label key={level}><input type="radio" name="level" checked={typed.difficulty === level} onChange={() => set('difficulty')(level)} /><span>{LEVEL_NAMES[level]}</span></label>)}</div>
            <label className={styles.fact}><span>Topic</span><input value={typed.primaryTopic} maxLength={LIMITS.topic} placeholder="None yet" onChange={(event) => set('primaryTopic')(event.target.value)} /></label>
            <label className={styles.fact}><span>Language</span><select value={typed.language} onChange={(event) => set('language')(event.target.value)}><option value="">Not said</option>{(LANGUAGES.includes(typed.language) || !typed.language ? LANGUAGES : [typed.language, ...LANGUAGES]).map((code) => <option key={code} value={code}>{languageName(code)}</option>)}</select></label>
          </div>
          <section><h2 id="about">What it is about</h2><Grow aria-labelledby="about" placeholder="A few sentences for somebody who has never heard of it" value={typed.description} maxLength={LIMITS.description} onChange={(event) => set('description')(event.target.value)} /></section>
          <section><h2>What people will learn</h2><Lines name="What people will learn" add="Add something they will learn" tick all={typed.learningOutcomes} onChange={set('learningOutcomes')} /></section>
          <section><h2>What they need first</h2><Lines name="What they need first" add="Add something they need" all={typed.requirements} onChange={set('requirements')} /></section>
          <section><h2>Search words</h2><Tags all={typed.tags} onChange={set('tags')} /></section>
        </form>
        <Preview typed={typed} page={page} search />
      </div>
      {dirty && (
        <div className={styles.dock} role="status"><span>Not saved yet</span><button type="button" onClick={() => setTyped(base.typed)}>Discard</button><button type="submit" form="details" data-main disabled={change.isPending}>{change.isPending ? 'Saving…' : 'Save'}</button></div>
      )}
      {picking && <CoverSheet page={page} now={typed.coverImage} onPick={(cover) => { set('coverImage')(cover); setPicking(false); }} onClose={() => setPicking(false)} />}
    </>
  );
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ');

/** A text that is as tall as its words. */
function Grow(props: React.ComponentProps<'textarea'>) {
  const box = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const node = box.current; if (node) { node.style.height = 'auto'; node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`; } };
  useLayoutEffect(fit, [props.value]);
  useEffect(() => { window.addEventListener('resize', fit); void document.fonts?.ready.then(fit); return () => window.removeEventListener('resize', fit); }, []);
  return <textarea ref={box} rows={1} {...props} />;
}

/** A list written line by line: Enter goes on, Backspace in an empty line takes it out, Alt and the arrows move it. */
function Lines({ name, add, tick, all, onChange }: { name: string; add: string; tick?: boolean; all: string[]; onChange: (all: string[]) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const [focus, setFocus] = useState<{ at: number } | null>(null);
  useEffect(() => { const field = focus && list.current?.querySelectorAll('textarea')[focus.at]; if (field) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); } }, [focus]);
  const put = (next: string[], at?: number) => { onChange(next.slice(0, LIMITS.items)); if (at !== undefined) setFocus({ at: Math.max(0, Math.min(at, LIMITS.items - 1)) }); };
  const keys = (event: React.KeyboardEvent, index: number) => {
    if (event.nativeEvent.isComposing) return;
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (event.key === 'Enter') { event.preventDefault(); if (all.length < LIMITS.items && all[index].trim()) put(all.toSpliced(index + 1, 0, ''), index + 1); }
    else if (event.key === 'Backspace' && !all[index]) { event.preventDefault(); put(all.toSpliced(index, 1), index - 1); }
    else if (by && event.altKey && index + by >= 0 && index + by < all.length) { event.preventDefault(); put(all.toSpliced(index, 1).toSpliced(index + by, 0, all[index]), index + by); }
  };
  // Several lines pasted at once become several entries.
  const write = (index: number, text: string) => { const some = text.split('\n').map((line) => line.slice(0, LIMITS.item)).filter((line, at, lines) => line.trim() || lines.length === 1); put(all.toSpliced(index, 1, ...(some.length ? some : [''])), some.length > 1 ? index + some.length - 1 : undefined); };
  return (
    <div className={styles.lines}>
      <ul ref={list}>{all.map((line, index) => <li key={index}>{tick ? <Check aria-hidden="true" /> : <i aria-hidden="true" />}<Grow aria-label={`${name}, ${index + 1}`} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" value={line} onKeyDown={(event) => keys(event, index)} onChange={(event) => write(index, event.target.value)} /><button type="button" className={styles.dots} aria-label={`Take out: ${line || 'empty line'}`} onClick={() => put(all.toSpliced(index, 1))}><X aria-hidden="true" /></button></li>)}</ul>
      {all.length < LIMITS.items && <button type="button" className={styles.addhere} onClick={() => put([...all, ''], all.length)}><Plus aria-hidden="true" />{add}</button>}
    </div>
  );
}

function Tags({ all, onChange }: { all: string[]; onChange: (all: string[]) => void }) {
  const [text, setText] = useState('');
  const add = (typed: string) => { const more = kept(typed.split(',')).map((tag) => tag.slice(0, LIMITS.tag)); if (more.length) onChange([...new Set([...all, ...more])].slice(0, LIMITS.tags)); setText(''); };
  return (
    <ul className={styles.chips} data-tags>
      {all.map((tag) => <li key={tag}>{tag}<button type="button" aria-label={`Take out ${tag}`} onClick={() => onChange(all.filter((one) => one !== tag))}><X aria-hidden="true" /></button></li>)}
      {all.length < LIMITS.tags && <li><input value={text} maxLength={300} aria-label="Add a search word" placeholder="Add a word, then Enter" onChange={(event) => (event.target.value.includes(',') ? add(event.target.value) : setText(event.target.value))} onBlur={() => add(text)}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(text); } if (event.key === 'Backspace' && !text && all.length) onChange(all.slice(0, -1)); }} /></li>}
    </ul>
  );
}

/** What somebody who finds the cohort sees, and what a search engine shows. */
function Preview({ typed, page, search }: { typed: Typed; page: DetailsPage; /** Only the search engine: the form shows the rest itself. */ search?: boolean }) {
  const about = typed.subtitle.trim() || typed.description.trim();
  const { listed } = page.search;
  return (
    <aside className={styles.preview} aria-label="How it looks">
      {!search && <><h2>How it looks</h2>
      <div>
        <Cover pictures={typed.coverImage === page.details.coverImage ? page.pictures : typed.coverImage ? [typed.coverImage] : []} painted={page.painted} />
        <h3>{typed.title || 'No title yet'}</h3>
        {about && <p>{about}</p>}
        <small>{page.lessons} {page.lessons === 1 ? 'lesson' : 'lessons'}{page.minutes > 0 && `, ${page.minutes} min`} · {LEVEL_NAMES[typed.difficulty]}</small>
      </div></>}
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
