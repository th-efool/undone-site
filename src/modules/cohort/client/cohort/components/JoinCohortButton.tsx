'use client';

import { useFailureToast } from '@/src/client/hooks/useFailureToast';
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import styles from './JoinCohortButton.module.css';
import { creationSignInUrl } from '@/src/modules/auth-user/shared/auth/returnTo';
import { apiUrl } from '@/src/shared/api/apiUrl';
import { getQueryClient } from '@/src/client/react-query/query-client';
import type { Joined } from '@/src/modules/cohort/shared/invite';
import { JoinedDialog } from './JoinedDialog';

interface JoinCohortButtonProps {
  cohortId: string;
  isLoggedIn: boolean;
  className?: string;
  /** From an invite link: opens an invite-only cohort, and is where signing in comes back to. */
  inviteCode?: string;
  /** On the shared guest account, which has to be left before signing in: the sign-in page sends signed-in people straight back. */
  isGuest?: boolean;
  label?: string;
}

export function JoinCohortButton({ cohortId, isLoggedIn, className, inviteCode, isGuest, label = 'Join Cohort' }: JoinCohortButtonProps) {
  const router = useRouter();
  const [joined, setJoined] = useState<Joined | null>(null);
  const isJoined = joined !== null;
  const back = creationSignInUrl(inviteCode ? `/invite/${encodeURIComponent(inviteCode)}` : `/cohort/${encodeURIComponent(cohortId)}`);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFailureToast(error, 'Could not confirm membership. Check the cohort before retrying.', 'CohortJoin');
  const pending = React.useRef(false);

  const handleJoin = async () => {
    if (!isLoggedIn) {
      if (isGuest) void signOut({ redirectTo: back });
      else router.push(back);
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
        body: JSON.stringify({ inviteCode }),
        credentials: 'include',
        signal: AbortSignal.timeout(30_000),
      });

      if (response.ok) {
        const answer: Partial<Joined> = await response.json().catch(() => ({}));
        setJoined({ chatEnabled: answer.chatEnabled ?? false, others: answer.others ?? 0, friends: answer.friends ?? [] });
      } else {
        if (response.status === 401) {
          router.push(back);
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
      setError('Joining could not be confirmed. Reload the cohort to check your membership before retrying.');
    } finally {
      setIsLoading(false);
      pending.current = false;
    }
  };

  // The page only turns into a learner's page afterwards: doing it at once would take this dialog away with the button.
  const settle = () => {
    if (inviteCode) router.push(`/cohort/${encodeURIComponent(cohortId)}/overview`);
    else router.refresh();
    void getQueryClient().invalidateQueries({ queryKey: ['cohort-viewer', cohortId] });
  };
  const [closed, setClosed] = useState(false);

  const buttonText = isJoined ? 'Joined ✓' : isLoading ? 'Joining...' : label;

  return (
    <>
      <button
        onClick={handleJoin}
        disabled={isJoined || isLoading}
        className={className ?? `${styles.button} ${isJoined ? styles.buttonJoined : ''}`}
      >
        {buttonText}
      </button>
      {joined && !closed && <JoinedDialog cohortId={cohortId} joined={joined} onClose={() => { setClosed(true); settle(); }} />}
    </>
  );
}
