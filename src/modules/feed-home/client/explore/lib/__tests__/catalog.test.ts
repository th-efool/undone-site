import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ExploreCohort } from '@/src/modules/feed-home/shared/explore/contracts';
import { byLearners, coverOf, lengthLabel, litTopics, publishedLabel, searchCohorts, tallCovers, toMapCohorts, wideCovers } from '../catalog';
import { TOPICS, WILD, topicOf } from '@/src/modules/feed-home/shared/explore/topics';

const cohort = (id: string, over: Partial<ExploreCohort> = {}): ExploreCohort => ({
  id, title: id, subtitle: null, blurb: null, cover: null, difficulty: 'BEGINNER', primaryTopic: null,
  categories: [], tags: [], creator: null, learners: 1, faces: [], youtube: false, video: null, lessons: 1, minutes: 10,
  publishedAt: '2026-12-10T00:00:00.000Z', ...over,
});

describe('topics', () => {
  it.each([
    ['Large language models', 'ai'], ['Deep learning', 'ai'], ['Mathematics', 'maths'], ['Science', 'science'],
    ['Watercolour Painting Basics', 'art'], ['Learn Guitar Chords', 'music'], ['Operating Systems', 'coding'],
    ['Rajvansh: Dynasties of India', 'ancient'], ['Sourdough baking', 'food'], ['Underwater basket opinions', 'wild'],
  ])('puts %s in %s', (title, id) => {
    expect(topicOf(cohort('x', { title })).id).toBe(id);
  });

  it('trusts the creator\'s category over tags', () => {
    expect(topicOf(cohort('x', { categories: ['Science'], tags: ['philosophy', 'history'] })).id).toBe('science');
  });

  it('only points at art that exists', () => {
    for (const item of [...TOPICS, WILD]) {
      const files = [item.landmark, ...item.covers];
      for (const file of files) expect(fs.existsSync(path.join(process.cwd(), 'public', file)), file).toBe(true);
    }
  });
});

describe('catalog', () => {
  it('shows the whole video still on wide cards, but keeps an uploaded cover', () => {
    const [painted, still, own] = toMapCohorts([
      cohort('1', { cover: '/images/cohorts/cities.webp', video: 'aircAruvnKk' }),
      cohort('2', { cover: 'https://i.ytimg.com/vi/cdiD-9MMpb0/hqdefault.jpg', video: 'aircAruvnKk' }),
      cohort('3', { cover: 'https://example.com/mine.jpg', video: 'aircAruvnKk' }),
    ]);
    expect(wideCovers(painted)[0]).toBe('https://i.ytimg.com/vi/aircAruvnKk/maxresdefault.jpg');
    expect(wideCovers(still)[0]).toBe('https://i.ytimg.com/vi/cdiD-9MMpb0/maxresdefault.jpg');
    expect(wideCovers(own)[0]).toBe('https://example.com/mine.jpg');
    expect(tallCovers(painted)[0]).toBe('/images/cohorts/cities.webp');
    expect(tallCovers(still)[0]).toMatch(/^\/images\/creation\/thumbs\//);
  });

  it('searches titles, topics, tags and creators, best match first', () => {
    const list = toMapCohorts([
      cohort('a', { title: 'Vectors', tags: ['maths'] }), cohort('b', { title: 'Maths you can see' }),
      cohort('c', { title: 'Bread', creator: { name: 'Ada Vector', image: null } }),
    ]);
    expect(searchCohorts(list, 'maths', null).map((c) => c.id)).toEqual(['b', 'a']);
    expect(searchCohorts(list, 'vector', null).map((c) => c.id)).toEqual(['a', 'c']);
    expect(searchCohorts(list, 'vector bread', null).map((c) => c.id)).toEqual(['c']);
    expect(searchCohorts(list, 'zebra', null)).toEqual([]);
    expect(searchCohorts(list, '', 'food').map((c) => c.id)).toEqual(['c']);
  });

  it('counts lit topics newest first', () => {
    const lit = litTopics(toMapCohorts([cohort('1', { title: 'AI' }), cohort('2', { title: 'Algebra' }), cohort('3', { title: 'LLM' })]));
    expect(lit.map((l) => [l.topic.id, l.count])).toEqual([['ai', 2], ['maths', 1]]);
  });

  it('puts the most joined first and keeps the newest ahead among equals', () => {
    const list = toMapCohorts([cohort('a', { learners: 2 }), cohort('b', { learners: 9 }), cohort('c', { learners: 2 })]);
    expect(byLearners(list).map((c) => c.id)).toEqual(['b', 'a', 'c']);
  });

  it('prints dates and lengths plainly', () => {
    const now = Date.parse('2026-12-22T12:00:00Z');
    expect(publishedLabel('2026-12-22T01:00:00Z', now)).toBe('today');
    expect(publishedLabel('2026-12-16T00:00:00Z', now)).toBe('6 days ago');
    expect(publishedLabel('2026-12-16T00:00:00Z', null)).toBe('16 Dec 2026');
    expect([lengthLabel(44), lengthLabel(60), lengthLabel(95), lengthLabel(null)]).toEqual(['44 min', '1 h', '1 h 35 min', null]);
  });

  it('refuses odd cover urls and falls back to painted art', () => {
    const [bad] = toMapCohorts([cohort('x', { title: 'Piano', cover: 'javascript:alert(1)' })]);
    expect(coverOf(bad)).toMatch(/^\/images\/creation\/thumbs\//);
  });
});
