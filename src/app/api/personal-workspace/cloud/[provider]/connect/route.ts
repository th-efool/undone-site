import { NextRequest, NextResponse } from 'next/server';
import { describeCloudConnectError } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import { resolveAuthUser } from '../../../github/vault';
import {
  createSignedOAuthState,
  getCloudCookieOptions,
  getCloudRedirectUri,
  getOAuthProviderConfig,
  getStateCookieName,
  isProviderConfigured,
  renderCloudPopupResultHtml,
} from '../../providers';

export const dynamic = 'force-dynamic';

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
    return renderCloudPopupResultHtml({
      type: 'UNDONE_CLOUD_AUTH_ERROR',
      provider: config.meta.id,
      slug,
      error: 'unauthorized',
      message: describeCloudConnectError('unauthorized', config.meta.name),
    });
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

  const state = createSignedOAuthState(user.id, slug);
  const redirectUri = getCloudRedirectUri(req, slug);

  const authUrl = new URL(config.authorizeUrl);
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('state', state);
  if (config.scopes.length > 0) {
    authUrl.searchParams.set('scope', config.scopes.join(' '));
  }
  if (config.extraAuthParams) {
    for (const [key, val] of Object.entries(config.extraAuthParams)) {
      authUrl.searchParams.set(key, val);
    }
  }

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(getStateCookieName(slug), state, getCloudCookieOptions(15 * 60));
  return res;
}
