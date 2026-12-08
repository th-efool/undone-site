import type { Metadata } from 'next';
import dynamic from 'next/dynamic';
import {
  Hero,
  CoreFlipSection,
  PlayerShowcaseSection,
  SmartSegmentsSection,
  WhyFeedMattersSection,
  FlexibleOrderSection,
  EverydayMomentsSection,
  CompoundingPayoffSection,
  FaqClosingSection,
} from '@/src/modules/landing/client/landing';
import { DaySky } from '@/src/modules/landing/client/landing/system';
import { FAQ_ITEMS } from '@/src/modules/landing/client/landing/sections/FaqClosingSection/faqItems';

const VideoExplainer = dynamic(
  () => import('@/src/modules/landing/client/landing/VideoExplainer').then((mod) => mod.VideoExplainer),
  {
    loading: () => <div style={{ minHeight: '100vh' }} data-sky="night" />,
  }
);

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://undone.in';

export const metadata: Metadata = {
  title: 'Turn Any Rabbit Hole & Video into Bite-Sized Learning Quests',
  description:
    'Master any skill in 5 minutes a day. Undone converts long YouTube playlists, courses, and articles into interactive microlearning quests with AI guidance, distraction-free playback, and habit streaks.',
  keywords: [
    'Undone',
    'AI microlearning',
    'microlearning app',
    'turn YouTube into courses',
    'convert YouTube playlist to course',
    'AI study planner',
    'habit tracking',
    'spaced repetition',
    'cohort-based learning',
    'distraction-free video player',
    'bite-sized courses',
    'learning streaks',
    'interstitial learning',
    'self-directed learning',
  ],
  alternates: {
    canonical: siteUrl,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: siteUrl,
    siteName: 'Undone',
    title: 'Undone > Turn Any Rabbit Hole & Video into Bite-Sized Learning Quests',
    description:
      'Master any skill in 5 minutes a day. Undone converts long YouTube playlists, courses, and articles into interactive microlearning quests with AI guidance, distraction-free playback, and habit streaks.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Undone > Turn Any Rabbit Hole & Video into Bite-Sized Learning Quests',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Undone > Turn Any Rabbit Hole & Video into Bite-Sized Learning Quests',
    description:
      'Master any skill in 5 minutes a day. Undone converts long YouTube playlists, courses, and articles into interactive microlearning quests with AI guidance and habit streaks.',
    images: ['/twitter-image.png'],
    creator: '@Undone',
    site: '@Undone',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function LandingPage() {
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        url: siteUrl,
        name: 'Undone',
        description:
          'Turn existing curiosity into lasting understanding. Seamlessly learn from YouTube, articles, and podcasts in the spare moments of everyday life.',
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${siteUrl}/quest/new?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Organization',
        '@id': `${siteUrl}/#organization`,
        name: 'Undone',
        url: siteUrl,
        logo: {
          '@type': 'ImageObject',
          url: `${siteUrl}/undone-logo-transparent.svg`,
          width: 512,
          height: 512,
        },
        sameAs: [
          'https://x.com/undone',
          'https://github.com/th-efool/undone-site',
        ],
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${siteUrl}/#app`,
        name: 'Undone',
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web, iOS, Android',
        url: siteUrl,
        description:
          'AI-powered microlearning platform converting long-form video into bite-sized daily lessons with streak tracking and cohorts.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        featureList: [
          'Convert YouTube playlists into interactive courses',
          '5-minute bite-sized microlearning chunks',
          'Distraction-free focus media player',
          '12D pedagogical vector learning engine',
          'Daily streak and habit consistency tracking',
          'Collaborative cohort study rooms',
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': `${siteUrl}/#faq`,
        mainEntity: FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer },
        })),
      },
      {
        '@type': 'HowTo',
        '@id': `${siteUrl}/#howto`,
        name: 'How to Turn Any YouTube Playlist or Topic into a Microlearning Quest',
        description:
          'Step-by-step walkthrough on converting long videos and sprawling playlists into structured 5-minute daily microlearning quests with Undone.',
        totalTime: 'PT5M',
        step: [
          {
            '@type': 'HowToStep',
            position: 1,
            name: 'Drop In Any Source',
            text: 'Paste a 2-hour YouTube video, course playlist, Notion document, or topic in the Undone search interface.',
          },
          {
            '@type': 'HowToStep',
            position: 2,
            name: 'AI Pedagogical Chunking',
            text: 'Our 12D vector space algorithm slices content into logical, 5-minute interactive quest chunks with automated notes and takeaways.',
          },
          {
            '@type': 'HowToStep',
            position: 3,
            name: 'Learn & Build Compounding Streaks',
            text: 'Watch distraction-free video chunks, maintain your daily study streak, and retain knowledge with spaced repetition checkpoints.',
          },
        ],
      },
      {
        '@type': 'VideoObject',
        '@id': `${siteUrl}/#video-explainer`,
        name: 'Undone — Curiosity with a Finish Line',
        description:
          'Watch how Undone turns fragmented interstitial moments and long-form YouTube videos into compounding knowledge.',
        thumbnailUrl: [`${siteUrl}/images/hero-poster.webp`, `${siteUrl}/og-image.png`],
        uploadDate: '2026-01-01T08:00:00+00:00',
        contentUrl: process.env.NEXT_PUBLIC_EXPLAINER_VIDEO_MP4_URL || `${siteUrl}/videos/undone-investor-film.mp4`,
        embedUrl: `${siteUrl}/#video-explainer`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <div className="lx-root" data-sky="dawn">
        <DaySky />
        <div className="lx-grain" aria-hidden="true" />
        <main id="main-content">
          <Hero />
          <VideoExplainer />
          <CoreFlipSection />
          <WhyFeedMattersSection />
          <SmartSegmentsSection />
          <PlayerShowcaseSection />
          <FlexibleOrderSection />
          <EverydayMomentsSection />
          <CompoundingPayoffSection />
          <FaqClosingSection />
        </main>
      </div>
    </>
  );
}
