import type { Metadata } from 'next';
import dynamic from 'next/dynamic';
import { Hero } from '@/src/client/screens/landing';

const VideoExplainer = dynamic(
  () => import('@/src/client/screens/landing/VideoExplainer').then((mod) => mod.VideoExplainer),
  {
    loading: () => <div style={{ minHeight: '100vh', backgroundColor: '#0E1738' }} />,
  }
);

const CoreFlipSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.CoreFlipSection)
);
const PlayerShowcaseSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.PlayerShowcaseSection)
);
const SmartSegmentsSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.SmartSegmentsSection)
);
const WhyFeedMattersSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.WhyFeedMattersSection)
);
const FlexibleOrderSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.FlexibleOrderSection)
);
const EverydayMomentsSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.EverydayMomentsSection)
);
const CompoundingPayoffSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.CompoundingPayoffSection)
);
const FaqClosingSection = dynamic(() =>
  import('@/src/client/screens/landing/sections').then((mod) => mod.FaqClosingSection)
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
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: '4.9',
          reviewCount: '1280',
          bestRating: '5',
          worstRating: '1',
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
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Do courses need to be designed as microlearning first?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. Bring any full-length lecture, tutorial, or playlist — Undone automatically breaks long-form material into situation-matched segments without losing depth.',
            },
          },
          {
            '@type': 'Question',
            name: 'Can I paste any normal YouTube video or playlist?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. Paste any public YouTube video, recorded lecture, or saved playlist URL and Undone turns it into a structured, distraction-free learning feed.',
            },
          },
          {
            '@type': 'Question',
            name: 'Do I have to watch chapters in strict order?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. When a heavy chapter would stall your momentum, Undone routes you to an audio-friendly, lighter, or exploratory segment that fits your moment and saves dense theory for when you are sharp.',
            },
          },
          {
            '@type': 'Question',
            name: 'How is Undone different from 2-minute summary apps?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Summary apps strip out the real depth of a course. Undone keeps 100% of the original material you chose and adapts how it is served to your time and energy.',
            },
          },
          {
            '@type': 'Question',
            name: 'Is Undone free to start?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. You can start for free with your saved playlists, use the distraction-free adaptive player, and build daily momentum right away.',
            },
          },
        ],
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
      <main id="main-content">
        <Hero />
        <VideoExplainer />
        <CoreFlipSection />
        <PlayerShowcaseSection />
        <SmartSegmentsSection />
        <WhyFeedMattersSection />
        <FlexibleOrderSection />
        <EverydayMomentsSection />
        <CompoundingPayoffSection />
        <FaqClosingSection />
      </main>
    </>
  );
}
