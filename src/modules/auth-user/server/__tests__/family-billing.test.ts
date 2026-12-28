import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { FamilyError, acceptFamilyInvite, createFamilyInvite, removeFamilyMember } from '../family/family.service';

const { mockTx, mockPrisma, mockResolve, mockSendEmail } = vi.hoisted(() => {
  const mockTx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    familyGroup: { findUnique: vi.fn(), create: vi.fn() },
    familyMember: { findUnique: vi.fn(), count: vi.fn(), create: vi.fn() },
    familyInvite: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  };

  const mockPrisma = {
    $transaction: vi.fn(async (fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
    familyGroup: { findUnique: vi.fn(), findFirst: vi.fn() },
    familyMember: { deleteMany: vi.fn() },
  };

  return { mockTx, mockPrisma, mockResolve: vi.fn(), mockSendEmail: vi.fn() };
});

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: mockPrisma }));

vi.mock('@/src/server/infrastructure/email/mailer', () => ({
  sendTransactionalEmail: (...args: unknown[]) => mockSendEmail(...args),
}));

vi.mock('@/src/server/infrastructure/entitlements/resolver', () => ({
  resolveEntitlementsForUserId: (...args: unknown[]) => mockResolve(...args),
  invalidateUserEntitlements: vi.fn(),
  invalidateFamilyEntitlements: vi.fn().mockResolvedValue(undefined),
}));

describe('family plan service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks non-family tier owners from creating invites', async () => {
    mockResolve.mockResolvedValueOnce({ ownTier: 'PRO', effectiveTier: 'PRO' });
    await expect(createFamilyInvite('u_pro', 'kid@undone.dev', 'https://undone.one')).rejects.toThrow(FamilyError);
  });

  it('enforces 6-seat cap when accepting an invite', async () => {
    mockTx.familyInvite.findUnique.mockResolvedValueOnce({
      id: 'inv_1',
      familyId: 'fam_1',
      revokedAt: null,
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      family: { id: 'fam_1', maxSeats: 6 },
    });
    mockTx.familyMember.findUnique.mockResolvedValueOnce(null);
    mockTx.familyMember.count.mockResolvedValueOnce(6);

    await expect(acceptFamilyInvite('u_7', 'secret-token')).rejects.toThrow('6-seat limit');
  });

  it('prevents removing another member unless actor is family owner', async () => {
    mockPrisma.familyGroup.findFirst.mockResolvedValueOnce({ id: 'fam_1', ownerId: 'u_owner' });
    await expect(removeFamilyMember('u_member1', 'u_member2')).rejects.toThrow('Only the family owner');
  });

  it('returns emailSent: false when email is not configured and emailSent: true when sent', async () => {
    mockResolve.mockResolvedValue({ ownTier: 'PRO_PLUS', effectiveTier: 'PRO_PLUS' });
    mockTx.familyGroup.findUnique.mockResolvedValue({ id: 'fam_1', ownerId: 'u_owner', maxSeats: 6 });
    mockTx.familyMember.count.mockResolvedValue(1);
    mockTx.familyInvite.create.mockResolvedValue({
      id: 'inv_1',
      email: 'member@undone.dev',
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    mockSendEmail.mockResolvedValueOnce({ sent: false, provider: 'none' });
    const unsent = await createFamilyInvite('u_owner', 'member@undone.dev', 'https://undone.one');
    expect(unsent.emailSent).toBe(false);
    expect(unsent.inviteUrl).toContain('/settings/family/accept?token=');

    mockSendEmail.mockResolvedValueOnce({ sent: true, provider: 'resend' });
    const sent = await createFamilyInvite('u_owner', 'member@undone.dev', 'https://undone.one');
    expect(sent.emailSent).toBe(true);
    expect(mockSendEmail).toHaveBeenCalledTimes(2);
  });
});
