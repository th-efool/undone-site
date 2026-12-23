import type { Metadata, Viewport } from 'next';
import { Waitlist } from '@/src/modules/landing/client/waitlist';

const title = 'Undone > Get in early';
const description = 'Everything you always meant to get into, a few minutes at a time. Leave your email and number, and your phone will buzz for a good reason.';

export const metadata: Metadata = {
  title: 'Get in early',
  description,
  alternates: { canonical: '/waitlist' },
  openGraph: { type: 'website', url: '/waitlist', siteName: 'Undone', title, description, images: [{ url: '/images/share/waitlist.jpg', width: 1200, height: 630, alt: 'Soon, your phone will buzz for a good reason. A phone on a bedside table bursts with planets, ships and tigers.' }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/images/share/waitlist.jpg'] },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0a1236' };

export default function WaitlistPage() {
  return <Waitlist />;
}
