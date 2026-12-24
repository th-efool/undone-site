import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { isSetUp, mayTry, unlock } = vi.hoisted(() => ({ isSetUp: vi.fn(), mayTry: vi.fn(), unlock: vi.fn() }));
vi.mock('@/src/modules/landing/server/signupsLock', () => ({ COOKIE: 'signups_key', HOURS: 12, isSetUp, mayTry, unlock }));
import { POST } from '../route';

const post = (fields: Record<string, string>) => POST(new NextRequest('http://localhost/api/signups', { method: 'POST', body: new URLSearchParams(fields), headers: { 'x-forwarded-for': '203.0.113.7' } }));

describe('POST /api/signups', () => {
  beforeEach(() => { vi.clearAllMocks(); isSetUp.mockReturnValue(true); mayTry.mockResolvedValue(true); unlock.mockReturnValue(null); });

  it('sets a cookie scripts cannot read, and keeps the password out of the address', async () => {
    unlock.mockReturnValue('key');
    const res = await post({ password: 'right' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/signups');
    expect(res.headers.get('set-cookie')).toMatch(/signups_key=key;.*HttpOnly.*SameSite=strict/i);
  });

  it('gives nothing for a wrong password', async () => {
    const res = await post({ password: 'wrong' });
    expect(res.headers.get('location')).toBe('/signups?no=wrong');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('does not even look at the password once there were too many tries', async () => {
    mayTry.mockResolvedValue(false);
    expect((await post({ password: 'right' })).headers.get('location')).toBe('/signups?no=wait');
    expect(unlock).not.toHaveBeenCalled();
  });

  it('stays shut when tries cannot be counted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mayTry.mockRejectedValue(new Error('down'));
    expect((await post({ password: 'right' })).headers.get('location')).toBe('/signups?no=down');
    expect(unlock).not.toHaveBeenCalled();
  });

  it('says so when no password is set', async () => {
    isSetUp.mockReturnValue(false);
    expect((await post({ password: 'x' })).headers.get('location')).toBe('/signups?no=unset');
    expect(mayTry).not.toHaveBeenCalled();
  });

  it('locks again', async () => {
    expect((await post({ lock: '1' })).headers.get('set-cookie')).toMatch(/signups_key=;/);
    expect(mayTry).not.toHaveBeenCalled();
  });
});
