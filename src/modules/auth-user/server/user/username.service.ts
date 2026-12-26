import 'server-only';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { userRepo } from '@/src/server/infrastructure/db/postgres/repositories/user.repo';

/** Our own names, and every address of the site and of `/api/people`, so that nobody can sit on one. */
export const RESERVED_USERNAMES = new Set([
  'act', 'badges', 'block', 'body_doubling', 'card', 'contact', 'everyone', 'features', 'feed', 'follow', 'followers', 'following', 'friend', 'friends', 'group', 'groups', 'guest',
  'here', 'home', 'invite', 'list', 'me', 'nobody', 'notes', 'notifications', 'official', 'people', 'person', 'photo', 'play', 'policy', 'quest', 'report',
  'safety', 'search', 'security', 'social', 'staff', 'status', 'team', 'today', 'u', 'undone_one', 'undone_team', 'user', 'username', 'you',
  'admin',
  'administrator',
  'system',
  'api',
  'auth',
  'support',
  'undone',
  'sidequesthq',
  'null',
  'undefined',
  'root',
  'bot',
  'moderator',
  'mod',
  'help',
  'terms',
  'privacy',
  'about',
  'login',
  'signup',
  'explore',
  'waitlist',
  'signups',
  'studyroom',
  'cohort',
  'channel',
  'dashboard',
  'settings',
  'message',
  'messages',
  'profile',
]);

/** Prisma compares without case through LIKE, where _ stands for any letter: ma_a would be "taken" by maya. */
const exactly = (handle: string) => handle.replace(/[\\%_]/g, '\\$&');

/** A name somebody gave up stays theirs this long, so that old links to them do not open a stranger's page. */
const HELD_DAYS = 90;
const heldKey = (handle: string, userId = '') => `old-name:${handle.toLowerCase()}:${userId}`;

/** Kept in the table of expiring counters: a name and a date is all there is to remember. */
async function holdName(handle: string, userId: string) {
  const expiresAt = new Date(Date.now() + HELD_DAYS * 86_400_000);
  await prisma.rateLimitBucket.upsert({ where: { key: heldKey(handle, userId) }, update: { expiresAt }, create: { key: heldKey(handle, userId), expiresAt } });
}

/** Given up by somebody else not long ago. */
async function isHeld(handle: string, userId?: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM rate_limit_buckets
    WHERE starts_with(key, ${heldKey(handle)}) AND key <> ${heldKey(handle, userId)} AND "expiresAt" > (now() AT TIME ZONE 'UTC') LIMIT 1`;
  return rows.length > 0;
}

export class UsernameValidationError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'UsernameValidationError';
  }
}

export class UsernameConflictError extends Error {
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = 'UsernameConflictError';
  }
}

export interface UsernameValidationResult {
  valid: boolean;
  error?: string;
  normalized: string;
  cleanHandle: string;
}

export function validateUsername(rawUsername: unknown): UsernameValidationResult {
  if (typeof rawUsername !== 'string') {
    return { valid: false, error: 'Username must be a valid text string', normalized: '', cleanHandle: '' };
  }

  // Strip optional leading '@' prefix
  const cleanHandle = rawUsername.trim().replace(/^@+/, '');

  if (cleanHandle.length < 3) {
    return {
      valid: false,
      error: 'Username must be at least 3 characters long',
      normalized: cleanHandle.toLowerCase(),
      cleanHandle,
    };
  }

  if (cleanHandle.length > 30) {
    return {
      valid: false,
      error: 'Username cannot exceed 30 characters',
      normalized: cleanHandle.toLowerCase(),
      cleanHandle,
    };
  }

  if (!/^[a-zA-Z0-9_]+$/.test(cleanHandle)) {
    return {
      valid: false,
      error: 'Username can only contain letters, numbers, and underscores (no spaces or special symbols)',
      normalized: cleanHandle.toLowerCase(),
      cleanHandle,
    };
  }

  const normalized = cleanHandle.toLowerCase();
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      error: `'${cleanHandle}' is a reserved username and cannot be claimed`,
      normalized,
      cleanHandle,
    };
  }

  return {
    valid: true,
    normalized,
    cleanHandle,
  };
}

export const usernameService = {
  /**
   * Check whether a requested username is available to be claimed
   */
  async checkAvailability(
    rawUsername: string,
    excludeUserId?: string
  ): Promise<{
    available: boolean;
    valid: boolean;
    error?: string;
    normalized: string;
    cleanHandle: string;
  }> {
    const validation = validateUsername(rawUsername);
    if (!validation.valid) {
      return {
        available: false,
        valid: false,
        error: validation.error,
        normalized: validation.normalized,
        cleanHandle: validation.cleanHandle,
      };
    }

    const existing = await prisma.user.findFirst({
      where: {
        username: {
          equals: exactly(validation.cleanHandle),
          mode: 'insensitive',
        },
        id: excludeUserId ? { not: excludeUserId } : undefined,
      },
      select: { id: true, username: true },
    });

    if (existing || await isHeld(validation.normalized, excludeUserId)) {
      return {
        available: false,
        valid: true,
        error: `Username '@${validation.cleanHandle}' is already taken`,
        normalized: validation.normalized,
        cleanHandle: validation.cleanHandle,
      };
    }

    return {
      available: true,
      valid: true,
      normalized: validation.normalized,
      cleanHandle: validation.cleanHandle,
    };
  },

  /**
   * Atomically claims or updates a user's username
   */
  async claimUsername(userId: string, requestedUsername: string) {
    if (!userId) {
      throw new UsernameValidationError('User ID is required to claim a username');
    }

    const validation = validateUsername(requestedUsername);
    if (!validation.valid) {
      throw new UsernameValidationError(validation.error!);
    }

    // Check if user already owns this username (case-insensitive)
    const currentUser = await userRepo.findById(userId);
    if (!currentUser) {
      throw new UsernameValidationError('User not found');
    }

    if (currentUser.username?.toLowerCase() === validation.normalized) {
      // User is claiming the same username (e.g. casing update)
      if (currentUser.username !== validation.cleanHandle) {
        return userRepo.updateUsername(userId, validation.cleanHandle);
      }
      return currentUser;
    }

    // Check for conflicts with other users
    const availability = await this.checkAvailability(requestedUsername, userId);
    if (!availability.available) {
      throw new UsernameConflictError(availability.error || 'Username is not available');
    }

    // Persist username
    try {
      if (currentUser.username) await holdName(currentUser.username, userId);
      return await userRepo.updateUsername(userId, validation.cleanHandle);
    } catch (err: any) {
      if (err.code === 'P2002') {
        throw new UsernameConflictError(`Username '@${validation.cleanHandle}' was just claimed by another user`);
      }
      throw err;
    }
  },

  /**
   * Resolve a user by their username (case-insensitive)
   */
  async resolveByUsername(username: string) {
    const clean = username.trim().replace(/^@+/, '');
    if (!clean) return null;
    return prisma.user.findFirst({
      where: {
        username: {
          equals: exactly(clean),
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        name: true,
        username: true,
        image: true,
        bio: true,
      },
    });
  },
};
