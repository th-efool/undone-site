export const SETTINGS_SECTIONS = ['account', 'plans', 'family', 'mcp', 'feed', 'home', 'social', 'notifications', 'notes', 'rooms'] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number];

const known = (value: unknown) => SETTINGS_SECTIONS.find((id) => id === value);
/** Which section an address opens. Older links say it with `?tab=`. */
export function sectionOf(path: string | undefined, tab: unknown): SettingsSectionId {
  const named = tab === 'billing' ? 'plans' : known(tab);
  return named ?? known(path) ?? 'account';
}
