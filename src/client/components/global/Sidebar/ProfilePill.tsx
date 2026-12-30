'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as Popover from '@radix-ui/react-popover';
import { ArrowRight, LogOut, Moon, Presentation, Settings, Sun, UserRound } from 'lucide-react';
import { getRoutePolicy, getRouteTheme } from '@/src/client/config/routeThemeConfig';
import { useTheme } from '@/src/client/hooks/useTheme';
import { AccountFace, AccountScene, AccountToday } from '../Account/AccountParts';
import { useAccount } from '../Account/useAccount';
import styles from './ProfilePill.module.css';

/** Up and down walk through what can be picked, round and round. Tab and Escape are the popover's. */
function walk(event: React.KeyboardEvent<HTMLElement>) {
  const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-pick]:not(:disabled)')];
  const now = all.indexOf(document.activeElement as HTMLElement);
  const next = event.key === 'ArrowDown' ? now + 1 : event.key === 'ArrowUp' ? (now < 0 ? all.length : now) - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? all.length - 1 : null;
  if (next === null || !all.length) return;
  event.preventDefault();
  all[(next + all.length) % all.length].focus();
}

/** My face at the foot of the rail, and the account card that opens beside it. */
export function ProfilePill() {
  const pathname = usePathname();
  const { theme, toggleTheme, mounted } = useTheme();
  const look = mounted ? theme : getRouteTheme(pathname);
  const canToggleTheme = mounted && !getRoutePolicy(pathname);
  const [open, setOpen] = useState(false);
  const account = useAccount(open);
  const { mine, name, handle, loading, leaving } = account;
  const close = () => setOpen(false);

  return (
    <div className={styles.container}>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger className={styles.pill} aria-label={mine && !loading ? `Your account, ${name}` : 'Your account'} onPointerEnter={account.warm} onFocus={account.warm}>
          <AccountFace account={account} className={styles.avatar} />
        </Popover.Trigger>
        <Popover.Portal>
          <div className="ud-popover-portal">
            <Popover.Content
              className={styles.card} data-look={look} aria-label="Your account"
              side="right" align="end" sideOffset={16} collisionPadding={12} onKeyDown={walk}
              // By itself it would skip the links and start at "Log out".
              onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).querySelector<HTMLElement>('[data-pick]')?.focus({ preventScroll: true }); }}
            >
              <AccountScene account={account} className={styles.scene} />
              <div className={styles.who}>
                <AccountFace account={account} className={styles.portrait} />
                <h2 className={styles.name}>{mine ? name : 'Just looking around'}</h2>
                {handle && <p className={styles.handle}>{handle}</p>}
              </div>
              {mine
                ? !account.failed && <AccountToday card={account.card} className={styles.today} />
                : (
                  <div className={styles.guest}>
                    <p>Make an account and your streak, notes and cohorts stay yours.</p>
                    <button type="button" data-pick="" className={styles.join} disabled={leaving} onClick={account.signIn}>Sign up or log in<ArrowRight aria-hidden="true" /></button>
                  </div>
                )}
              <div className={styles.items}>
                {mine && <Link href="/u" data-pick="" className={styles.item} onClick={close}><UserRound aria-hidden="true" />Your profile</Link>}
                {account.card?.runs && <Link href="/cohort/manage" data-pick="" className={styles.item} onClick={close}><Presentation aria-hidden="true" />Cohorts you run</Link>}
                {canToggleTheme && (
                  <button type="button" data-pick="" className={styles.item} onClick={toggleTheme}>
                    {look === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
                    {look === 'dark' ? 'Light mode' : 'Dark mode'}
                  </button>
                )}
                <Link href="/settings" data-pick="" className={styles.item} onClick={close}><Settings aria-hidden="true" />Settings</Link>
                {mine && <button type="button" data-pick="" data-leave="" className={styles.item} disabled={leaving || loading} onClick={account.logOut}><LogOut aria-hidden="true" />{leaving ? 'Logging out…' : 'Log out'}</button>}
              </div>
            </Popover.Content>
          </div>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
