import type { Metadata } from 'next';
import {
  TopBar,
  Pace,
  Hero,
  DayStorySection,
  PileSection,
  GoodPartsSection,
  ChoosingSection,
  NeighboursSection,
  FaqClosingSection,
} from '@/src/modules/landing/client/landing';
import { FAQ_ITEMS } from '@/src/modules/landing/shared/faq';
import styles from './page.module.css';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';
import { serializeJsonLd } from '@/src/shared/lib/jsonLd';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one';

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
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Undone > Finish Anything Long, a Little at a Time',
    description:
      'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
    images: [SHARE_IMAGE],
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
          'https://github.com/th-efool/undone-site',
        ],
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${siteUrl}/#app`,
        name: 'Undone',
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        url: siteUrl,
        description:
          'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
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
        mainEntity: FAQ_ITEMS.map(({ question, answer }) => ({
          '@type': 'Question',
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: answer },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}
      />
      <main id="main-content" className={styles.page}>
        <Pace />
        <TopBar />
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
