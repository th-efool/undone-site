import 'server-only';
import { createHash } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { MessagingRateLimitError } from './contracts';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

export const rateLimiterService = {
  /**
   * Atomically checks and records an action in a distributed rate limit bucket.
   * Backed by PostgreSQL rate_limit_buckets table, safe across multiple serverless instances.
   */
  async checkRateLimit(
    key: string,
    limit: number,
    windowSeconds: number
  ): Promise<RateLimitResult> {
    const safeLimit = Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 1));
    const safeWindow = Math.max(1, Math.floor(Number.isFinite(windowSeconds) ? windowSeconds : 60));
    const safeKey = key.length <= 256 ? key : `hash:${createHash('sha256').update(key).digest('hex')}`;
    if (typeof prisma?.$queryRaw !== 'function') {
      if (process.env.NODE_ENV === 'test') {
        return { allowed: true, limit: safeLimit, remaining: Math.max(0, safeLimit - 1), resetSeconds: safeWindow };
      }
      throw new Error('Rate limiter storage unavailable');
    }
    // Single-statement atomic UPSERT eliminates TOCTOU races under concurrent bursts.
    const [row] = await prisma.$queryRaw<{ count: number; expiresAt: Date }[]>`
      INSERT INTO rate_limit_buckets AS b (key, count, "expiresAt")
      VALUES (${safeKey}, 1, (now() AT TIME ZONE 'UTC') + ${safeWindow} * interval '1 second')
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN b."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN 1 ELSE LEAST(b.count + 1, ${safeLimit + 1}) END,
        "expiresAt" = CASE WHEN b."expiresAt" <= (now() AT TIME ZONE 'UTC') THEN excluded."expiresAt" ELSE b."expiresAt" END
      RETURNING count, "expiresAt"`;
    const count = Number(row?.count ?? 1);
    const expiresAt = row?.expiresAt instanceof Date ? row.expiresAt : new Date(row?.expiresAt ?? Date.now() + safeWindow * 1000);
    const resetSeconds = Math.max(1, Math.ceil((expiresAt.getTime() - Date.now()) / 1000));
    const allowed = count <= safeLimit;
    return {
      allowed,
      limit: safeLimit,
      remaining: Math.max(0, safeLimit - count),
      resetSeconds,
    };
  },

  /**
   * Enforces rate limiting, throwing MessagingRateLimitError if budget is exceeded.
   */
  async enforce(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const result = await this.checkRateLimit(key, limit, windowSeconds);
    if (!result.allowed) {
      throw new MessagingRateLimitError(
        `Rate limit exceeded. Try again in ${result.resetSeconds} seconds.`,
        result.resetSeconds
      );
    }
    return result;
  },

  // Category-specific helpers based on MEMORY-ChatnCentrifugo.md specifications
  async checkMessageRateLimit(userId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:msg:${userId}`, 30, 60);
  },

  async checkConversationRateLimit(userId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:conv:${userId}`, 10, 3600);
  },

  async checkSearchRateLimit(userId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:search:${userId}`, 30, 60);
  },

  async checkTokenRateLimit(userId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:token:${userId}`, 12, 60);
  },

  async checkTypingRateLimit(userId: string, channelId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:typing:${userId}:${channelId}`, 1, 2);
  },

  async checkInvitationRateLimit(userId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:inv:${userId}`, 20, 3600);
  },

  async checkReportRateLimit(userId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:rep:${userId}`, 10, 3600);
  },

  // Study room rate limiters (Phase 11)
  async checkRoomJoinRateLimit(userId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:room:join:${userId}`, 15, 60);
  },

  async checkRoomRenewRateLimit(userId: string, tabId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:room:renew:${userId}:${tabId}`, 20, 60);
  },

  async checkRoomControlRateLimit(userId: string, roomId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:room:ctrl:${userId}:${roomId}`, 30, 60);
  },

  async checkRoomGoalRateLimit(userId: string, roomId: string): Promise<RateLimitResult> {
    return this.checkRateLimit(`ratelimit:room:goal:${userId}:${roomId}`, 20, 60);
  },

  /**
   * Formats HTTP standard rate limit headers.
   */
  createHeaders(result: RateLimitResult): Record<string, string> {
    return {
      'X-RateLimit-Limit': String(result.limit),
      'X-RateLimit-Remaining': String(result.remaining),
      'X-RateLimit-Reset': String(result.resetSeconds),
      ...(!result.allowed && { 'Retry-After': String(result.resetSeconds) }),
    };
  },
};
