import { Metadata } from 'next';
import React, { Suspense } from 'react';
import { Play, PlayFallback } from '@/src/modules/cohort/client/play';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';

export const metadata: Metadata = {
  title: 'Play',
  description: 'Engage in interactive learning and play games to boost your knowledge on Undone.',
  openGraph: {
    title: 'Undone > Play',
    description: 'Engage in interactive learning and play games to boost your knowledge on Undone.',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    images: [SHARE_IMAGE],
    title: 'Undone > Play',
    description: 'Engage in interactive learning and play games to boost your knowledge on Undone.',
  },
};

export default function PlayPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Undone > Play',
    description: 'Engage in interactive learning and play games to boost your knowledge on Undone.',
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Suspense fallback={<PlayFallback />}>
        <Play />
      </Suspense>
    </>
  );
}
