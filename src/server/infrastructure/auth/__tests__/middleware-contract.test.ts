import { describe, expect, it, vi } from 'vitest';

const captured = vi.hoisted(() => ({ config: null as any }));

vi.mock('next-auth', () => ({
  default: (config: any) => {
    captured.config = config;
    return {
      auth: (handler: (req: any) => unknown) => (req: any) => handler(req),
    };
  },
}));
vi.mock('next-auth/providers/github', () => ({ default: () => ({ id: 'github' }) }));
vi.mock('next-auth/providers/slack', () => ({ default: () => ({ id: 'slack' }) }));

import middleware from '@/src/middleware';

describe('middleware + auth.edge contract', () => {
  it('never redirects when auth.edge populates session.user.id from token.sub', () => {
    const sessionCb = captured.config?.callbacks?.session;
    expect(typeof sessionCb).toBe('function');

    const populated = sessionCb({
      session: { user: { name: 'Learner', email: 'a@b.c' } },
      token: { sub: 'user-789' },
    });

    const response = middleware(
      {
        auth: populated,
        url: 'https://www.undone.one/home',
        nextUrl: new URL('https://www.undone.one/home'),
      } as any,
      {} as any,
    );

    expect(response).toBeUndefined();
  });

  it('redirects to /auth when user.id is missing', () => {
    const sessionCb = captured.config?.callbacks?.session;
    const emptySession = sessionCb({
      session: { user: { name: 'Malformed' } },
      token: {},
    });

    const response = middleware(
      {
        auth: emptySession,
        url: 'https://www.undone.one/home',
        nextUrl: new URL('https://www.undone.one/home'),
      } as any,
      {} as any,
    ) as unknown as Response;

    expect(response).toBeInstanceOf(Response);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://www.undone.one/auth?returnTo=%2Fhome');
  });
});
