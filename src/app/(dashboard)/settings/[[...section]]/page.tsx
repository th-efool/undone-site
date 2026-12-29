import type { Metadata } from 'next';
import { SettingsScreen } from '@/src/client/screens/settings/SettingsScreen';
import { sectionOf } from '@/src/client/screens/settings/sections';

export const metadata: Metadata = {
  title: 'Settings',
  robots: { index: false },
};

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ section?: string[] }>; searchParams: Promise<{ tab?: string }> }) {
  const section = sectionOf((await params).section?.[0], (await searchParams).tab);
  return <SettingsScreen key={section} initialSection={section} />;
}
