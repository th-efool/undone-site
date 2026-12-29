'use client';

import Link from 'next/link';
import { ArrowRight, BookOpen, ChevronRight, Eye, PencilLine, Plug, UserPlus, type LucideIcon } from 'lucide-react';
import { managePath, type OverviewPage } from '@/src/modules/cohort/shared/manage';
import { PLACES } from './ManageFrame';
import { Changes, Requests, Top, Waiting } from './parts';
import { useArea, useHead } from './useManage';
import styles from './Manage.module.css';

const ICONS: Record<string, LucideIcon> = { draft: BookOpen, empty: BookOpen, stop: BookOpen, offline: Plug, invite: UserPlus, about: PencilLine, outcomes: PencilLine };

export function Overview() {
  const { id, title, status } = useHead();
  const page = useArea<OverviewPage>('overview');
  const { numbers, next = [], latest = [], requests = [] } = page.data ?? {};
  const shown = status === 'live' || status === 'private';
  return (
    <>
      <Top title={title}>{shown && <Link className={styles.button} data-quiet href={`/cohort/${encodeURIComponent(id)}/overview`}><Eye aria-hidden="true" />See it as a member</Link>}</Top>
      {!numbers && <Waiting of={page} />}
      <Requests all={requests} />
      {next.length > 0 && (
        <ul className={styles.next}>
          {next.map(({ key, title: name, line, to }) => { const Icon = ICONS[key] ?? BookOpen; return <li key={key} data-kind={key}><i aria-hidden="true"><Icon /></i><div><Link href={to}>{name}</Link><p>{line}</p></div><ArrowRight aria-hidden="true" /></li>; })}
        </ul>
      )}
      {numbers && (
        <dl className={styles.numbers}>
          <div><dd>{numbers.joined.toLocaleString('en')}</dd><dt>{numbers.joined === 1 ? 'learner' : 'learners'}{numbers.joinedWeek > 0 && <small>{numbers.joinedWeek} new this week</small>}</dt></div>
          <div><dd>{numbers.learning.toLocaleString('en')}</dd><dt>learned this week</dt></div>
          <div><dd>{numbers.finished.toLocaleString('en')}</dd><dt>finished everything</dt></div>
        </dl>
      )}
      <nav className={styles.hub} aria-label="Manage this cohort">
        {PLACES.slice(1).map(({ path, name, line, Icon }) => <Link key={path} href={managePath(id, path)}><Icon aria-hidden="true" /><span>{name}<small>{line}</small></span><ChevronRight aria-hidden="true" /></Link>)}
      </nav>
      {numbers && numbers.started > 0 && numbers.lessons.length > 0 && <Stops numbers={numbers} />}
      {latest.length > 0 && <section className={styles.box}><header><h2>Lately</h2><Link href={managePath(id, 'history')}>All changes</Link></header><Changes lines={latest} short /></section>}
    </>
  );
}

/** Lesson by lesson: who opened it, who finished it. The place most people went quiet at stands out. */
function Stops({ numbers }: { numbers: OverviewPage['numbers'] }) {
  const most = Math.max(1, ...numbers.lessons.map((lesson) => lesson.opened));
  const worst = Math.max(...numbers.lessons.map((lesson) => lesson.stopped));
  return (
    <section className={styles.box}>
      <header><h2>Where people stop</h2><p className={styles.key}><i />opened<i data-done />finished</p></header>
      <ol className={styles.stops}>
        {numbers.lessons.map((lesson) => (
          <li key={lesson.id} data-worst={(worst >= 3 && lesson.stopped === worst) || undefined}>
            <span title={lesson.title}>{lesson.title}</span>
            <div aria-hidden="true"><i style={{ width: `${(lesson.opened / most) * 100}%` }} /><i style={{ width: `${(lesson.finished / most) * 100}%` }} /></div>
            <small>{lesson.finished} of {lesson.opened} finished{lesson.stopped > 0 && <b>{lesson.stopped === 1 ? '1 person' : `${lesson.stopped} people`} went quiet here</b>}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
