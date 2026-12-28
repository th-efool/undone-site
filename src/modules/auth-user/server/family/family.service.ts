import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  invalidateFamilyEntitlements,
  invalidateUserEntitlements,
  resolveEntitlementsForUserId,
} from '@/src/server/infrastructure/entitlements/resolver';
import { isFamilyPlanTier } from '@/src/shared/entitlements';
import { sendTransactionalEmail } from '@/src/server/infrastructure/email/mailer';

export class FamilyError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'FamilyError';
  }
}

const hashToken = (raw: string) => createHash('sha256').update(raw).digest('hex');

export async function getFamilyOverview(userId: string) {
  const ent = await resolveEntitlementsForUserId(userId);
  if (!ent.familyId) {
    return {
      hasFamily: false,
      isOwner: false,
      canManage: isFamilyPlanTier(ent.ownTier),
      ownTier: ent.ownTier,
      effectiveTier: ent.effectiveTier,
      family: null,
    };
  }

  const family = await prisma.familyGroup.findUnique({
    where: { id: ent.familyId },
    include: {
      owner: { select: { id: true, name: true, email: true, username: true } },
      members: {
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: { id: true, name: true, email: true, username: true } } },
      },
      invites: {
        where: { revokedAt: null, usedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, expiresAt: true, createdAt: true },
      },
    },
  });

  if (!family) {
    return {
      hasFamily: false,
      isOwner: false,
      canManage: isFamilyPlanTier(ent.ownTier),
      ownTier: ent.ownTier,
      effectiveTier: ent.effectiveTier,
      family: null,
    };
  }

  const isOwner = family.ownerId === userId;
  return {
    hasFamily: true,
    isOwner,
    canManage: isOwner && isFamilyPlanTier(ent.ownTier),
    ownTier: ent.ownTier,
    effectiveTier: ent.effectiveTier,
    family: {
      id: family.id,
      name: family.name,
      maxSeats: family.maxSeats,
      usedSeats: family.members.length,
      owner: family.owner,
      members: family.members.map((m) => ({
        userId: m.userId,
        role: m.role,
        joinedAt: m.joinedAt.toISOString(),
        name: m.user.name,
        email: m.user.email,
        username: m.user.username,
      })),
      invites: isOwner
        ? family.invites.map((i) => ({
            id: i.id,
            email: i.email,
            expiresAt: i.expiresAt.toISOString(),
            createdAt: i.createdAt.toISOString(),
          }))
        : [],
    },
  };
}

export async function renameFamily(ownerId: string, name: string) {
  const clean = name.trim().slice(0, 60);
  if (!clean) throw new FamilyError('Family name cannot be empty.');
  const ent = await resolveEntitlementsForUserId(ownerId);
  if (!isFamilyPlanTier(ent.ownTier)) {
    throw new FamilyError('Upgrade to Pro+ or Elite+ to manage a Family Plan.', 403);
  }
  const family = await prisma.familyGroup.findUnique({ where: { ownerId } });
  if (!family) throw new FamilyError('Family group not found.', 404);
  return prisma.familyGroup.update({ where: { id: family.id }, data: { name: clean } });
}

export async function createFamilyInvite(ownerId: string, email: string, originUrl: string) {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new FamilyError('Enter a valid email address.');
  }
  const ent = await resolveEntitlementsForUserId(ownerId);
  if (!isFamilyPlanTier(ent.ownTier)) {
    throw new FamilyError('Only Pro+ and Elite+ owners can invite family members.', 403);
  }

  const rawToken = randomBytes(24).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 86_400_000);

  const invite = await prisma.$transaction(async (tx) => {
    let family = await tx.familyGroup.findUnique({ where: { ownerId } });
    if (!family) {
      family = await tx.familyGroup.create({
        data: {
          ownerId,
          name: 'Family Plan',
          maxSeats: 6,
          members: { create: { userId: ownerId, role: 'OWNER' } },
        },
      });
    }
    await tx.$queryRaw`SELECT 1 FROM family_groups WHERE id = ${family.id} FOR UPDATE`;
    const memberCount = await tx.familyMember.count({ where: { familyId: family.id } });
    if (memberCount >= family.maxSeats) {
      throw new FamilyError(`All ${family.maxSeats} family seats are occupied.`, 409);
    }
    return tx.familyInvite.create({
      data: { familyId: family.id, email: cleanEmail, tokenHash, expiresAt },
    });
  });

  const inviteUrl = `${originUrl}/settings/family/accept?token=${encodeURIComponent(rawToken)}`;
  const emailResult = await sendTransactionalEmail({
    to: cleanEmail,
    subject: "You're invited to an Undone Family Plan",
    text: `You've been invited to join an Undone Family Plan. Accept your invite here: ${inviteUrl}`,
    html: `<p>You've been invited to join an Undone Family Plan.</p><p><a href="${inviteUrl}">Accept your invite</a></p>`,
  });

  return {
    id: invite.id,
    email: invite.email,
    expiresAt: invite.expiresAt.toISOString(),
    inviteUrl,
    emailSent: emailResult.sent,
  };
}

