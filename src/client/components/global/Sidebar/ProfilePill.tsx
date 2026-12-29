import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LogOut, Presentation, Settings, UserRound, UserSearch } from 'lucide-react';
import { useSession, signOut } from 'next-auth/react';
import { arrive, leave } from '@/src/client/repositories/deviceData';
import styles from './ProfilePill.module.css';

export function ProfilePill() {
  const { data: session } = useSession();
  const [isOpen, setIsOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const pillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (pillRef.current && !pillRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const user = session?.user;
  const userId = user?.id;
  useEffect(() => { if (userId) arrive(userId); }, [userId]);
  const initial = user?.name ? user.name.charAt(0).toUpperCase() : 'G';

  return (
    <div className={styles.container} ref={pillRef}>
      {isOpen && (
        <div className={styles.dropdown} role="menu" aria-label="User account menu">
          {user ? (
            <>
              <div className={styles.userInfo}>
                <span className={styles.name}>{user.name || 'User'}</span>
                <span className={styles.email}>{user.email}</span>
              </div>
              <div className={styles.divider} />
              <Link href="/u" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><UserRound size={16} />Your profile</Link>
              <Link href="/people" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><UserSearch size={16} />Find people</Link>
              <Link href="/cohort/manage" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><Presentation size={16} />Cohorts you run</Link>
              <Link href="/settings" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><Settings size={16} />Settings</Link>
              <Link href="/settings/plans" className={styles.item} role="menuitem" onClick={() => setIsOpen(false)}><Settings size={16} />Plans, Family &amp; MCP</Link>
              <div className={styles.divider} />
              <button
                type="button"
                onClick={() => {
                  void leave(userId).finally(() => signOut({ callbackUrl: '/' }));
                }}
                className={`${styles.item} ${styles.logout}`}
                role="menuitem"
              >
                <LogOut size={16} />
                <span>Log out</span>
              </button>
            </>
          ) : (
            <div className={styles.userInfo}>
              <span className={styles.name}>Guest Mode</span>
              <span className={styles.email}>Active learning session</span>
            </div>
          )}
        </div>
      )}
      
      <button 
        type="button"
        className={styles.pill} 
        onClick={() => setIsOpen(!isOpen)}
        aria-label="User menu"
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        {user?.image && !imgError ? (
          <Image 
            src={user.image} 
            alt={user?.name || 'User'} 
            width={44} 
            height={44} 
            className={styles.avatar}
            unoptimized
            onError={() => setImgError(true)}
          />
        ) : (
          <div className={styles.avatarFallback}>
            {initial}
          </div>
        )}
      </button>
    </div>
  );
}
