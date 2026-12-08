import { NextRequest, NextResponse } from 'next/server';
import { resolveAuthUser } from '../../vault';
import {
  getAppOAuthAuthorizeUrl,
  getAppOAuthRedirectUri,
  getGitHubAppCredentials,
  pkceChallenge,
} from '../config';
import { createFlowStateNonce, createAppFlowState, setAppFlowCookie } from '../flow';

/**
 * GET /api/personal-workspace/github/app/install
 *
 * Connect entry point:
 *   - If GitHub App is configured with clientSecret: authorizes user's GitHub identity first via OAuth,
 *     then reuses an accessible installation or opens GitHub's install/update screen.
 *   - If GitHub App is configured without clientSecret (App-JWT mode): discovers existing installations
 *     via App JWT directly, avoiding the HTTP 500 failure.
 *   - If the GitHub App is not configured, responds 503 github_app_misconfigured.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const credentials = getGitHubAppCredentials();
  if (!credentials) {
    console.error('[github-app/install] GitHub App credentials are not configured');
    return NextResponse.json(
      { error: 'github_app_misconfigured', message: 'GitHub App is not configured on this server.' },
      { status: 503 },
    );
  }

  // CSRF state nonce
  const stateNonce = createFlowStateNonce();
  const format = req.nextUrl.searchParams.get('format')?.toLowerCase();
  const redirectUri = getAppOAuthRedirectUri(req);

  // Without the App client secret we cannot verify which installations belong to this
  // user, so never guess from the App-wide installation list (that bound users to
  // other people's repositories).
  if (!credentials.clientSecret) {
    console.error('[github-app/install] GITHUB_APP_CLIENT_SECRET is not configured');
    return NextResponse.json(
      { error: 'github_app_misconfigured', message: 'GitHub connection is temporarily unavailable. Please try again later.' },
      { status: 503 },
    );
  }

  const state = createAppFlowState(user.id, stateNonce, redirectUri);
  const authorizeUrl = getAppOAuthAuthorizeUrl(
    stateNonce,
    redirectUri,
    credentials.clientId,
    state.codeVerifier ? pkceChallenge(state.codeVerifier) : undefined,
  );

  const res = format === 'json'
    ? NextResponse.json({ authorizeUrl, state: stateNonce })
    : NextResponse.redirect(authorizeUrl);
  await setAppFlowCookie(res, state);
  return res;
}
