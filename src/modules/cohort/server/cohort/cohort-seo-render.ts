import 'server-only';
import type { Metadata } from 'next';
import { toIsoDuration } from '@/src/modules/cohort-builder/shared/cohort-builder/seo';
import type { CohortPage } from '@/src/modules/cohort/shared/page';
import { describeCohort } from './cohort-seo-text';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';

const BASE = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one').replace(/\/$/, '');
export const cohortUrl = (id: string) => `${BASE}/cohort/${id}/overview`;

// Covers can be site paths; search data and link previews need full addresses.
const absolute = (url: string) => new URL(url, BASE).toString();

export interface SeoCohort {
  row: any;
  page: CohortPage;
  /** The cohort's own picture, already checked; null shares Undone's. */
  picture?: string | null;
}

export function buildCohortMetadata({ row, page, picture }: SeoCohort): Metadata {
  const words = describeCohort(page, row);
  const url = cohortUrl(row.id);
  const image = picture ? { url: absolute(picture), alt: words.ogAlt } : SHARE_IMAGE;
  return {
    title: words.title,
    description: words.description,
    keywords: words.keywords,
    alternates: { canonical: url },
    robots: {
      index: words.indexable,
      follow: true,
      googleBot: {
        index: words.indexable,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
        'max-video-preview': -1,
      },
    },
    openGraph: {
      type: 'website',
      url,
      siteName: 'Undone',
      title: `Undone > ${words.title}`,
      description: words.description,
      images: [image],
      locale: 'en_US',
    },
    twitter: {
      card: 'summary_large_image',
      title: `Undone > ${words.title}`,
      description: words.description,
      images: [image],
    },
  };
}

export const NOINDEX_METADATA: Metadata = {
  robots: {
    index: false,
    follow: true,
  },
};

/** Course + BreadcrumbList. Only what the page shows: no FAQ (it has none) and never ratings (nobody rates cohorts). */
export function buildCohortJsonLd({ row, page, picture }: SeoCohort) {
  const words = describeCohort(page, row);
  const course: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    '@id': `${cohortUrl(row.id)}#course`,
    name: words.name,
    description: words.description,
    url: cohortUrl(row.id),
    image: picture ? absolute(picture) : undefined,
    inLanguage: row.language || 'en',
    keywords: words.keywords.join(', ') || undefined,
    teaches: words.teaches.length ? words.teaches : undefined,
    educationalLevel: row.creationSettings?.levelSet && row.difficulty ? String(row.difficulty).toLowerCase() : undefined,
    isAccessibleForFree: true,
    provider: { '@type': 'Organization', name: 'Undone', url: BASE },
    author: page.by ? { '@type': 'Person', name: page.by.name } : undefined,
    datePublished: row.publishedAt || undefined,
    dateModified: row.updatedAt || undefined,
    offers: {
      '@type': 'Offer',
      category: 'Free',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    },
    hasCourseInstance: {
      '@type': 'CourseInstance',
      courseMode: 'online',
      courseWorkload: words.minutes ? toIsoDuration(words.minutes) : undefined,
    },
    hasPart: words.lessonNames.slice(0, 100).map((name, i) => ({ '@type': 'LearningResource', position: i + 1, name })),
  };

  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Undone', item: BASE },
      { '@type': 'ListItem', position: 2, name: words.name, item: cohortUrl(row.id) },
    ],
  };

  return [course, breadcrumbs];
}

/** Safe for <script type="application/ld+json">. Prevents XSS / script closing injection. */
export const serializeJsonLd = (data: unknown) =>
  JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
