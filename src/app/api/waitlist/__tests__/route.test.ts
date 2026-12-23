import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { join, mayJoin } = vi.hoisted(() => ({ join: vi.fn(), mayJoin: vi.fn() }));
vi.mock('@/src/modules/landing/server/waitlist', () => ({ join, mayJoin }));
import { POST } from '../route';

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/waitlist', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } }));

describe('POST /api/waitlist', () => {
  beforeEach(() => { join.mockReset().mockResolvedValue(undefined); mayJoin.mockReset().mockResolvedValue(true); });

  it('saves a sign-up', async () => {
    expect((await post({ email: 'A@b.co', phone: '+919876543210', channel: 'whatsapp' })).status).toBe(200);
    expect(mayJoin).toHaveBeenCalledWith('203.0.113.7');
    expect(join).toHaveBeenCalledWith({ email: 'a@b.co', phone: '+919876543210', channel: 'whatsapp' });
  });
  it('turns down nonsense before it touches the database', async () => {
    for (const bad of ['{', {}, { email: 'nope' }]) expect((await post(bad)).status).toBe(400);
    expect(mayJoin).not.toHaveBeenCalled();
  });
  it('quietly drops robots', async () => {
    expect((await post({ email: 'a@b.co', website: 'http://spam' })).status).toBe(200);
    expect(join).not.toHaveBeenCalled();
  });
  it('slows down floods and never leaks why saving failed', async () => {
    mayJoin.mockResolvedValueOnce(false);
    expect((await post({ email: 'a@b.co' })).status).toBe(429);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    join.mockRejectedValueOnce(new Error('secret a@b.co'));
    const res = await post({ email: 'a@b.co' });
    expect(res.status).toBe(500);
    expect(JSON.stringify([await res.json(), log.mock.calls])).not.toContain('secret');
    log.mockRestore();
  });
});
