'use client';

import { Suspense, useEffect } from 'react';
import type { PropsWithChildren } from 'react';
import { usePathname } from 'next/navigation';

import clsx from 'clsx';
import { resolveEffectiveTheme, applyThemeToDocument, getRouteTheme } from '@/src/client/config/routeThemeConfig';
import { useTheme } from '@/src/client/hooks/useTheme';
import { useExperience } from '@/src/client/hooks/useExperience';
import { MobileNav, isImmersiveRoute } from '@/src/client/mobile/components/navigation/MobileNav/MobileNav';
import { useSession } from 'next-auth/react';
import { Sidebar } from '../Sidebar';
import { NetworkOfflineIndicator } from '../NetworkOfflineIndicator/NetworkOfflineIndicator';
import { RoutePreserver } from './RoutePreserver';
import dynamic from 'next/dynamic';
import { CommandTriggerProvider, useCommandContext } from '../CommandPalette';
import { RealtimeProvider } from '@/src/client/realtime';

const CommandPalette = dynamic(
  () => import('../CommandPalette').then((mod) => mod.CommandPalette),
  { ssr: false }
);

import styles from './DashboardShell.module.css';

function useSafeSession() {
  try {
    return useSession();
  } catch {
    return { data: null, status: 'unauthenticated' as const };
  }
}

function DashboardInner({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const experience = useExperience();
  const isPlayPage = pathname === '/play';
  const { isDark: themeDark, mounted } = useTheme();
  const effectiveTheme = mounted ? (themeDark ? 'dark' : 'light') : resolveEffectiveTheme(pathname);
  const isDark = effectiveTheme === 'dark';
  const { open, onOpenChange } = useCommandContext();
  const { data: session } = useSafeSession();
  const userId = session?.user?.id ?? null;

  // Synchronize document.documentElement (<html>) and color-scheme with effective theme
  // Resolves Defect 3.1: ensures body portals and dialogs inherit route theme
  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
  }, [pathname, effectiveTheme]);

  // The server counts days in the learner's own time zone.
  useEffect(() => {
    document.cookie = `tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  // ⌘K / Ctrl+K global shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        onOpenChange((prev: boolean) => !prev);
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onOpenChange]);

  return (
    // Only study rooms talk over the live connection; nobody else should hold one open.
    <RealtimeProvider userId={pathname?.startsWith('/studyroom') ? userId : null}>
      <div
        data-theme={isDark ? "dark" : "light"}
        data-experience={experience}
        data-immersive={isImmersiveRoute(pathname) || undefined}
        className={clsx(
          styles.shell,
          isPlayPage && styles.playShell,
          isDark && styles.darkShell
        )}
      >
        <NetworkOfflineIndicator />
        {experience === 'mobile' ? <MobileNav /> : <Sidebar />}
        <div
          id="main-content"
          className={clsx(
            styles.content,
            isPlayPage && styles.playContent
          )}
        >
          <RoutePreserver>{children}</RoutePreserver>
        </div>
      </div>
      {open && <CommandPalette open={open} onOpenChange={onOpenChange} />}
    </RealtimeProvider>
  );
}

export function DashboardShell({ children }: PropsWithChildren) {
  return (
    <CommandTriggerProvider>
      <DashboardInner>{children}</DashboardInner>
    </CommandTriggerProvider>
  );
}
