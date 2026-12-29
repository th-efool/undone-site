'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BookOpen, ChevronRight, Eye, PencilLine, Plug, Sparkles, UserPlus, type LucideIcon } from 'lucide-react';
import { managePath, STATE_NAMES, STATES, type Numbers, type OverviewPage } from '@/src/modules/cohort/shared/manage';
import { PLACES } from './ManageFrame';
import { Act, Changes, Requests, Top, Waiting } from './parts';
import { useArea, useHead } from './useManage';
import styles from './Manage.module.css';

const ICONS: Record<string, LucideIcon> = { draft: BookOpen, empty: BookOpen, stop: BookOpen, offline: Plug, invite: UserPlus, about: PencilLine, outcomes: PencilLine };
const people = (count: number) => `${count.toLocaleString('en')} ${count === 1 ? 'person' : 'people'}`;

export function Overview() {
  const { id, title, status } = useHead();
  const router = useRouter();
  const page = useArea<OverviewPage>('overview');
  const { numbers, next = [], latest = [], requests = [] } = page.data ?? {};
  const shown = status === 'live' || status === 'private';
  return (
    <>
      <Top title={title}>{shown && <Act Icon={Eye} onClick={() => router.push(`/cohort/${encodeURIComponent(id)}/overview`)}>See it as a member</Act>}</Top>
      {!numbers && <Waiting of={page} />}
      <Requests all={requests} />
      {next.length > 0 && (
        <ul className={styles.next}>
          {next.map(({ key, title: name, line, to }) => { const Icon = ICONS[key] ?? BookOpen; return <li key={key} data-kind={key}><i aria-hidden="true"><Icon /></i><div><Link href={to}>{name}</Link><p>{line}</p></div><ArrowRight aria-hidden="true" /></li>; })}
        </ul>
      )}
      {numbers && numbers.joined > 0 && <Going numbers={numbers} />}
      {numbers && numbers.started > 0 && numbers.lessons.length > 0 && <TheWay lessons={numbers.lessons} />}
      <nav className={styles.hub} aria-label="Manage this cohort">
        {PLACES.slice(1).map(({ path, name, line, Icon }) => <Link key={path} href={managePath(id, path)}><Icon aria-hidden="true" /><span>{name}<small>{line}</small></span><ChevronRight aria-hidden="true" /></Link>)}
      </nav>
      {latest.length > 0 && <section className={styles.box}><header><h2>Lately</h2><Link href={managePath(id, 'history')}>All changes</Link></header><Changes lines={latest} short /></section>}
    </>
  );
}

/** Everybody in one bar, by how they are doing. Each part opens those people. */
function Going({ numbers: { joined, joinedWeek, states, weeks } }: { numbers: Numbers }) {
  const { id } = useHead();
  const parts = STATES.filter((state) => states[state] > 0);
  const most = Math.max(1, ...weeks);
  const last = weeks[weeks.length - 1];
  return (
    <section className={styles.going}>
      <div>
        <p className={styles.big}><b>{joined.toLocaleString('en')}</b> {joined === 1 ? 'learner' : 'learners'}{joinedWeek > 0 && <span>{joinedWeek} new this week</span>}</p>
        <div className={styles.shares} aria-hidden="true">{parts.map((state) => <i key={state} data-state={state} style={{ flexGrow: states[state] }} />)}{states.private > 0 && <i style={{ flexGrow: states.private }} />}</div>
        <ul className={styles.states}>
          {STATES.map((state) => <li key={state} data-state={state}>{states[state] > 0 ? <Link href={`${managePath(id, 'people')}?state=${state}`}><b>{states[state].toLocaleString('en')}</b>{STATE_NAMES[state]}</Link> : <span><b>0</b>{STATE_NAMES[state]}</span>}</li>)}
        </ul>
        {states.private > 0 && <p className={styles.quiet}>{people(states.private)} {states.private === 1 ? 'keeps' : 'keep'} their days to themselves.</p>}
      </div>
      {weeks.some(Boolean) && (
        <figure className={styles.weeks}>
          <figcaption><b>{last.toLocaleString('en')}</b> finished something in the last seven days</figcaption>
          <div role="img" aria-label={`Week by week, oldest first: ${weeks.join(', ')}`}>{weeks.map((count, index) => <span key={index} title={`${people(count)}, ${index === weeks.length - 1 ? 'the last seven days' : `${weeks.length - 1 - index} ${weeks.length - 1 - index === 1 ? 'week' : 'weeks'} before`}`}><i style={{ height: `${(count / most) * 100}%` }} /></span>)}</div>
          <small><span>8 weeks ago</span><span>now</span></small>
        </figure>
      )}
    </section>
  );
}

