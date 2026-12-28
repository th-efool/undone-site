// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { TIER_LIMITS } from '@/src/shared/entitlements';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('tab=billing'),
  useRouter: () => ({ push: vi.fn() }),
}));

import { SettingsScreen } from '../SettingsScreen';

describe('SettingsScreen', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/billing/status')) {
          return new Response(
            JSON.stringify({
              guest: false,
              ownTier: 'FREE',
              inheritedFromFamilyTier: 'PRO',
              effectiveTier: 'PRO',
              limits: TIER_LIMITS.PRO,
              subscriptionStatus: 'INACTIVE',
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
              isFamilyOwner: false,
              stripeConfigured: false,
            }),
          );
        }
        if (url.includes('/api/family')) {
          return new Response(
            JSON.stringify({
              hasFamily: true,
              isOwner: false,
              canManage: false,
              ownTier: 'FREE',
              effectiveTier: 'PRO',
              family: { id: 'fam_1', name: 'Test Family', maxSeats: 6, usedSeats: 2, owner: { id: 'u1', name: 'Owner', email: 'o@u.dev' }, members: [], invites: [] },
            }),
          );
        }
        return new Response(
          JSON.stringify({ allowed: true, hostedHttpAllowed: false, maxKeys: 3, effectiveTier: 'PRO', keys: [] }),
        );
      }),
    );
  });

  it('renders inherited family tier badge and plan catalog cards', async () => {
    render(<SettingsScreen />);
    await waitFor(() => {
      expect(screen.getByText(/Current Tier: Pro \(Inherited via Family\)/i)).toBeTruthy();
    });
    expect(screen.getByText('Pro+ Family')).toBeTruthy();
    expect(screen.getByText('Elite+ Family')).toBeTruthy();
  });
});
