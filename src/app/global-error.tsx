'use client';

import { useState } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const diagnostics = [
    `Error: ${error.name}: ${error.message}`,
    ...(error.digest ? [`Digest: ${error.digest}`] : []),
    `Time: ${new Date().toISOString()}`,
  ].join('\n');

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          fontFamily: 'system-ui, sans-serif',
          background: '#090C12',
          color: '#ECEAE4',
          padding: '24px',
        }}
      >
        <main role="alert" style={{ maxWidth: '460px', textAlign: 'center', display: 'grid', gap: '12px' }}>
          <h1 style={{ margin: 0, fontSize: '22px' }}>Undone hit an unexpected error</h1>
          <p style={{ margin: 0, opacity: 0.78, fontSize: '14px', lineHeight: 1.5 }}>
            Reload the page to recover. If this keeps happening, copy the details below and share them.
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '6px' }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ padding: '10px 16px', borderRadius: '10px', border: 0, fontWeight: 600, cursor: 'pointer' }}
            >
              Reload
            </button>
            <button
              type="button"
              onClick={reset}
              style={{ padding: '10px 16px', borderRadius: '10px', border: '1px solid #454545', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(diagnostics).then(() => setCopied(true)).catch(() => undefined);
              }}
              style={{ padding: '10px 12px', borderRadius: '10px', border: 0, background: 'transparent', color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
            >
              {copied ? 'Copied' : 'Copy details'}
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
