import { Metadata } from 'next';
import { Bricolage_Grotesque } from 'next/font/google';
import '@/src/modules/landing/client/landing/system/landing.css';

const siteUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://undone.in';

// Landing-only display face. Variable axes (opsz, wdth, wght) drive the kinetic headlines.
const bricolage = Bricolage_Grotesque({
  variable: '--font-bricolage',
  subsets: ['latin'],
  axes: ['opsz', 'wdth'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'For a more curious you',
  description: 'Turn existing curiosity into lasting understanding. Seamlessly learn from YouTube, articles, and podcasts in the spare moments of everyday life — without managing courses or schedules.',
  openGraph: {
    title: 'Undone > For a more curious you',
    description: 'Turn existing curiosity into lasting understanding. Seamlessly learn from YouTube, articles, and podcasts in the spare moments of everyday life without managing courses or schedules.',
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
    description: 'Turn existing curiosity into lasting understanding. Seamlessly learn from YouTube, articles, and podcasts in everyday moments.',
    images: ['/twitter-image.png'],
  },
};

// Structured data lives in page.tsx only; emitting it here as well duplicated the @graph nodes.
export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return <div className={bricolage.variable}>{children}</div>;
}
