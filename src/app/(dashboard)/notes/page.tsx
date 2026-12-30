import { Metadata } from 'next';
import React, { Suspense } from 'react';
import { Notes } from '@/src/modules/notes/client/notes';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';
import { serializeJsonLd } from '@/src/shared/lib/jsonLd';

export const metadata: Metadata = {
  title: 'Notes',
  description: 'Manage and review your study notes on Undone. Keep your thoughts organized and accessible.',
  openGraph: {
    title: 'Undone > Notes',
    description: 'Manage and review your study notes on Undone. Keep your thoughts organized and accessible.',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    images: [SHARE_IMAGE],
    title: 'Undone > Notes',
    description: 'Manage and review your study notes on Undone. Keep your thoughts organized and accessible.',
  },
};

export default function NotesPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Undone > Notes',
    description: 'Manage and review your study notes on Undone. Keep your thoughts organized and accessible.',
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <Suspense fallback={<Notes />}>
        <Notes />
      </Suspense>
    </>
  );
}
