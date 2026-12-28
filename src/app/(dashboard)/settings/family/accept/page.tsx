import type { Metadata } from 'next';
import React, { Suspense } from 'react';
import { FamilyAcceptScreen } from '@/src/modules/auth-user/client/settings/FamilyAcceptScreen';

export const metadata: Metadata = {
  title: 'Accept Family Plan Invite',
  robots: { index: false },
};

export default function FamilyAcceptPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24 }}>Loading invitation...</div>}>
      <FamilyAcceptScreen />
    </Suspense>
  );
}
