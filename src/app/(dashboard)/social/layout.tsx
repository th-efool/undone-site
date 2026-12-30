import type { Metadata } from 'next';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';

const title = 'Undone > Social';
const description = 'Everybody you know on Undone, in one place: who did their day, your chats and your groups.';

export const metadata: Metadata = {
  title: 'Social',
  description,
  robots: { index: false },
  openGraph: { title, description, type: 'website', images: [SHARE_IMAGE] },
  twitter: { card: 'summary_large_image', title, description, images: [SHARE_IMAGE] },
};

export default function SocialLayout({ children }: { children: React.ReactNode }) {
  return children;
}
