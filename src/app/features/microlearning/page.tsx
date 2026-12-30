import type { Metadata } from 'next';
import { LandingClient } from '@/src/app/_archived_pages/landing/page.client';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';
import { serializeJsonLd } from '@/src/shared/lib/jsonLd';

export const metadata: Metadata = {
  title: 'Microlearning App — Learn Anything in 5 Minutes a Day',
  description: 'Master any topic in 5 minutes a day with Undone. Convert long courses, videos, and articles into bite-sized daily lessons and build permanent knowledge.',
  keywords: [
    'microlearning app',
    'bite-sized learning',
    '5 minute lessons',
    'spaced repetition microlearning',
    'Undone',
  ],
  alternates: {
    canonical: 'https://www.undone.one/features/microlearning',
  },
  openGraph: {
    title: 'Undone > Microlearning App — Learn Anything in 5 Minutes a Day',
    description: 'Master any topic in 5 minutes a day with Undone. Convert long courses, videos, and articles into bite-sized daily lessons and build permanent knowledge.',
    url: 'https://www.undone.one/features/microlearning',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Undone > Microlearning App — Learn Anything in 5 Minutes a Day',
    description: 'Master any topic in 5 minutes a day with Undone. Convert long courses and videos into bite-sized daily lessons.',
    images: [SHARE_IMAGE],
  },
};

export default function MicrolearningFeature() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Undone > Microlearning App',
    description: 'Master any topic in 5 minutes a day with Undone. Convert long courses, videos, and articles into bite-sized daily lessons.',
    url: 'https://www.undone.one/features/microlearning',
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      {/* We reuse the main landing page UI, which dynamically introduces the features */}
      <LandingClient />
    </>
  );
}
