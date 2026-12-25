'use client';

import { useEffect, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { PaperSheet, paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import { LISTS, type ListKind, type PersonProfile } from '@/src/modules/social/shared/people';
import { peopleApi } from '@/src/modules/social/shared/people-ui/api';
import { PersonLine } from '@/src/modules/social/shared/people-ui/PersonLine';
import styles from './Sheets.module.css';

const NAMES: Record<ListKind, string> = { followers: 'Followers', following: 'Following', friends: 'Friends' };
const NONE: Record<ListKind, string> = { followers: 'Nobody follows them yet.', following: 'They follow nobody yet.', friends: 'No friends here yet.' };

/** Who follows them, whom they follow, and their friends. */
export function PeopleSheet({ person, start, counts, onClose }: { person: { id: string; name: string; username: string | null }; start: ListKind; counts: PersonProfile['counts']; onClose: () => void }) {
  const [list, setList] = useState(start);
  const [words, setWords] = useState('');
  const { data, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['people', 'list', person.id, list], initialPageParam: '', staleTime: 30_000, retry: 1,
    queryFn: ({ pageParam }) => peopleApi.list(person.username ?? person.id, list, pageParam), getNextPageParam: ({ next }) => next ?? undefined,
  });
  const query = words.trim().toLowerCase().replace(/^@/, '');
  const starts = (text: string | null) => !!text && ` ${text.toLowerCase()}`.includes(` ${query}`);
  const rows = data?.pages.flatMap(({ people }) => people).filter(({ person: one }) => !query || starts(one.fullName) || starts(one.username));
  // Somebody looked for may be on a later page.
  useEffect(() => { if (query && hasNextPage && !isFetchingNextPage) void fetchNextPage(); }, [query, hasNextPage, isFetchingNextPage, fetchNextPage]);
  return (
    <PaperSheet title={person.name} onClose={onClose}>
      <div className={styles.tabs} role="tablist">
        {LISTS.map((key) => <button key={key} type="button" role="tab" aria-selected={key === list} onClick={() => setList(key)}>{counts[key]} {NAMES[key].toLowerCase()}</button>)}
      </div>
      <label className={styles.search}><Search aria-hidden="true" /><input value={words} onChange={(event) => setWords(event.target.value)} placeholder="Search" aria-label={`Search ${NAMES[list].toLowerCase()}`} /></label>
      <ul className={styles.people} aria-busy={!rows}>
        {rows?.map((row) => <li key={row.person.id}><PersonLine row={row} size="small" /></li>)}
        {rows?.length === 0 && !hasNextPage && <li className={styles.none}>{query ? `Nobody called “${words.trim()}”.` : NONE[list]}</li>}
        {!rows && !error && Array.from({ length: Math.min(5, counts[list] || 1) }, (_, index) => <li key={index} className={styles.ghost} aria-hidden="true"><i /><span /></li>)}
        {error && !rows && <li className={styles.none}>{error.message}</li>}
        {hasNextPage && !query && <li><button type="button" className={paper.plain} disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>Show more</button></li>}
      </ul>
    </PaperSheet>
  );
}
