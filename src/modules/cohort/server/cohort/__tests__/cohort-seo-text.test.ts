import { describe, expect, it } from 'vitest';

import type { CohortPage } from '@/src/modules/cohort/shared/page';
import { DESCRIPTION_MAX, TITLE_MAX, describeCohort, searchText } from '../cohort-seo-text';

const page = (over: Partial<CohortPage> = {}, lessons: string[] = [], minutes: number | null = 12): CohortPage => ({
  id: 'c1', title: 'Distributed Systems', subtitle: null, about: null, outcomes: [], requirements: [], by: null, pictures: [], painted: '/p.webp', learners: 0,
  seasons: lessons.length ? [{ id: 's1', number: 1, title: '', lessons: lessons.map((title, i) => ({ id: `l${i}`, title, minutes, first: 'x' })) }] : [],
  ...over,
});
const LESSONS = ['Why clocks drift', 'Electing a leader', 'Copying a log', 'Splitting data'];

describe('cohort search text', () => {
  it('strips what does not belong in a search result', () => {
    expect(searchText('🔥 [FULL COURSE] **Learn C#** fast!!! #coding https://bit.ly/x |')).toBe('Learn C# fast!');
  });

  it('names the lessons when the creator wrote nothing, or only our stock sentence is stored', () => {
    const stock = 'A structured learning cohort covering distributed systems. Grounded in 3 curated sources.';
    for (const about of [null, stock]) {
      const { description } = describeCohort(page({ subtitle: about }, LESSONS), {});
      expect(description).toBe('Distributed Systems: Why clocks drift, Electing a leader, Copying a log and Splitting data. 4 lessons, about 48 minutes. Free on Undone.');
    }
  });

  it('keeps every title and description inside what search results show', () => {
    const long = 'The Complete Guide to Building Reliable Distributed Systems From First Principles';
    const cases = [
      page({ title: long }, LESSONS),
      page({ title: long, subtitle: `${long}. `.repeat(6) }, Array(40).fill(long)),
      page({ title: 'Go', subtitle: 'x'.repeat(400) }, ['A']),
      page({}, []),
    ];
    for (const one of cases) {
      const words = describeCohort(one, {});
      expect(words.title.length).toBeLessThanOrEqual(TITLE_MAX);
      expect(words.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(words.description).toMatch(/Free on Undone\.$/);
    }
  });

  it('cuts a long title at its own break', () => {
    expect(describeCohort(page({ title: 'Distributed Systems: Consensus, Replication and Everything Around Them' }, LESSONS), {}).title)
      .toBe('Distributed Systems: 4 lessons');
  });

  it('drops filler keywords, nameless lessons and repeats', () => {
    const words = describeCohort(page({}, ['Introduction', 'Copying a log, part 1', 'Copying a log, part 2', 'Section 3']),
      { primaryTopic: 'Computing', tags: ['computing', 'online course', 'structured learning', 'free'] });
    expect(words.keywords).toEqual(['computing', 'Copying a log']);
    expect(words.teaches).toEqual(['Copying a log']);
  });

  it('leaves lesson names with commas out of a list', () => {
    const { description } = describeCohort(page({}, ['Vectors, what are they', ...LESSONS.slice(0, 2)]), {});
    expect(description).toBe('Distributed Systems: Why clocks drift, Electing a leader and more. 3 lessons, about 36 minutes. Free on Undone.');
  });

  it('ends a long sentence at its colon instead of mid-list', () => {
    const subtitle = 'Hands-on lectures on language models in short moments: autograd, tokens, attention, and what large language models really do inside, step by step';
    expect(describeCohort(page({ subtitle }, LESSONS), {}).description).toMatch(/^Hands-on lectures on language models in short moments\. /);
  });

  it('gives no total time when some lesson has none', () => {
    const words = describeCohort(page({}, LESSONS, null), {});
    expect(words.minutes).toBe(0);
    expect(words.description).toContain('4 lessons. Free on Undone.');
  });
});
