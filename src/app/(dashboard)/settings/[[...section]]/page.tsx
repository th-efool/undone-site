import { SettingsScreen, type SettingsSectionId } from '@/src/client/screens/settings/SettingsScreen';

const VALID_SECTIONS = new Set<SettingsSectionId>([
  'feed',
  'home',
  'social',
  'notifications',
  'notes',
  'account',
]);

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  const candidate = section?.[0] as SettingsSectionId | undefined;
  const initialSection: SettingsSectionId =
    candidate && VALID_SECTIONS.has(candidate) ? candidate : 'feed';

  return <SettingsScreen initialSection={initialSection} />;
}
