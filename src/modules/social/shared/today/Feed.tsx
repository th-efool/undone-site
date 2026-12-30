'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import type { Feed as Page, FeedItem } from '../cards';
import { Creature } from '../creature/Creature';
import { Hand } from 'lucide-react';
import button from '../people-ui/Button.module.css';
import { askSocial } from '../useSocial';
import { useNow } from './time';
import styles from './Feed.module.css';

const DAY_MS = 86_400_000;
/** "Today", "Yesterday", "Monday", "3 May". */
export function dayAgo(at: string, now: number) {
  const day = (time: number) => new Date(time).setHours(12, 0, 0, 0);
  const days = Math.round((day(now) - day(Date.parse(at))) / DAY_MS);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(at).toLocaleDateString('en-GB', days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' });
}
export const feedQuery = {
  queryKey: ['social', 'feed'] as const, initialPageParam: '', staleTime: 60_000,
  queryFn: ({ pageParam }: { pageParam: string }) => askSocial<Page>(`/feed${pageParam && `?before=${encodeURIComponent(pageParam)}`}`),
  getNextPageParam: (last: Page) => last.next ?? undefined,
};

/** What friends pulled off lately: something to be glad about, not something to nudge. */
export function Feed({ guest, onOpen, onCheer }: { guest: boolean; onOpen: (item: FeedItem) => void; onCheer: (item: FeedItem, at: HTMLElement) => void }) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage, isError, refetch } = useInfiniteQuery(feedQuery);
  const now = useNow(60_000);
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className={styles.feed} aria-labelledby="friends-news">
      <h2 id="friends-news">What friends did</h2>
      {isError ? <p>This didn’t load. <button type="button" className={styles.link} onClick={() => void refetch()}>Try again</button></p>
        : data && !items.length ? <p>When a friend pulls something off, you’ll read it here first.</p> : null}
      <ol>
        {items.map((item, index) => {
          const day = dayAgo(item.at, now);
          return (
            <li key={item.id}>
              {(!index || dayAgo(items[index - 1].at, now) !== day) && <h3>{day}</h3>}
              <article>
                <button type="button" className={styles.who} onClick={() => onOpen(item)}>
                  <Creature look={item.look} mood="happy" />
                  <span>
                    <span className={styles.headLine}>
                      <b>{item.person.name}</b>
                      {item.words.slice(1).map((tag) => <span key={tag} className={styles.pill}>{tag}</span>)}
                    </span>
                    <span>{item.words[0]}</span>
                  </span>
                </button>
                {!guest && item.cheer === 'yes' && <button type="button" className={button.button} data-round data-kind="soft" title="High five" aria-label={`High five ${item.person.name}`} onClick={(event) => onCheer(item, event.currentTarget)}><Hand aria-hidden="true" /></button>}
                {item.cheer === 'sent' && <small aria-label="You sent a high five"><Hand aria-hidden="true" /></small>}
              </article>
            </li>
          );
        })}
      </ol>
      {hasNextPage && <button type="button" className={button.button} data-size="small" data-kind="soft" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>Older</button>}
    </section>
  );
}
