import type { MetadataRoute } from 'next';
import { listPublicCohortsForSitemap } from '@/src/modules/cohort/server/cohort/public-cohort';

const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one').replace(/\/$/, '');

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Core static marketing and informational pages
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${BASE_URL}`,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${BASE_URL}/waitlist`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/features/microlearning`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/features/ai-study-planner`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/policy`,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
    {
      url: `${BASE_URL}/terms`,
      changeFrequency: 'monthly',
      priority: 0.3,
    },
  ];

  let publicCohorts: Array<{ id: string; updatedAt: Date; publishedAt: Date | null }> = [];
  try {
    publicCohorts = await listPublicCohortsForSitemap(5000);
  } catch (error) {
    console.error('Failed to list public cohorts for sitemap:', error);
  }

  const cohortRoutes: MetadataRoute.Sitemap = publicCohorts.flatMap((cohort) => {
    const lastModified = cohort.updatedAt || cohort.publishedAt || undefined;
    return [
      {
        url: `${BASE_URL}/cohort/${cohort.id}/overview`,
        lastModified,
        changeFrequency: 'weekly',
        priority: 0.8,
      },
    ];
  });

  return [...staticRoutes, ...cohortRoutes];
}

