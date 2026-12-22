import { Metadata } from 'next';
import { Explore } from '@/src/modules/feed-home/client/explore';
import { getExploreCatalog } from '@/src/modules/feed-home/server/explore/catalog.service';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Explore',
  description: 'Discover new cohorts, quests, and events on Undone. Join the community and start your journey.',
  openGraph: {
    title: 'Undone > Explore',
    description: 'Discover new cohorts, quests, and events on Undone. Join the community and start your journey.',
    url: 'https://undone.in/explore',
    siteName: 'Undone',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Undone > Explore',
    description: 'Discover new cohorts, quests, and events on Undone. Join the community and start your journey.',
  },
};

export default async function ExplorePage() {
  // If the database is down the browser asks /api/explore itself and can offer a retry.
  const catalog = await getExploreCatalog().catch((error: unknown) => {
    console.error('[Explore] catalogue failed:', error);
    return undefined;
  });
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "name": "Undone > Explore",
    "description": "Discover new cohorts, quests, and events on Undone. Join the community and start your journey."
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <h1 className="sr-only">Explore Undone</h1>
      <Explore initial={catalog} />
    </>
  );
}
