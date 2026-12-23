import type { Metadata } from 'next';
import {
  HandBar,
  Pace,
  Hero,
  DayStorySection,
  PileSection,
  GoodPartsSection,
  ChoosingSection,
  NeighboursSection,
  FaqClosingSection,
} from '@/src/modules/landing/client/landing';
import styles from './page.module.css';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://undone.in';

export const metadata: Metadata = {
  title: 'Finish Anything Long, a Little at a Time',
  description:
    'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
  keywords: [
    'Undone',
    'finish what you started',
    'microlearning app',
    'turn YouTube into courses',
    'convert YouTube playlist to course',
    'learn from books and PDFs',
    'learn in short sessions',
    'learn with friends',
    'online study rooms',
    'bite-sized courses',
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
    title: 'Undone > Finish Anything Long, a Little at a Time',
    description:
      'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Undone > Finish Anything Long, a Little at a Time',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Undone > Finish Anything Long, a Little at a Time',
    description:
      'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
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
          'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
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
          'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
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
          'Finish long videos, books and articles in a few minutes at a time',
          'Press play and get something that suits the moment',
          'Have a page read to you when your hands are full',
          'Learn the same thing with friends and talk about it',
          'Study rooms with one timer for everyone',
        ],
      },
      {
        '@type': 'FAQPage',
        '@id': `${siteUrl}/#faq`,
        mainEntity: [
          {
            '@type': 'Question',
            name: 'What do I have to do?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Add a link, a file or some text. Undone breaks it into pieces that take a few minutes and lines them up. You just start.',
            },
          },
          {
            '@type': 'Question',
            name: 'What can I bring?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Videos and playlists from YouTube, PDFs, books saved as a PDF, articles, web pages and your own notes. Nothing in mind? Type what you want to learn.',
            },
          },
          {
            '@type': 'Question',
            name: 'Can my friends join?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. Share the link and they get the same pieces and a group chat with you. You can also meet in a study room.',
            },
          },
          {
            '@type': 'Question',
            name: 'Do I have to go in order?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. Follow the order Undone suggests or jump to what you feel like. It remembers what you’ve done.',
            },
          },
          {
            '@type': 'Question',
            name: 'Is it free?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes, you can start for free. No credit card needed.',
            },
          },
        ],
      },
      {
        '@type': 'HowTo',
        '@id': `${siteUrl}/#howto`,
        name: 'How to Finally Finish Something Long',
        description:
          'Bring the thing you never finished, and enjoy it a few minutes at a time.',
        totalTime: 'PT5M',
        step: [
          {
            '@type': 'HowToStep',
            position: 1,
            name: 'Bring what you never finished',
            text: 'A long video, a book as a PDF, an article, or just something you have always wondered about.',
          },
          {
            '@type': 'HowToStep',
            position: 2,
            name: 'Press play when you have a minute',
            text: 'On the bus, over the dishes, before bed. There is always something that suits the moment.',
          },
          {
            '@type': 'HowToStep',
            position: 3,
            name: 'Watch the pile disappear',
            text: 'A few minutes most days, on your own or with friends, until nothing is left undone.',
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <main id="main-content" className={styles.page}>
        <Pace />
        <HandBar />
        <Hero />
        <DayStorySection />
        <PileSection />
        <GoodPartsSection />
        <ChoosingSection />
        <NeighboursSection />
        <FaqClosingSection />
      </main>
    </>
  );
}
