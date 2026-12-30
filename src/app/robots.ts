import type { MetadataRoute } from 'next';

const BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.undone.one').replace(/\/$/, '');

const AI_SCRAPER_BOTS = [
  'GPTBot',
  'ChatGPT-User',
  'ClaudeBot',
  'anthropic-ai',
  'CCBot',
  'Google-Extended',
  'Bytespider',
  'Diffbot',
  'Omgili',
  'Omgilibot',
  'FacebookBot',
  'meta-externalagent',
  'Amazonbot',
  'PerplexityBot',
];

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
          '/settings',
          '/signups',
        ],
      },
      {
        userAgent: AI_SCRAPER_BOTS,
        disallow: '/',
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
