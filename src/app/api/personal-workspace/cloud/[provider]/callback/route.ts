import { NextRequest } from 'next/server';
import { describeCloudConnectError } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import { resolveAuthUser } from '../../../github/vault';
import {
  exchangeOAuthToken,
  fetchProviderAccountInfo,
  getCloudCookieOptions,
  getCloudRedirectUri,
  getOAuthProviderConfig,
  getStateCookieName,
  isProviderConfigured,
  renderCloudPopupResultHtml,
  verifySignedOAuthState,
  writeCloudVault,
} from '../../providers';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider: slug } = await context.params;
  const config = getOAuthProviderConfig(slug);
  if (!config) {
    return renderCloudPopupResultHtml({
      type: 'UNDONE_CLOUD_AUTH_ERROR',
      error: 'unknown_provider',
      message: 'Unknown cloud storage provider.',
    });
  }

  const user = await resolveAuthUser(req);
  if (!user) {
    return renderCloudPopupResultHtml({
      type: 'UNDONE_CLOUD_AUTH_ERROR',
      provider: config.meta.id,
      slug,
      error: 'unauthorized',
      message: describeCloudConnectError('unauthorized', config.meta.name),
    });
  }

  const url = new URL(req.url);
  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    const res = renderCloudPopupResultHtml({
      type: 'UNDONE_CLOUD_AUTH_ERROR',
      provider: config.meta.id,
      slug,
      error: oauthError,
      message: describeCloudConnectError(oauthError, config.meta.name),
    });
    res.cookies.set(getStateCookieName(slug), '', getCloudCookieOptions(0));
    return res;
  }

  if (!isProviderConfigured(config)) {
    return renderCloudPopupResultHtml({
      type: 'UNDONE_CLOUD_AUTH_ERROR',
      provider: config.meta.id,
      slug,
      error: 'provider_not_configured',
      message: describeCloudConnectError('provider_not_configured', config.meta.name),
    });
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookieState = req.cookies.get(getStateCookieName(slug))?.value;
  if (!code || !verifySignedOAuthState(user.id, slug, state, cookieState)) {
    const res = renderCloudPopupResultHtml({
      type: 'UNDONE_CLOUD_AUTH_ERROR',
      provider: config.meta.id,
      slug,
      error: 'invalid_state',
      message: describeCloudConnectError('invalid_state', config.meta.name),
    });
    res.cookies.set(getStateCookieName(slug), '', getCloudCookieOptions(0));
    return res;
  }

  const exchanged = await exchangeOAuthToken(config, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: getCloudRedirectUri(req, slug),
  });

  if (!exchanged.ok || !exchanged.accessToken) {
    const res = renderCloudPopupResultHtml({
      type: 'UNDONE_CLOUD_AUTH_ERROR',
      provider: config.meta.id,
      slug,
      error: exchanged.errorCode || 'token_exchange_failed',
      message: exchanged.errorMessage || describeCloudConnectError(exchanged.errorCode, config.meta.name),
    });
    res.cookies.set(getStateCookieName(slug), '', getCloudCookieOptions(0));
    return res;
  }

  const account = await fetchProviderAccountInfo(config.meta.id, exchanged.accessToken);
  const res = renderCloudPopupResultHtml({
    type: 'UNDONE_CLOUD_AUTH_SUCCESS',
    provider: config.meta.id,
    slug,
    accountLabel: account.label,
  });

  await writeCloudVault(res, user.id, slug, {
    provider: config.meta.id,
    refreshToken: exchanged.refreshToken,
    accessToken: exchanged.accessToken,
    expiresInSeconds: exchanged.expiresIn,
    accountLabel: account.label,
    accountEmail: account.email,
  });
  res.cookies.set(getStateCookieName(slug), '', getCloudCookieOptions(0));
  return res;
}
