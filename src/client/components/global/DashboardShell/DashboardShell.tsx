'use client';

import { Suspense, useEffect } from 'react';
import type { PropsWithChildren } from 'react';
import { usePathname } from 'next/navigation';

import clsx from 'clsx';
import { resolveEffectiveTheme, applyThemeToDocument, getRouteTheme } from '@/src/client/config/routeThemeConfig';
import { useTheme } from '@/src/client/hooks/useTheme';
import { useExperience } from '@/src/client/hooks/useExperience';
import { MobileNav, isImmersiveRoute } from '@/src/client/mobile/components/navigation/MobileNav/MobileNav';
import { Sidebar } from '../Sidebar';
import { NetworkOfflineIndicator } from '../NetworkOfflineIndicator/NetworkOfflineIndicator';
import { RoutePreserver } from './RoutePreserver';
import { SectionErrorBoundary } from '../ErrorBoundary/SectionErrorBoundary';
import dynamic from 'next/dynamic';
import { CommandTriggerProvider, useCommandContext } from '../CommandPalette/CommandTrigger';

const CommandPalette = dynamic(
  () => import('../CommandPalette').then((mod) => mod.CommandPalette),
  { ssr: false }
);

import styles from './DashboardShell.module.css';

function DashboardInner({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const experience = useExperience();
  const isPlayPage = pathname === '/play';
  const { isDark: themeDark, mounted } = useTheme();
  const effectiveTheme = mounted ? (themeDark ? 'dark' : 'light') : getRouteTheme(pathname);
  const isDark = effectiveTheme === 'dark';
  const { open, onOpenChange } = useCommandContext();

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
    <>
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
          <SectionErrorBoundary name="Page content" key={pathname}>
            <RoutePreserver>{children}</RoutePreserver>
          </SectionErrorBoundary>
        </div>
      </div>
      {open && (
        <SectionErrorBoundary name="Command palette" compact>
          <CommandPalette open={open} onOpenChange={onOpenChange} />
        </SectionErrorBoundary>
      )}
    </>
  );
}

export function DashboardShell({ children }: PropsWithChildren) {
  return (
    <CommandTriggerProvider>
      <DashboardInner>{children}</DashboardInner>
    </CommandTriggerProvider>
  );
}
