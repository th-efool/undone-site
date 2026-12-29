'use client';

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AREA_NAMES, AREAS, type Area, type HistoryLine, type HistoryPage } from '@/src/modules/cohort/shared/manage';
import { Changes, Empty, Pick, Top, Waiting } from './parts';
import { areaKey, areaPath, ask, useHead } from './useManage';
import styles from './Manage.module.css';

/** "Today", "Yesterday", a weekday within the last week, then the date. */
const dayOf = (at: string) => {
  const day = new Date(at);
  const ago = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (ago <= 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return day.toLocaleDateString('en-GB', ago < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long', ...(day.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
};

type Shown = 'all' | 'claude' | Area;
export function History() {
  const { id } = useHead();
  const [shown, setShown] = useState<Shown>('all');
  const [by, setBy] = useState('');
  const query: Record<string, string> = { ...(by && { by }), ...(shown === 'claude' ? { via: 'claude' } : shown === 'all' ? {} : { area: shown }) };
  const pages = useInfiniteQuery({
    queryKey: areaKey(id, 'history', query),
    queryFn: ({ pageParam }) => ask<HistoryPage>(areaPath(id, 'history', { ...query, before: pageParam })),
    initialPageParam: '', getNextPageParam: (page) => page.next ?? undefined,
  });
  const lines = pages.data?.pages.flatMap((page) => page.lines) ?? [];
  const people = pages.data?.pages[0].people ?? [];
  const days = Map.groupBy(lines, (line: HistoryLine) => dayOf(line.at));
  return (
    <>
      <Top title="History" line="Every change from the last year. Open one to see before and after." />
      <Pick label="Show" on={shown} onPick={setShown} all={[{ key: 'all', name: 'Everything' }, { key: 'claude', name: 'By your AI' }, ...AREAS.map((area) => ({ key: area as Shown, name: AREA_NAMES[area] }))]} />
      {people.length > 1 && <label className={styles.who1}><span>By</span><select className={styles.select} value={by} onChange={(event) => setBy(event.target.value)}><option value="">everybody</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
      {!pages.data ? <Waiting of={pages} tall /> : lines.length ? [...days].map(([day, some]) => <section key={day} className={styles.box}><h2>{day}</h2><Changes lines={some} /></section>) : <Empty picture="clockwork-gears" title="No changes here yet" line="Whatever you, your team or your AI change shows up here." />}
      {pages.hasNextPage && <button type="button" className={styles.more} disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>{pages.isFetchingNextPage ? 'One moment…' : 'Show older ones'}</button>}
    </>
  );
}
