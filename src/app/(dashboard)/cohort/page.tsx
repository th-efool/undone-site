import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SHARE_IMAGE } from '@/src/shared/lib/shareImage';

export const metadata: Metadata = {
  title: 'Cohorts',
  description: 'View and manage your Undone cohorts.',
  openGraph: {
    title: 'Undone > Cohorts',
    description: 'View and manage your Undone cohorts.',
    type: 'website',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    images: [SHARE_IMAGE],
    title: 'Undone > Cohorts',
    description: 'View and manage your Undone cohorts.',
  },
};

export default async function CohortIndexPage() {
  redirect('/explore');
}

