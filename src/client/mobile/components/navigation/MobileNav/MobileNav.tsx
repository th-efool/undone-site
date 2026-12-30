'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { getRouteTheme } from '@/src/client/config/routeThemeConfig';
import { useTheme } from '@/src/client/hooks/useTheme';
import { SIDEBAR_ITEMS, isIn } from '@/src/client/components/global/Sidebar/sidebar.data';
import { SocialDot } from '@/src/client/components/global/Sidebar/SocialDot';

import styles from './MobileNav.module.css';

const TAB_ORDER = ['/home', '/explore', '/play', '/social', '/notes'];
const TABS = SIDEBAR_ITEMS.filter((item) => !item.hidden && !item.disabled).sort(
  (a, b) => TAB_ORDER.indexOf(a.href) - TAB_ORDER.indexOf(b.href),
);

/** Full-screen routes bring their own controls. Other views can hide the bar with <body data-mobile-nav="hidden">. */
export function isImmersiveRoute(pathname: string): boolean {
  return pathname === '/play' || /^\/studyroom\/[^/]+/.test(pathname);
}

export function MobileNav() {
  const pathname = usePathname();
  const { isDark, mounted } = useTheme();
  const isDarkTheme = mounted ? isDark : getRouteTheme(pathname) === 'dark';
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    const vv = window.visualViewport;

    const webHandler = () => {
      const keyboardOpen = vv ? vv.height < window.innerHeight * 0.75 : false;
      navRef.current?.classList.toggle(styles.keyboardHidden, keyboardOpen);
    };

    // Set window.advertMode = true by hand to hide the bar while recording promos.
    const advertInterval = setInterval(() => {
      // @ts-expect-error Window.advertMode is an injected global property
      if (window.advertMode) {
        navRef.current?.classList.add(styles.keyboardHidden);
        document.body.classList.add('advert-mode-active');
      } else {
        // Only remove if keyboard isn't open
        const keyboardOpen = vv ? vv.height < window.innerHeight * 0.75 : false;
        if (!keyboardOpen) navRef.current?.classList.remove(styles.keyboardHidden);
        document.body.classList.remove('advert-mode-active');
      }
    }, 500);

    if (vv) vv.addEventListener('resize', webHandler);

    void (async () => {
      try {
        const Keyboard = (window as any).Capacitor?.Plugins?.Keyboard;

        if (!cancelled && Keyboard) {
          await Keyboard.addListener('keyboardWillShow', () => {
            navRef.current?.classList.add(styles.keyboardHidden);
          });
          await Keyboard.addListener('keyboardWillHide', () => {
            navRef.current?.classList.remove(styles.keyboardHidden);
          });
        }
      } catch {
        // Web fallback handled above
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(advertInterval);
      if (vv) vv.removeEventListener('resize', webHandler);
    };
  }, []);

  if (isImmersiveRoute(pathname)) return null;

  return (
    <nav
      ref={navRef}
      className={clsx(styles.mobileNav, isDarkTheme && styles.darkNav)}
      aria-label="Mobile Navigation"
    >
      <div className={styles.navigation}>
        {TABS.map((item) => {
          const Icon = item.icon;
          const isActive = isIn(pathname, item.href);

          if (item.href === '/play') {
            return (
              <Link key={item.href} href={item.href} prefetch={true} className={styles.playItem} aria-label={item.label}>
                <Icon size={18} fill="currentColor" aria-hidden="true" />
              </Link>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={true}
              className={clsx(styles.navItem, isActive && styles.active)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon size={22} strokeWidth={isActive ? 2.1 : 1.6} aria-hidden="true" />
              {item.href === '/social' && <SocialDot />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
