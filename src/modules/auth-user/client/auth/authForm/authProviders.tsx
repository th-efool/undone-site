'use client';

import { useState } from 'react';
import Image from 'next/image';
import { signIn } from 'next-auth/react';
import { buzz } from '@/src/client/feel/still';
import styles from './authProviders.module.css';

type Provider = {
  id: string;
  name: string;
  icon: string;
};

const PROVIDERS: Provider[] = [
  {
    id: 'github',
    name: 'GitHub',
    icon: '/logos/github.webp',
  },
  {
    id: 'slack',
    name: 'Slack',
    icon: '/logos/slack.webp',
  },
  {
    id: 'google',
    name: 'Google',
    icon: '/logos/google.webp',
  },
  {
    id: 'apple',
    name: 'Apple',
    icon: '/logos/apple.webp',
  },
];

/** Google and Apple are not configured yet: show them, honestly marked, and keep them off. */
const SOON = new Set(['google', 'apple']);

export function AuthProviders({ returnTo = '/home', disabled = false, onStart }: { returnTo?: string; disabled?: boolean; onStart?: () => void }) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  return (
    <div className={styles.providers}>
      {PROVIDERS.map((provider) => {
        const soon = SOON.has(provider.id);
        const isLoading = loadingId === provider.id;
        return (
          <button
            key={provider.id}
            type="button"
            className={styles.provider}
            data-soon={soon || undefined}
            onClick={() => {
              buzz(8);
              setLoadingId(provider.id);
              onStart?.();
              signIn(provider.id, { redirectTo: returnTo });
            }}
            disabled={disabled || soon}
            aria-label={soon ? `Continue with ${provider.name} (coming soon)` : `Continue with ${provider.name}`}
          >
            {isLoading ? <span className={styles.spinner} aria-hidden="true" /> : <Image src={provider.icon} alt="" width={24} height={24} />}
            <span>
              <span className={styles.prefix}>Continue with </span>
              {provider.name}
            </span>
            {soon && <small className={styles.soon} aria-hidden="true">Soon</small>}
          </button>
        );
      })}
    </div>
  );
}
