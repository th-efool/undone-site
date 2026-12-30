import { NextRequest, NextResponse } from 'next/server';
import { classifyCloudError } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import { decryptToken } from '@/src/server/infrastructure/github/personal-workspace/crypto';
import { resolveAuthUser } from '../../../github/vault';
import {
  clearCloudVault,
  exchangeOAuthToken,
  getOAuthProviderConfig,
  isProviderConfigured,
  readCloudVault,
  writeCloudVault,
} from '../../providers';

export const dynamic = 'force-dynamic';

/**
 * Returns a fresh short-lived access token so the BROWSER talks straight to
 * Google Drive / OneDrive / Dropbox / Box. Zero note or media bytes touch our server.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider: slug } = await context.params;
  const config = getOAuthProviderConfig(slug);
  if (!config) {
    return NextResponse.json({ ok: false, error: 'unknown_provider' }, { status: 404 });
  }

  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  if (!isProviderConfigured(config)) {
    const info = classifyCloudError({ provider: config.meta.id, rawCode: 'provider_not_configured' });
    return NextResponse.json({ ok: false, error: info.code, errorInfo: info }, { status: 503 });
  }

  const vault = await readCloudVault(req, user.id, slug);
  if (!vault) {
    return NextResponse.json({ ok: false, connected: false, error: 'not_connected' }, { status: 404 });
  }

  // Reuse cached access token if it still has > 2 minutes left.
  if (
    vault.encryptedAccessToken &&
    vault.expiresAt &&
    Date.parse(vault.expiresAt) > Date.now() + 120_000
  ) {
    try {
      const accessToken = await decryptToken(vault.encryptedAccessToken, user.id);
      return NextResponse.json(
        {
          ok: true,
          provider: config.meta.id,
          accessToken,
          expiresAt: vault.expiresAt,
          accountLabel: vault.accountLabel,
        },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } catch {
      // Fall through to refresh
    }
  }

  if (!vault.encryptedRefreshToken) {
    const info = classifyCloudError({
      provider: config.meta.id,
      status: 401,
      rawCode: 'missing_refresh_token',
      rawMessage: 'Session expired and no refresh token is stored.',
    });
    const res = NextResponse.json({ ok: false, error: info.code, errorInfo: info }, { status: 401 });
    clearCloudVault(res, slug);
    return res;
  }

  let refreshToken: string;
  try {
    refreshToken = await decryptToken(vault.encryptedRefreshToken, user.id);
  } catch {
    const info = classifyCloudError({ provider: config.meta.id, status: 401, rawCode: 'invalid_grant' });
    const res = NextResponse.json({ ok: false, error: info.code, errorInfo: info }, { status: 401 });
    clearCloudVault(res, slug);
    return res;
  }

  const refreshed = await exchangeOAuthToken(config, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  if (!refreshed.ok || !refreshed.accessToken) {
    const info = classifyCloudError({
      provider: config.meta.id,
      status: refreshed.status,
      rawCode: refreshed.errorCode,
      rawMessage: refreshed.errorMessage,
    });
    const status = info.code === 'provider_unavailable' ? 503 : 401;
    const res = NextResponse.json({ ok: false, error: info.code, errorInfo: info }, { status });
    // Clear dead vault on permanent revocation / closed account so UI stops retrying blindly.
    if (info.code === 'auth_revoked' || info.code === 'account_closed_or_suspended') {
      clearCloudVault(res, slug);
    }
    return res;
  }

  const expiresIn = refreshed.expiresIn ?? 3600;
  const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
  const res = NextResponse.json(
    {
      ok: true,
      provider: config.meta.id,
      accessToken: refreshed.accessToken,
      expiresAt,
      accountLabel: vault.accountLabel,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );

  await writeCloudVault(res, user.id, slug, {
    provider: config.meta.id,
    refreshToken: refreshed.refreshToken,
    existingRefreshTokenEncrypted: vault.encryptedRefreshToken,
    accessToken: refreshed.accessToken,
    expiresInSeconds: expiresIn,
    accountLabel: vault.accountLabel,
    accountEmail: vault.accountEmail,
  });
  return res;
}
