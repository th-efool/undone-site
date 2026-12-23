import { Metadata } from 'next';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';

export const metadata: Metadata = {
  title: 'Messages',
  description: 'Connect and chat with your cohort members on Undone. Stay updated with your study groups.',
  openGraph: {
    title: 'Undone > Messages',
    description: 'Connect and chat with your cohort members on Undone. Stay updated with your study groups.',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    images: [SHARE_IMAGE],
    title: 'Undone > Messages',
    description: 'Connect and chat with your cohort members on Undone. Stay updated with your study groups.',
  },
};

export default function MessageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
