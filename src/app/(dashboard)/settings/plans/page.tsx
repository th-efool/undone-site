import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { SettingsScreen } from '@/src/modules/auth-user/client/settings/SettingsScreen';

export const metadata: Metadata = {
  title: 'Plans, Family & AI MCP',
  robots: { index: false },
};

export default function SettingsPlansPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading plans &amp; MCP settings...</div>}>
      <SettingsScreen />
    </Suspense>
  );
}
