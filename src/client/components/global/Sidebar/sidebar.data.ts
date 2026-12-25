import type { LucideIcon } from 'lucide-react';
import { Compass, House, MessageCircle, NotebookPen, Play } from 'lucide-react';

export interface SidebarItemConfig {
  href: string;
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  hidden?: boolean;
}

// Inactive items kept for reference / re-enabling in the future
export const INACTIVE_SIDEBAR_ITEMS: readonly SidebarItemConfig[] = [
  {
    href: '/explore',
    label: 'Explore',
    icon: Compass,
    disabled: true,
    hidden: true,
  },
  {
    href: '/notes',
    label: 'Notes',
    icon: NotebookPen,
    disabled: true,
    hidden: true,
  },
] as const;

/** Whether a page belongs to an entry. Profiles and finding people are part of the social page. */
export const isIn = (pathname: string, href: string) =>
  pathname === href || (href !== '/home' && pathname.startsWith(href)) || (href === '/social' && /^\/(people|u)(\/|$)/.test(pathname));

export const SIDEBAR_ITEMS: readonly SidebarItemConfig[] = [
  {
    href: '/play',
    label: 'Play',
    icon: Play,
  },
  {
    href: '/home',
    label: 'Home',
    icon: House,
  },
  {
    href: '/explore',
    label: 'Explore',
    icon: Compass,
  },
  {
    href: '/social',
    label: 'Social',
    icon: MessageCircle,
  },
  {
    href: '/notes',
    label: 'Notes',
    icon: NotebookPen,
  },
] as const;

