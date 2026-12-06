'use client';

import React, { useEffect } from 'react';

export default function NotesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[notes] Route error', error);
  }, [error]);

  return (
    <div
      role="alert"
      aria-label="Error loading notes"
      style={{ textAlign: 'center', padding: '64px 16px' }}
    >
      <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '8px' }}>
        Notes hit a problem
      </h2>
      <p style={{ color: '#64748b', marginBottom: '24px', fontSize: '0.95rem' }}>
        Your notes are still saved in this browser. Try again to reopen them.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        style={{
          padding: '8px 20px',
          borderRadius: '8px',
          background: '#0f172a',
          color: '#ffffff',
          fontWeight: 500,
          cursor: 'pointer',
          border: 'none',
        }}
      >
        Try again
      </button>
    </div>
  );
}