type Stop = Numbers['lessons'][number];
/** One column a lesson, in order: how many opened it, how many finished it. The place most people went quiet at stands out and is explained already. */
function TheWay({ lessons }: { lessons: Stop[] }) {
  const { id, may } = useHead();
  const most = Math.max(1, ...lessons.map((lesson) => lesson.opened));
  const worst = lessons.reduce((top, lesson) => (lesson.stopped > top.stopped ? lesson : top), lessons[0]);
  const marked = worst.stopped >= 3 ? worst.id : null;
  const [picked, setPicked] = useState<string | null>(null);
  const on = lessons.find((lesson) => lesson.id === (picked ?? marked)) ?? lessons[0];
  const strip = useRef<HTMLDivElement>(null);
  // In a long cohort the marked one may be out of sight.
  useEffect(() => { const box = strip.current; const one = box?.querySelector<HTMLElement>('[aria-pressed=true]'); if (box && one) box.scrollLeft = one.offsetLeft - box.clientWidth / 2; }, []);
  const seasons = [...Map.groupBy(lessons, (lesson) => lesson.season)];
  const keys = (event: React.KeyboardEvent) => {
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const next = by && lessons[lessons.indexOf(on) + by];
    if (!next) return;
    event.preventDefault();
    setPicked(next.id);
    strip.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus();
  };
  return (
    <section className={styles.box}>
      <header><h2>The way through</h2><p className={styles.key}><i />opened<i data-done />finished</p></header>
      <div ref={strip} className={styles.way} role="group" aria-label="Lessons in order" onKeyDown={keys}>
        {seasons.map(([season, some], row) => (
          <div key={`${season}${row}`} style={{ flexGrow: some.length }}>
            <div>
              {some.map((lesson) => (
                <button key={lesson.id} type="button" data-id={lesson.id} data-marked={lesson.id === marked || undefined} tabIndex={lesson.id === on.id ? 0 : -1} aria-pressed={lesson.id === on.id} aria-label={`${lesson.title}: ${lesson.opened} opened it, ${lesson.finished} finished it, ${lesson.stopped} went quiet`} onClick={() => setPicked(lesson.id)}>
                  <i style={{ height: `${(lesson.opened / most) * 100}%` }}><i style={{ height: `${lesson.opened ? Math.min(100, (lesson.finished / lesson.opened) * 100) : 0}%` }} /></i>
                </button>
              ))}
            </div>
            <small title={season}>{season}</small>
          </div>
        ))}
      </div>
      <div className={styles.told} data-marked={on.id === marked || undefined} aria-live="polite">
        <div>
          <b>{on.title}</b>
          <p>{on.opened ? `${on.finished.toLocaleString('en')} of ${on.opened.toLocaleString('en')} who opened it finished it.` : 'Nobody has opened it yet.'}{on.stopped > 0 && <strong> {people(on.stopped)} went quiet here.</strong>}</p>
        </div>
        <span><Link href={`${managePath(id, 'lessons')}#${encodeURIComponent(on.id)}`}><BookOpen aria-hidden="true" />{may('edit') ? 'Open the lesson' : 'See it in the list'}</Link><Link href={`${managePath(id, 'feed')}#${encodeURIComponent(on.id)}`}><Sparkles aria-hidden="true" />See its pieces</Link></span>
      </div>
    </section>
  );
}
