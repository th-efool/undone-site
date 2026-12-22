'use client';

import { StatusPage } from '@/src/client/components/global/StatusPage/StatusPage';

export default function HomeError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <StatusPage
      role="alert"
      title="Home could not load"
      message="Something went wrong while opening your home page."
      action={
        <button type="button" onClick={reset}>
          Try again
        </button>
      }
    />
  );
}