export async function revokeFamilyInvite(ownerId: string, inviteId: string) {
  const family = await prisma.familyGroup.findUnique({ where: { ownerId } });
  if (!family) throw new FamilyError('Family group not found.', 404);
  const updated = await prisma.familyInvite.updateMany({
    where: { id: inviteId, familyId: family.id, revokedAt: null, usedAt: null },
    data: { revokedAt: new Date() },
  });
  if (updated.count === 0) throw new FamilyError('Invite not found or already used.', 404);
  return { ok: true };
}

export async function acceptFamilyInvite(userId: string, rawToken: string) {
  if (!rawToken.trim()) throw new FamilyError('Invite token is required.');
  const tokenHash = hashToken(rawToken.trim());

  const result = await prisma.$transaction(async (tx) => {
    const invite = await tx.familyInvite.findUnique({
      where: { tokenHash },
      include: { family: true },
    });
    if (!invite || invite.revokedAt || invite.usedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new FamilyError('This family invite is invalid or has expired.', 410);
    }

    await tx.$queryRaw`SELECT 1 FROM family_groups WHERE id = ${invite.familyId} FOR UPDATE`;

    const existingMembership = await tx.familyMember.findUnique({ where: { userId } });
    if (existingMembership) {
      if (existingMembership.familyId === invite.familyId) {
        return { familyId: invite.familyId, alreadyMember: true };
      }
      throw new FamilyError('You already belong to another family plan. Leave it first.', 409);
    }

    const seatCount = await tx.familyMember.count({ where: { familyId: invite.familyId } });
    if (seatCount >= invite.family.maxSeats) {
      throw new FamilyError('This family plan has reached its 6-seat limit.', 409);
    }

    await tx.familyMember.create({
      data: { familyId: invite.familyId, userId, role: 'MEMBER' },
    });
    await tx.familyInvite.update({
      where: { id: invite.id },
      data: { usedAt: new Date(), usedById: userId },
    });
    return { familyId: invite.familyId, alreadyMember: false };
  });

  invalidateUserEntitlements(userId);
  await invalidateFamilyEntitlements(result.familyId);
  return result;
}

export async function removeFamilyMember(actorId: string, targetUserId: string) {
  const family = await prisma.familyGroup.findFirst({
    where: { OR: [{ ownerId: actorId }, { members: { some: { userId: actorId } } }] },
    select: { id: true, ownerId: true },
  });
  if (!family) throw new FamilyError('Family group not found.', 404);

  const isOwner = family.ownerId === actorId;
  const isSelf = actorId === targetUserId;
  if (!isOwner && !isSelf) {
    throw new FamilyError('Only the family owner can remove other members.', 403);
  }
  if (targetUserId === family.ownerId) {
    throw new FamilyError('The family owner cannot leave while owning the family plan.', 400);
  }

  const deleted = await prisma.familyMember.deleteMany({
    where: { familyId: family.id, userId: targetUserId },
  });
  if (deleted.count === 0) throw new FamilyError('Member not found.', 404);

  invalidateUserEntitlements(targetUserId);
  await invalidateFamilyEntitlements(family.id);
  return { ok: true };
}
