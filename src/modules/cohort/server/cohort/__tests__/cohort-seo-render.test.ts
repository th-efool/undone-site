import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';
import { toCohortPage, type CohortRow } from '../page';
import { buildCohortJsonLd, buildCohortMetadata, NOINDEX_METADATA, serializeJsonLd } from '../cohort-seo-render';

const lesson = (id: string, title: string, over = {}) => ({ id, title, duration: 600, isPublished: true, videoId: null, videoUrl: null, chunks: [{ id: `${id}-1` }], ...over });

const row = {
  id: 'cohort_3a85ba93_ab12cd34ef56ab78',
  title: 'Systems Programming in Rust',
  subtitle: 'From zero to building network engines in Rust',
  description: 'Master ownership, borrowing, and high-concurrency systems in Rust.',
  primaryTopic: 'Rust',
  tags: ['Rust', 'Concurrency', 'online course', 'free'],
  categories: ['Engineering'],
  learningOutcomes: ['Write a small network server'],
  requirements: [],
  difficulty: 'INTERMEDIATE',
  language: 'en',
  coverImage: '/images/covers/rust.jpg',
  creator: { name: 'Ferris the Crab', username: 'ferris' },
  publishedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-15T00:00:00.000Z',
  _count: { members: 3 },
  seasons: [{ id: 's1', title: 'Foundations', lessons: [lesson('l1', 'Memory Safety'), lesson('l2', 'Lifetimes in Practice'), lesson('l3', 'Draft', { isPublished: false })] }],
} satisfies CohortRow & Record<string, unknown>;

const cohort = { row, page: toCohortPage(row), picture: row.coverImage };

describe('Cohort SEO render utilities', () => {
  it('builds metadata from what the page shows', () => {
    const meta = buildCohortMetadata(cohort);
    expect(meta.title).toBe('Systems Programming in Rust: 2 lessons');
    expect(meta.description).toBe('From zero to building network engines in Rust. Covers Memory Safety and Lifetimes in Practice. 2 lessons, about 20 minutes. Free on Undone.');
    expect(meta.alternates?.canonical).toBe(`https://www.undone.one/cohort/${row.id}/overview`);
    expect(meta.robots).toMatchObject({ index: true, follow: true });
    expect(meta.openGraph?.title).toBe('Undone > Systems Programming in Rust: 2 lessons');
    expect(meta.openGraph?.images).toEqual([{ url: 'https://www.undone.one/images/covers/rust.jpg', alt: 'Systems Programming in Rust: 2 lessons on Undone' }]);
    expect((meta.twitter as any)?.card).toBe('summary_large_image');
  });

  it("shares Undone's picture when the cohort has none, and keeps an empty cohort out of search", () => {
    const empty = { ...row, seasons: [] };
    const meta = buildCohortMetadata({ row: empty, page: toCohortPage(empty), picture: null });
    expect(meta.openGraph?.images).toEqual([SHARE_IMAGE]);
    expect(meta.robots).toMatchObject({ index: false, follow: true });
  });

  it('builds Schema.org Course, and BreadcrumbList graphs', () => {
    const graph = buildCohortJsonLd(cohort);
    const course = graph.find((item: any) => item['@type'] === 'Course') as any;
    expect(course.name).toBe(row.title);
    expect(course.image).toBe('https://www.undone.one/images/covers/rust.jpg');
    expect(course.isAccessibleForFree).toBe(true);
    expect(course.teaches).toEqual(['Write a small network server']);
    expect(course.hasCourseInstance.courseWorkload).toBe('PT20M');
    // Drafts are not on the page, so they are not in the search data.
    expect(course.hasPart.map((part: any) => part.name)).toEqual(['Memory Safety', 'Lifetimes in Practice']);

    // CRITICAL: NEVER include fake ratings or reviews
    expect(course.aggregateRating).toBeUndefined();
    expect(course.review).toBeUndefined();

    const breadcrumbs = graph.find((item: any) => item['@type'] === 'BreadcrumbList') as any;
    expect(breadcrumbs.itemListElement).toHaveLength(2);

    // The page shows no questions, so the search data carries none.
    expect(graph.some((item: any) => item['@type'] === 'FAQPage')).toBe(false);
  });

  it('serializes JSON-LD safely and escapes closing script tags and unicode separators', () => {
    const dangerous = { title: '</script><script>alert("xss")</script>', special: '\u2028\u2029' };
    const serialized = serializeJsonLd(dangerous);
    expect(serialized).not.toContain('</script>');
    expect(serialized).toContain('\\u003c/script>');
    expect(serialized).not.toContain('\u2028');
  });

  it('provides NOINDEX_METADATA for placeholder tabs', () => {
    expect(NOINDEX_METADATA.robots).toEqual({ index: false, follow: true });
  });
});
