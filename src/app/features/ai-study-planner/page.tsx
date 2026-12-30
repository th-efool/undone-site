import type { Metadata } from 'next';
import { LandingClient } from '@/src/app/_archived_pages/landing/page.client';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';
import { serializeJsonLd } from '@/src/shared/lib/jsonLd';

export const metadata: Metadata = {
  title: 'AI Study Planner & Tracker',
  description: 'Let AI build your personalized study quest. Undone uses artificial intelligence to schedule, track, and adapt your microlearning journey for maximum consistency.',
  keywords: [
    'AI study planner',
    'smart study tracker',
    'personalized learning path',
    'microlearning schedule',
    'Undone',
  ],
  alternates: {
    canonical: 'https://www.undone.one/features/ai-study-planner',
  },
  openGraph: {
    title: 'Undone > AI Study Planner & Tracker',
    description: 'Let AI build your personalized study quest. Undone uses artificial intelligence to schedule, track, and adapt your microlearning journey for maximum consistency.',
    url: 'https://www.undone.one/features/ai-study-planner',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Undone > AI Study Planner & Tracker',
    description: 'Let AI build your personalized study quest. Undone uses artificial intelligence to schedule, track, and adapt your microlearning journey.',
    images: [SHARE_IMAGE],
  },
};

export default function AiStudyPlannerFeature() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Undone > AI Study Planner & Tracker',
    description: 'Let AI build your personalized study quest. Undone uses artificial intelligence to schedule, track, and adapt your microlearning journey for maximum consistency.',
    url: 'https://www.undone.one/features/ai-study-planner',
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
