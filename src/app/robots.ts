import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/features/microlearning',
          '/features/ai-study-planner',
          '/cohort/*',
          '/waitlist',
          '/policy',
          '/terms',
          '/auth',
        ],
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
      {
        userAgent: 'Googlebot',
        allow: '/',
        disallow: ['/api/', '/studyroom/', '/notes/'],
      },
      {
        userAgent: 'Bingbot',
        allow: '/',
        disallow: ['/api/', '/studyroom/', '/notes/'],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
    host: BASE_URL,
  };
}
