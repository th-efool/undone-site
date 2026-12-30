import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

import { rateLimiterService } from '../rate-limiter.service';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { MessagingRateLimitError } from '../contracts';

vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({
  prisma: {
    $queryRaw: vi.fn(),
  },
}));

describe('rateLimiterService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('checkRateLimit', () => {
    it('creates a new bucket with count 1 when no bucket exists', async () => {
      const expiresAt = new Date(Date.now() + 60_000);
      vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ count: 1, expiresAt }]);

      const result = await rateLimiterService.checkRateLimit('test-key', 5, 60);

      expect(result.allowed).toBe(true);
      expect(result.limit).toBe(5);
      expect(result.remaining).toBe(4);
      expect(result.resetSeconds).toBeGreaterThanOrEqual(59);
      expect(result.resetSeconds).toBeLessThanOrEqual(60);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('resets bucket when existing bucket has expired', async () => {
      const expiresAt = new Date(Date.now() + 60_000);
      vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ count: 1, expiresAt }]);

      const result = await rateLimiterService.checkRateLimit('test-key', 5, 60);

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it('increments count and allows request when within budget', async () => {
      const expiresAt = new Date(Date.now() + 45_000);
      vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ count: 4, expiresAt }]);

      const result = await rateLimiterService.checkRateLimit('test-key', 5, 60);

      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(1);
      expect(result.resetSeconds).toBeGreaterThanOrEqual(44);
      expect(result.resetSeconds).toBeLessThanOrEqual(45);
    });

    it('denies request when bucket limit is exhausted', async () => {
      const expiresAt = new Date(Date.now() + 30_000);
      vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ count: 6, expiresAt }]);

      const result = await rateLimiterService.checkRateLimit('test-key', 5, 60);

      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.resetSeconds).toBeGreaterThanOrEqual(29);
      expect(result.resetSeconds).toBeLessThanOrEqual(30);
    });
  });

  describe('enforce', () => {
    it('throws MessagingRateLimitError when limit is exceeded', async () => {
      const expiresAt = new Date(Date.now() + 25_000);
      vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([{ count: 31, expiresAt }]);

      await expect(
        rateLimiterService.enforce('msg:user-1', 30, 60)
      ).rejects.toThrow(MessagingRateLimitError);
    });
  });

  describe('createHeaders', () => {
    it('generates standard rate limit headers including Retry-After when blocked', () => {
      const headers = rateLimiterService.createHeaders({
        allowed: false,
        limit: 30,
        remaining: 0,
        resetSeconds: 42,
      });

      expect(headers['X-RateLimit-Limit']).toBe('30');
      expect(headers['X-RateLimit-Remaining']).toBe('0');
      expect(headers['X-RateLimit-Reset']).toBe('42');
      expect(headers['Retry-After']).toBe('42');
    });

    it('omits Retry-After when request is allowed', () => {
      const headers = rateLimiterService.createHeaders({
        allowed: true,
        limit: 30,
        remaining: 15,
        resetSeconds: 60,
      });

      expect(headers['Retry-After']).toBeUndefined();
    });
  });
});
