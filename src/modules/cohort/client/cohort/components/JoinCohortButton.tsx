'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from './JoinCohortButton.module.css';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { apiUrl } from '@/src/shared/api/apiUrl';

interface JoinCohortButtonProps {
  cohortId: string;
  isLoggedIn: boolean;
  className?: string;
  onJoined?: () => void;
}

export function JoinCohortButton({ cohortId, isLoggedIn, className, onJoined }: JoinCohortButtonProps) {
  const router = useRouter();
  const [isJoined, setIsJoined] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFailureToast(error, 'Could not confirm membership. Check the cohort before retrying.', 'CohortJoin');
  const pending = React.useRef(false);

  const handleJoin = async () => {
    if (!isLoggedIn) {
      router.push(creationSignInUrl(`/cohort/${encodeURIComponent(cohortId)}`));
      return;
    }

    if (pending.current) return;
    pending.current = true;
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(apiUrl(`/api/cohort/${encodeURIComponent(cohortId)}/join`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: AbortSignal.timeout(30_000),
      });

      if (response.ok) {
        setIsJoined(true);
        router.refresh();
        onJoined?.();
      } else {
        setIsJoined(false);
        if (response.status === 401) {
          router.push(creationSignInUrl(`/cohort/${encodeURIComponent(cohortId)}`));
        } else {
          let errorMessage = 'Joining failed. Try again.';
          try {
            const data = await response.json();
            if (data?.error) errorMessage = data.error;
          } catch {
            if (response.status === 404 || response.status === 403) {
              errorMessage = 'This cohort is no longer available to join.';
            }
          }
          setError(errorMessage);
        }
      }
    } catch {
      setIsJoined(false);
      setError('Joining could not be confirmed. Reload the cohort to check your membership before retrying.');
    } finally {
      setIsLoading(false);
      pending.current = false;
    }
  };

  const buttonText = isJoined ? 'Joined ✓' : isLoading ? 'Joining...' : 'Join Cohort';

  return (
    <>
      <button
        onClick={handleJoin}
        disabled={isJoined || isLoading}
        className={className ?? `${styles.button} ${isJoined ? styles.buttonJoined : ''}`}
      >
        {buttonText}
      </button>

    </>
  );
}
