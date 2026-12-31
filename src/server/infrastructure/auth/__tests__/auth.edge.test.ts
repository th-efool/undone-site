import { describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ config: null as any }));

vi.mock('next-auth', () => ({
  default: (config: any) => {
    captured.config = config;
    return { auth: vi.fn() };
  },
}));
vi.mock('next-auth/providers/github', () => ({ default: () => ({ id: 'github' }) }));
vi.mock('next-auth/providers/slack', () => ({ default: () => ({ id: 'slack' }) }));

import { auth } from '../auth.edge';

describe('auth.edge session callback', () => {
  it('populates session.user.id from token.sub or token.id and fails closed when missing', () => {
    expect(auth).toBeDefined();
    const sessionCb = captured.config?.callbacks?.session;
    expect(typeof sessionCb).toBe('function');

    const fromSub = sessionCb({
      session: { user: { name: 'Tester' } },
      token: { sub: 'user-123' },
    });
    expect(fromSub.user.id).toBe('user-123');

    const fromId = sessionCb({
      session: { user: { name: 'Tester' } },
      token: { id: 'user-456', sub: 'user-123' },
    });
    expect(fromId.user.id).toBe('user-456');

    const missing = sessionCb({
      session: { user: { name: 'Tester' } },
      token: {},
    });
    expect(missing.user.id).toBeUndefined();
  });
});
