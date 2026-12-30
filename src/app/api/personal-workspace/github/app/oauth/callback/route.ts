import { NextRequest, NextResponse } from 'next/server';
import { resolveAuthUser } from '../../../vault';
import {
  exchangeGitHubAppUserCode,
  getAppOAuthRedirectUri,
  getGitHubAppCredentials,
  getGitHubUserIdentity,
  getInstallationUrl,
  GITHUB_APP_HTML_HEADERS,
  renderAppErrorHtml,
} from '../../config';
import { askWhichRepo, clearAppFlowCookie, handleResumeInstallation, readAppFlowState, setAppFlowCookie } from '../../flow';

export async function GET(req: NextRequest): Promise<NextResponse> {
  const params = req.nextUrl.searchParams;
  const stateNonce = params.get('state');
  const errorResponse = (error: string, description: string): NextResponse => {
    const response = new NextResponse(renderAppErrorHtml(error, description), {
      status: 400,
      headers: GITHUB_APP_HTML_HEADERS,
    });
    clearAppFlowCookie(response, stateNonce);
    return response;
  };

  if (params.has('error')) {
    return errorResponse(
      params.get('error') || 'github_authorization_failed',
      params.get('error_description') || 'GitHub authorization was cancelled.',
    );
  }

  const user = await resolveAuthUser(req);
  const code = params.get('code');
  const resumeInstallationId = params.get('resume_installation_id');
  if (!user || !stateNonce) {
    return errorResponse('invalid_state', 'GitHub connection expired. Start Connect GitHub again.');
  }

  const state = await readAppFlowState(req, stateNonce, user.id);
  if (!state) {
    return errorResponse('invalid_state', 'GitHub connection expired or could not be verified. Start Connect GitHub again.');
  }

  const appCredentials = getGitHubAppCredentials();
  if (!appCredentials?.clientSecret) {
    return errorResponse('server_misconfigured', 'GitHub App OAuth is not configured on the server.');
  }

  // Handle in-popup resume check after user updates access on GitHub
  if (resumeInstallationId) {
    return await handleResumeInstallation(req, state, appCredentials);
  }

  if (!code) {
    return errorResponse('invalid_state', 'GitHub connection code was missing. Start Connect GitHub again.');
  }

  const redirectUri = state.redirectUri || getAppOAuthRedirectUri(req);
  const userToken = await exchangeGitHubAppUserCode(
    code,
    redirectUri,
    appCredentials,
    state.codeVerifier,
  );
  if (!userToken) {
    return errorResponse('oauth_exchange_failed', 'GitHub did not authorize the account. Start Connect GitHub again.');
  }
  const identity = await getGitHubUserIdentity(userToken);
  if (!identity) {
    return errorResponse('github_identity_failed', 'Could not verify the GitHub account. Start Connect GitHub again.');
  }

  const signedIn = { ...state, redirectUri, githubAccessToken: userToken, githubUser: identity };
  const question = await askWhichRepo(signedIn, appCredentials);
  if (question) return question;

  // First-time user with no existing installations: send to GitHub App install flow
  const response = NextResponse.redirect(getInstallationUrl(stateNonce));
  await setAppFlowCookie(response, signedIn);
  return response;
}
