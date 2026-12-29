'use client';

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AREA_NAMES, AREAS, type Area, type HistoryPage } from '@/src/modules/cohort/shared/manage';
import { Changes, Empty, Pick, Top, Waiting } from './parts';
import { areaKey, areaPath, ask, useHead } from './useManage';
import styles from './Manage.module.css';

type Shown = 'all' | 'claude' | Area;
export function History() {
  const { id } = useHead();
  const [shown, setShown] = useState<Shown>('all');
  const query = shown === 'claude' ? { via: 'claude' } : shown === 'all' ? {} : { area: shown };
  const pages = useInfiniteQuery({
    queryKey: areaKey(id, 'history', query),
    queryFn: ({ pageParam }) => ask<HistoryPage>(areaPath(id, 'history', { ...query, before: pageParam })),
    initialPageParam: '', getNextPageParam: (page) => page.next ?? undefined,
  });
  const lines = pages.data?.pages.flatMap((page) => page.lines) ?? [];
  return (
    <>
      <Top title="History" line="Every change from the last year. Open one to see before and after." />
      <Pick label="Show" on={shown} onPick={setShown} all={[{ key: 'all', name: 'Everything' }, { key: 'claude', name: 'By your AI' }, ...AREAS.map((area) => ({ key: area as Shown, name: AREA_NAMES[area] }))]} />
      {!pages.data ? <Waiting of={pages} tall /> : lines.length ? <section className={styles.box}><Changes lines={lines} /></section> : <Empty picture="clockwork-gears" title="No changes here yet" line="Whatever you, your team or your AI change shows up here." />}
      {pages.hasNextPage && <button type="button" className={styles.more} disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>{pages.isFetchingNextPage ? 'One moment…' : 'Show older ones'}</button>}
    </>
  );
}
