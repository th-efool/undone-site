import { Metadata } from 'next';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://undone.in';

export const metadata: Metadata = {
  title: 'For a more curious you',
  description: 'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
  openGraph: {
    title: 'Undone > For a more curious you',
    description: 'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
    url: siteUrl,
    type: 'website',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Undone — Turn curiosity into lasting understanding',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Undone > For a more curious you',
    description: 'Finish the books, videos and articles you never got back to, a few minutes at a time. Press play, and it’s just what you needed. On your own or with friends.',
    images: ['/twitter-image.png'],
  },
};

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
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
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {children}
    </>
  );
}
