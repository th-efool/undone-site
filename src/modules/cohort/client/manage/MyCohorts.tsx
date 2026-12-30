'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Eye, Plus, Search, UsersRound } from 'lucide-react';
import { ENOUGH, managePath, ROLE_NAMES, STATUS_NAMES, type CohortLine, type Mine } from '@/src/modules/cohort/shared/manage';
import { plural } from '@/src/modules/cohort/shared/page';
import { useMine } from './ManageFrame';
import { Cover, Dots, Empty, Top, Waiting } from './parts';
import styles from './Manage.module.css';

/** Every cohort I run: what waits for me first. */
export function MyCohorts({ initial }: { initial?: Mine }) {
  const mine = useMine(initial);
  const [q, setQ] = useState('');
  const learning = mine.data?.learning ?? 0;
  const all = mine.data?.cohorts ?? [];
  const found = all.filter((cohort) => cohort.title.toLowerCase().includes(q.trim().toLowerCase()));
  const open = found.filter((cohort) => cohort.status !== 'archived').sort((a, b) => Number(!!b.waiting) - Number(!!a.waiting));
  const archived = found.filter((cohort) => cohort.status === 'archived');
  return (
    <main className={styles.list}>
      <Top title="Cohorts you run" line={learning >= ENOUGH ? `${learning.toLocaleString('en')} people learned this week` : undefined}><Link className={styles.button} data-new="" href="/quest/start"><Plus aria-hidden="true" /><span>New cohort</span></Link></Top>
      {!mine.data && <Waiting of={mine} tall />}
      {all.length > 6 && <label className={styles.search}><Search aria-hidden="true" /><input type="search" value={q} placeholder="Find a cohort" aria-label="Find a cohort" onChange={(event) => setQ(event.target.value)} /></label>}
      {mine.data && !all.length && <Empty picture="hot-air-balloon" title="Nothing to run yet" line="Make a cohort, or ask somebody to make you their co-manager."><Link className={styles.button} href="/quest/start">Make a cohort</Link></Empty>}
      {all.length > 0 && !found.length && <Empty title={`No cohort called “${q.trim()}”`} />}
      {open.length > 0 && <ul className={styles.cards} data-many={all.length > 6 || undefined}>{open.map((cohort) => <Card key={cohort.id} cohort={cohort} />)}</ul>}
      {archived.length > 0 && <details className={styles.old} open={!open.length || !!q.trim()}><summary>Archived ({archived.length})</summary><ul className={styles.cards} data-many={all.length > 6 || undefined}>{archived.map((cohort) => <Card key={cohort.id} cohort={cohort} />)}</ul></details>}
    </main>
  );
}

function Card({ cohort }: { cohort: CohortLine }) {
  const { status, joined, learning, waiting } = cohort;
  const router = useRouter();
  return (
    <li className={styles.card} data-status={status}>
      <Cover pictures={cohort.pictures} painted={cohort.painted} />
      <div>
        <h2><Link href={managePath(cohort.id)}>{cohort.title}</Link></h2>
        <p>{joined ? `${plural(joined, 'learner')}${learning ? `, ${learning} this week` : ''}` : 'No learners yet'}{cohort.role !== 'owner' && ` · ${ROLE_NAMES[cohort.role]}`}</p>
        {waiting ? <Link className={styles.waits} href={cohort.waitingTo!}>{waiting}</Link> : <small className={styles.status} data-status={status}>{STATUS_NAMES[status]}</small>}
      </div>
      <Dots label={cohort.title} items={[
        { label: 'Lessons', icon: BookOpen, onPick: () => router.push(managePath(cohort.id, 'lessons')) },
        { label: 'People', icon: UsersRound, onPick: () => router.push(managePath(cohort.id, 'people')) },
        (status === 'live' || status === 'private') && { label: 'See it as a member', icon: Eye, onPick: () => router.push(`/cohort/${encodeURIComponent(cohort.id)}/overview`) },
      ]} />
    </li>
  );
}
