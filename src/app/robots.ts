import type { MetadataRoute } from 'next';

const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one').replace(/\/$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/studyroom/',
          '/notes/',
          '/social',
          '/people',
          '/u/',
          '/create-cohort',
          '/quest/',
          '/home',
          '/play',
          '/explore',
          '/invite/',
          '/friend/',
        ],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
