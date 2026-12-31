'use client';

import { useEffect, useState } from 'react';
import { StatusPage } from '@/src/client/components/global/StatusPage/StatusPage';
import { buildDiagnostics } from '@/src/client/feedback/SiteFailureBridge';
import { reportRuntimeError } from '@/src/client/feedback/site-failures';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const diagnostics = buildDiagnostics(
    'DashboardError',
    `${error.name}: ${error.message}${error.digest ? ` (digest ${error.digest})` : ''}`,
  );

  useEffect(() => {
    reportRuntimeError({
      signature: `dash-error:${error.digest || error.message.slice(0, 40)}`,
      message: 'This section could not load.',
      detail: 'Navigation still works, or you can retry this page.',
      diagnostics,
      action: { label: 'Try again', onPick: reset },
    });
  }, [diagnostics, error, reset]);

  return (
    <StatusPage
      role="alert"
      title="This page couldn’t load"
      message="Other tabs in your workspace still work. Try again or copy details to report it."
      action={
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={reset}>
            Try again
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
