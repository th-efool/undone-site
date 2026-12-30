import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getStatus } from '../status/route';
import { GET as getConnect } from '../[provider]/connect/route';
import { GET as getToken } from '../[provider]/token/route';
import { POST as postDisconnect } from '../[provider]/disconnect/route';
import {
  getVaultCookieName,
  writeCloudVault,
} from '../providers';
import { NextResponse } from 'next/server';

describe('Cloud BYOS API routes', () => {
  it('GET /status lists all 4 OAuth cloud providers cleanly without 500s', async () => {
    const req = new NextRequest('http://localhost:3000/api/personal-workspace/cloud/status', {
      headers: { 'x-test-user-id': 'user-cloud-1' },
    });
    const res = await getStatus(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      providers: Array<{ id: string; slug: string; configured: boolean; connected: boolean }>;
    };
    expect(json.ok).toBe(true);
    expect(json.providers.map((p) => p.slug)).toEqual(['google-drive', 'onedrive', 'dropbox', 'box']);
    expect(json.providers.every((p) => p.connected === false)).toBe(true);
  });

  it('GET /[provider]/connect returns friendly unconfigured HTML when env vars are missing', async () => {
    const prevId = process.env.DROPBOX_CLIENT_ID;
    const prevSecret = process.env.DROPBOX_CLIENT_SECRET;
    delete process.env.DROPBOX_CLIENT_ID;
    delete process.env.DROPBOX_CLIENT_SECRET;
    try {
      const req = new NextRequest('http://localhost:3000/api/personal-workspace/cloud/dropbox/connect', {
        headers: { 'x-test-user-id': 'user-cloud-1' },
      });
      const res = await getConnect(req, { params: Promise.resolve({ provider: 'dropbox' }) });
      expect(res.status).toBe(400);
      const html = await res.text();
      expect(html).toContain('UNDONE_CLOUD_AUTH_ERROR');
      expect(html).toContain('provider_not_configured');
    } finally {
      if (prevId !== undefined) process.env.DROPBOX_CLIENT_ID = prevId;
      if (prevSecret !== undefined) process.env.DROPBOX_CLIENT_SECRET = prevSecret;
    }
  });

  it('GET /[provider]/token returns cached encrypted access token without hitting provider', async () => {
    const prevId = process.env.GOOGLE_DRIVE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
    process.env.GOOGLE_DRIVE_CLIENT_ID = 'test-gd-id';
    process.env.GOOGLE_DRIVE_CLIENT_SECRET = 'test-gd-secret';
    try {
      const carrier = NextResponse.json({ ok: true });
      await writeCloudVault(carrier, 'user-cloud-1', 'google-drive', {
        provider: 'google_drive',
        accessToken: 'fresh-gd-token-123',
        refreshToken: 'refresh-gd-token-123',
        expiresInSeconds: 3600,
        accountLabel: 'maya@example.com',
      });
      const cookieVal = carrier.cookies.get(getVaultCookieName('google-drive'))!.value;
      const req = new NextRequest('http://localhost:3000/api/personal-workspace/cloud/google-drive/token', {
        headers: {
          'x-test-user-id': 'user-cloud-1',
          cookie: `${getVaultCookieName('google-drive')}=${encodeURIComponent(cookieVal)}`,
        },
      });
      const res = await getToken(req, { params: Promise.resolve({ provider: 'google-drive' }) });
      expect(res.status).toBe(200);
      const json = (await res.json()) as { ok: boolean; accessToken: string; accountLabel: string };
      expect(json.ok).toBe(true);
      expect(json.accessToken).toBe('fresh-gd-token-123');
      expect(json.accountLabel).toBe('maya@example.com');
    } finally {
      if (prevId === undefined) delete process.env.GOOGLE_DRIVE_CLIENT_ID;
      else process.env.GOOGLE_DRIVE_CLIENT_ID = prevId;
      if (prevSecret === undefined) delete process.env.GOOGLE_DRIVE_CLIENT_SECRET;
      else process.env.GOOGLE_DRIVE_CLIENT_SECRET = prevSecret;
    }
  });

  it('POST /[provider]/disconnect clears the encrypted vault cookie', async () => {
    const req = new NextRequest('http://localhost:3000/api/personal-workspace/cloud/onedrive/disconnect', {
      method: 'POST',
      headers: { 'x-test-user-id': 'user-cloud-1' },
    });
    const res = await postDisconnect(req, { params: Promise.resolve({ provider: 'onedrive' }) });
    expect(res.status).toBe(200);
    const cleared = res.cookies.get(getVaultCookieName('onedrive'));
    expect(cleared?.maxAge).toBe(0);
    expect(cleared?.value).toBe('');
  });

  it('GET /[provider]/token rejects cross-user encrypted cookie reuse', async () => {
    const prevId = process.env.GOOGLE_DRIVE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
    process.env.GOOGLE_DRIVE_CLIENT_ID = 'test-gd-id';
    process.env.GOOGLE_DRIVE_CLIENT_SECRET = 'test-gd-secret';
    try {
      const carrier = NextResponse.json({ ok: true });
      await writeCloudVault(carrier, 'user-owner', 'google-drive', {
        provider: 'google_drive',
        accessToken: 'secret-token',
        expiresInSeconds: 3600,
      });
      const cookieVal = carrier.cookies.get(getVaultCookieName('google-drive'))!.value;
      const req = new NextRequest('http://localhost:3000/api/personal-workspace/cloud/google-drive/token', {
        headers: {
          'x-test-user-id': 'user-attacker',
          cookie: `${getVaultCookieName('google-drive')}=${encodeURIComponent(cookieVal)}`,
        },
      });
      const res = await getToken(req, { params: Promise.resolve({ provider: 'google-drive' }) });
      expect(res.status).toBe(404);
      const json = (await res.json()) as { connected: boolean };
      expect(json.connected).toBe(false);
    } finally {
      if (prevId === undefined) delete process.env.GOOGLE_DRIVE_CLIENT_ID;
      else process.env.GOOGLE_DRIVE_CLIENT_ID = prevId;
      if (prevSecret === undefined) delete process.env.GOOGLE_DRIVE_CLIENT_SECRET;
      else process.env.GOOGLE_DRIVE_CLIENT_SECRET = prevSecret;
    }
  });
});

// Keep vi referenced cleanly for Vitest env checks
void vi;
