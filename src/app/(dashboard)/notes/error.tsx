'use client';

import { useEffect } from 'react';
import { StatusPage } from '@/src/client/components/global/StatusPage/StatusPage';

export default function NotesError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[notes] Route error', error);
  }, [error]);

  return (
    <StatusPage
      role="alert"
      title="Notes hit a problem"
      message="Your notes are still saved in this browser. Try again to reopen them."
      action={
        <button type="button" onClick={reset}>
          Try again
        </button>
      }
    />
  );
}
