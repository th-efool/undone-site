'use client';

import { useState } from 'react';
import Link from 'next/link';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronRight, LogOut, Presentation, Settings, UserRound, X } from 'lucide-react';
import { AccountFace, AccountScene, AccountToday } from '@/src/client/components/global/Account/AccountParts';
import { useAccount } from '@/src/client/components/global/Account/useAccount';
import { usePullDown } from '@/src/client/mobile/components/PullSheet/usePullDown';
import styles from './AccountButton.module.css';

/** The account on phones: my face at the top of Home, and a sheet that comes up from the bottom. Computers have `ProfilePill`. */
export function AccountButton() {
  const [open, setOpen] = useState(false);
  const account = useAccount(open);
  const { mine, name, handle, loading, leaving } = account;
  const sheet = usePullDown(() => setOpen(false));
  const close = () => setOpen(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className={styles.account} aria-label="Your account">
        <AccountFace account={account} className={styles.avatar} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <Dialog.Content ref={sheet} className={styles.sheet} aria-describedby={undefined}>
          <AccountScene account={account} className={styles.scene} />
          <span className={styles.handle} aria-hidden="true" />
          <Dialog.Close className={styles.close} aria-label="Close"><X aria-hidden="true" /></Dialog.Close>
          <div className={styles.body}>
            <AccountFace account={account} className={styles.portrait} />
            <Dialog.Title className={styles.name}>{mine ? name : 'Just looking around'}</Dialog.Title>
            {handle && <p className={styles.username}>{handle}</p>}
            {mine
              ? !account.failed && <AccountToday card={account.card} className={styles.today} />
              : (
                <div className={styles.guest}>
                  <p>Make an account and your streak, notes and cohorts stay yours.</p>
                  <button type="button" className={styles.join} disabled={leaving} onClick={account.signIn}>Sign up or log in</button>
                </div>
              )}
            <div className={styles.items}>
              {mine && <Link href="/u" className={styles.item} onClick={close}><UserRound aria-hidden="true" /><span>Your profile</span><ChevronRight aria-hidden="true" /></Link>}
              {account.card?.runs && <Link href="/cohort/manage" className={styles.item} onClick={close}><Presentation aria-hidden="true" /><span>Cohorts you run</span><ChevronRight aria-hidden="true" /></Link>}
              <Link href="/settings" className={styles.item} onClick={close}><Settings aria-hidden="true" /><span>Settings</span><ChevronRight aria-hidden="true" /></Link>
            </div>
            {mine && <button type="button" className={styles.leave} disabled={leaving || loading} onClick={account.logOut}><LogOut aria-hidden="true" />{leaving ? 'Logging out…' : 'Log out'}</button>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
