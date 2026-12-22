'use client';

import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, X } from 'lucide-react';
import type { UseExploreResult } from '@/src/modules/feed-home/client/explore/hooks/useExplore';

import { DiscoveryCard, QuestCard } from './components/ExploreCards/ExploreCards';
import { ExploreHero } from './components/ExploreHero/ExploreHero';
import { ExploreSearch } from './components/ExploreSearch/ExploreSearch';
import { ExploreTopics } from './components/ExploreTopics/ExploreTopics';
import { TRENDING_TOPIC_ID, buildExploreItems, matchesQuery } from './exploreItems';
import type { ExploreItem } from './exploreItems';

import styles from './ExploreMobile.module.css';

interface ExploreMobileProps {
  model: UseExploreResult;
}

export function ExploreMobile({ model: explore }: ExploreMobileProps) {
  const [query, setQuery] = useState('');
  const [topicId, setTopicId] = useState<string | null>(null);

  const items = useMemo(() => buildExploreItems(explore), [explore]);
  // Topics with cohorts come first; the rest lead to building one.
  const topics = useMemo(() => {
    const covers = (id: string) =>
      id === TRENDING_TOPIC_ID || items.all.some((item) => item.topicIds.includes(id));
    return [...(explore.topics ?? [])].sort((a, b) => Number(covers(b.id)) - Number(covers(a.id)));
  }, [explore.topics, items]);
  const trimmedQuery = query.trim();
  const topic = topics.find(({ id }) => id === topicId);

  const results = useMemo(() => {
    const pool = topicId === TRENDING_TOPIC_ID ? items.trending : items.all;
    return pool.filter(
      (item) =>
        (!topicId || topicId === TRENDING_TOPIC_ID || item.topicIds.includes(topicId)) &&
        (!trimmedQuery || matchesQuery(item, trimmedQuery)),
    );
  }, [items, topicId, trimmedQuery]);

  const clear = () => {
    setQuery('');
    setTopicId(null);
  };

  const filtering = Boolean(trimmedQuery || topic);
  const empty = items.all.length === 0;
  const busy = explore.loading || explore.refreshing;
  const subject = [trimmedQuery && `"${trimmedQuery}"`, topic?.name].filter(Boolean).join(' in ');

  return (
    <main className={styles.page} aria-busy={busy}>
      <div>
        <ExploreHero />
        <ExploreSearch query={query} onChange={setQuery} />
      </div>
      {topics.length > 0 && (
        <div className={styles.topics}>
          <ExploreTopics topics={topics} selectedId={topicId} onSelect={setTopicId} />
        </div>
      )}

      {/* With saved picks on screen, the app-wide failure toast already explains a failed refresh. */}
      {empty && !busy && explore.refreshFailed && (
        <section className={styles.results} role="alert">
          <h2 className={styles.title}>Explore could not load</h2>
          <p className={styles.count}>Check your connection and try again.</p>
          <button type="button" className={styles.primary} onClick={() => void explore.refresh()}>
            Try again
          </button>
        </section>
      )}

      {filtering && !empty && (
        <section className={styles.results} aria-labelledby="explore-results-heading">
          <div className={styles.header}>
            <h2 id="explore-results-heading" className={styles.title}>
              {results.length > 0 ? topic?.name ?? 'Results' : 'No matches yet'}
            </h2>
            <button type="button" className={styles.textButton} onClick={clear}>
              Clear
            </button>
          </div>
          <p className={styles.count} role="status">
            {results.length > 0
              ? `${results.length} ${results.length === 1 ? 'cohort' : 'cohorts'}${trimmedQuery ? ` for ${subject}` : ''}`
              : `Nothing here covers ${subject}. Build your own cohort on it, or pick something below.`}
          </p>
          {results.length > 0 ? (
            <ul className={styles.grid}>
              {results.map((item) => (
                <li key={item.id}>
                  <QuestCard item={item} compact />
                </li>
              ))}
            </ul>
          ) : (
            <Link href="/quest/start" className={styles.primary}>
              Build a cohort
            </Link>
          )}
        </section>
      )}

      {empty && busy && (
        <div role="status" aria-label="Loading Explore" className={styles.waiting}>
          <div className={styles.waitingCard} />
          <div className={styles.waitingRow}>
            <span />
            <span />
            <span />
          </div>
        </div>
      )}

      {empty && !busy && !explore.refreshFailed && (
        <section className={styles.results}>
          <h2 className={styles.title}>Nothing to explore yet</h2>
          <p className={styles.count}>Be the first to start something worth following.</p>
          <Link href="/quest/start" className={styles.primary}>
            Build a cohort
          </Link>
        </section>
      )}

      {(!filtering || results.length === 0) && (
        <>
          <ExploreSection
            id="trending"
            title="Trending side quests"
            items={items.trending}
            scrollable={items.trending.length > 1}
            trackClass={styles.questTrack}
            renderCard={(item) => <QuestCard item={item} />}
          />
          <ExploreSection
            id="fresh"
            title="Fresh discoveries"
            items={items.fresh}
            scrollable={items.fresh.length > 3}
            trackClass={items.fresh.length < 3 ? styles.discoveryList : styles.discoveryTrack}
            renderCard={(item) => <DiscoveryCard item={item} wide={items.fresh.length < 3} />}
          />
          {!empty && !filtering && (
            <Link href="/quest/start" className={styles.build}>
              <span>
                <strong>Curious about something else?</strong>
                Build a cohort on it
              </span>
              <ArrowRight size={20} aria-hidden="true" />
            </Link>
          )}
        </>
      )}
    </main>
  );
}

interface ExploreSectionProps {
  id: string;
  title: string;
  items: ExploreItem[];
  /** More cards than fit: the arrow opens them all as a grid. */
  scrollable: boolean;
  trackClass: string;
  renderCard: (item: ExploreItem) => ReactNode;
}

function ExploreSection({ id, title, items, scrollable, trackClass, renderCard }: ExploreSectionProps) {
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) return null;
  const expanded = showAll && scrollable;

  return (
    <section aria-labelledby={`explore-${id}-heading`}>
      <div className={styles.header}>
        <h2 id={`explore-${id}-heading`} className={styles.title}>
          {title}
        </h2>
        {scrollable && (
          <button
            type="button"
            className={styles.arrow}
            aria-expanded={expanded}
            aria-label={expanded ? `Show less of ${title}` : `See all of ${title}`}
            onClick={() => setShowAll(!expanded)}
          >
            {expanded ? <X size={20} /> : <ArrowRight size={20} />}
          </button>
        )}
      </div>
      <ul className={expanded ? styles.grid : trackClass}>
        {items.map((item) => (
          <li key={item.id}>{expanded ? <QuestCard item={item} compact /> : renderCard(item)}</li>
        ))}
      </ul>
    </section>
  );
}
