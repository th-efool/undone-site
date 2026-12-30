import { NextRequest, NextResponse } from 'next/server';
import { resolveAuthUser } from '../../vault';
import {
  exchangeGitHubAppUserCode,
  getAppOAuthRedirectUri,
  getGitHubAppCredentials,
  getGitHubUserIdentity,
  GITHUB_APP_HTML_HEADERS,
  renderAppErrorHtml,
} from '../config';
import { askWhichRepo, clearAppFlowCookie, handleResumeInstallation, isSignedIn, readAppFlowState } from '../flow';
import { GET as oauthCallback } from '../oauth/callback/route';

function errorResponse(error: string, description: string, stateNonce?: string | null): NextResponse {
  const response = new NextResponse(renderAppErrorHtml(error, description), {
    status: 400,
    headers: GITHUB_APP_HTML_HEADERS,
  });
  clearAppFlowCookie(response, stateNonce);
  return response;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const params = req.nextUrl.searchParams;
  const githubError = params.get('error');
  if (githubError) {
    return errorResponse(githubError, params.get('error_description') || 'GitHub App installation was cancelled.');
  }

  // Unified callback support: if OAuth code is returned without installation_id, delegate to OAuth callback
  if (params.has('code') && !params.has('installation_id')) {
    return await oauthCallback(req);
  }

  const user = await resolveAuthUser(req);
  const stateNonce = params.get('state');
  const resumeInstallationId = params.get('resume_installation_id');
  const installationId = params.get('installation_id') || resumeInstallationId;
  const setupAction = params.get('setup_action');
  const code = params.get('code');

  // Setup-URL visits that GitHub sends after the user changes the installation in GitHub
  // settings carry no state. They are not part of a connect attempt, so send the user back
  // to the app, which re-checks the connection status.
  if (!stateNonce && installationId) {
    const target = new URL('/notes', req.url);
    target.searchParams.set('github', user ? 'reconnect' : 'signin');
    return NextResponse.redirect(target);
  }

  if (!user || !stateNonce || !installationId || !/^\d+$/.test(installationId)) {
    return errorResponse('invalid_callback', 'GitHub installation could not be verified. Start Connect GitHub again.', stateNonce);
  }

  const state = await readAppFlowState(req, stateNonce, user.id);
  if (!state) {
    return errorResponse('invalid_state', 'GitHub connection expired or could not be verified. Start Connect GitHub again.', stateNonce);
  }

  const appCredentials = getGitHubAppCredentials();
  if (!appCredentials) {
    return errorResponse('server_misconfigured', 'GitHub App credentials are not configured on the server.');
  }

  // If this is an in-popup resume verification call, route to handleResumeInstallation
  if (resumeInstallationId) {
    return await handleResumeInstallation(req, state, appCredentials);
  }

  // Critical Gap 3 Fix: If both installation_id and code are returned (e.g. "Request user authorization during install"),
  // exchange the code for a user access token if not already in state.
  if (code && !state.githubAccessToken && appCredentials.clientSecret) {
    const redirectUri = state.redirectUri || getAppOAuthRedirectUri(req, req.nextUrl.pathname);
    const userToken = await exchangeGitHubAppUserCode(code, redirectUri, appCredentials, state.codeVerifier);
    if (userToken) {
      const identity = await getGitHubUserIdentity(userToken);
      if (identity) {
        state.githubAccessToken = userToken;
        state.githubUser = identity;
      }
    }
  }

  if (setupAction && setupAction !== 'install' && setupAction !== 'update') {
    return errorResponse('invalid_action', 'Unsupported GitHub installation action.');
  }

  if (!isSignedIn(state)) {
    return errorResponse('invalid_state', 'GitHub connection expired or could not be verified. Start Connect GitHub again.');
  }
  // The address may name any installation; what is offered comes only from what this GitHub account can open.
  return (await askWhichRepo(state, appCredentials))
    ?? errorResponse('installation_not_authorized', 'The selected GitHub account does not have access to this Undone App installation.');
}
