'use client';

import { useEffect, useState } from 'react';
import { StatusPage } from '@/src/client/components/global/StatusPage/StatusPage';
import { buildDiagnostics } from '@/src/client/feedback/SiteFailureBridge';
import { reportRuntimeError } from '@/src/client/feedback/site-failures';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const diagnostics = buildDiagnostics(
    'AppError',
    `${error.name}: ${error.message}${error.digest ? ` (digest ${error.digest})` : ''}`,
  );

  useEffect(() => {
    reportRuntimeError({
      signature: `app-error:${error.digest || error.message.slice(0, 40)}`,
      message: 'This page could not load.',
      detail: 'Try again, reload, or copy error details to report it.',
      diagnostics,
      action: { label: 'Reload', onPick: () => window.location.reload() },
    });
  }, [diagnostics, error]);

  return (
    <StatusPage
      role="alert"
      title="Something went wrong"
      message="This page hit an unexpected error. Your saved work is safe."
      action={
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={reset}>
            Try again
          </button>
          <button type="button" onClick={() => window.location.reload()}>
            Reload page
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(diagnostics).then(() => setCopied(true)).catch(() => undefined);
            }}
          >
            {copied ? 'Copied details' : 'Copy error details'}
          </button>
        </div>
      }
    />
  );
}
