'use client';

import { useState } from 'react';
import Image from 'next/image';
import { MessageCircle, Search, ThumbsUp } from 'lucide-react';

import type { ArchiveItem, Cohort } from '@/src/modules/cohort/client/cohort/models';

import { CommunityLink } from './CommunityLink';
import { EmptyTab } from './EmptyTab';
import { plural } from './format';
import styles from './sections.module.css';

export function ArchivesMobile({ cohort }: { cohort: Cohort }) {
  const { archives } = cohort;
  const { contributors, trending, shareKnowledge } = archives;

  return (
    <div className={styles.sections}>
      {archives.items.length === 0 ? (
        <EmptyTab art="window" title="No community archives yet">
          Share your first mindmap, cheatsheet or field note to help fellow cohort explorers.
        </EmptyTab>
      ) : (
        <section>
          <h2>{archives.title}</h2>
          <p className={styles.lead}>{archives.description}</p>
          <ArchiveList items={archives.items} />
        </section>
      )}

      {trending.length > 0 && (
        <section>
          <h2>Trending this week</h2>
          <ul className={styles.rows}>
            {trending.map((item) => (
              <li key={item.id}>
                <strong>{item.title}</strong>
                <span>{item.score}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {contributors.length > 0 && (
        <section>
          <h2>Top contributors</h2>
          <ol className={styles.ranking}>
            {contributors.map((person, index) => (
              <li key={person.id}>
                <b>{index + 1}</b>
                <Image src={person.avatarUrl} alt="" width={40} height={40} unoptimized />
                <strong>{person.name}</strong>
                <span>{plural(person.notes, 'note')}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <h2>{shareKnowledge.title}</h2>
        <p className={styles.lead}>{shareKnowledge.description} Post it in the community.</p>
        <CommunityLink cohortId={cohort.id}>{shareKnowledge.buttonLabel}</CommunityLink>
      </section>
    </div>
  );
}

function ArchiveList({ items }: { items: ArchiveItem[] }) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState<string>();
  const types = [...new Set(items.map((item) => item.type))];
  const needle = query.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      (!type || item.type === type) &&
      `${item.title} ${item.description} ${item.author.name}`.toLowerCase().includes(needle),
  );

  return (
    <>
      <label className={styles.search}>
        <Search size={20} strokeWidth={1.75} aria-hidden="true" />
        <input
          type="search"
          data-bare-input
          placeholder="Search archives"
          aria-label="Search archives"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {types.length > 1 && (
        <div className={styles.chips} role="group" aria-label="Filter by type">
          {[undefined, ...types].map((option) => (
            <button key={option ?? 'all'} type="button" aria-pressed={type === option} onClick={() => setType(option)}>
              {option ?? 'All'}
            </button>
          ))}
        </div>
      )}
      {visible.length === 0 && <p className={styles.noMatch}>Nothing matches. Try another word or type.</p>}
      <ul className={styles.archives}>
        {visible.map((item) => (
          <li key={item.id}>
            <Image src={item.thumbnail || '/mock/covers/cohort-cover.webp'} alt="" width={84} height={60} unoptimized />
            <div>
              <h3>{item.title}</h3>
              <p className={styles.meta}>
                {item.type} · {item.author.name} · {item.publishedAt}
              </p>
              <p>{item.description}</p>
              <p className={styles.counts}>
                <span aria-label={plural(item.voteCount, 'vote')}>
                  <ThumbsUp size={16} strokeWidth={1.75} aria-hidden="true" /> {item.voteCount}
                </span>
                <span aria-label={plural(item.commentCount, 'comment')}>
                  <MessageCircle size={16} strokeWidth={1.75} aria-hidden="true" /> {item.commentCount}
                </span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
