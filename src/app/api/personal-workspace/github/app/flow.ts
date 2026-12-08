import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { setVaultCookie } from '../vault';
import { decryptToken, encryptToken } from '@/src/server/infrastructure/github/personal-workspace';
import {
  appFlowCookieName,
  GITHUB_APP_FLOW_TTL_MS,
  GITHUB_APP_INSTALLATION_COOKIE_OPTIONS,
  renderAppSuccessHtml,
  renderAppErrorHtml,
  renderAppExistingInstallationAccessHtml,
  getManageInstallationUrl,
  getInstallationRepos,
  getInstallationToken,
  getUserAppInstallations,
  pickWorkspaceRepo,
} from './config';
import type { GitHubAppCredentials, GitHubAppInstallation, GitHubUserIdentity, InstallationRepo } from './config';

export interface AppFlowState {
  stateNonce: string;
  userId: string;
  createdAt: number;
  redirectUri?: string;
  githubAccessToken?: string;
  githubUser?: { id: string; login: string };
  resumeInstallationId?: string;
  /** PKCE verifier for the GitHub user OAuth code exchange. */
  codeVerifier?: string;
}

export async function finishGitHubAppConnection(
  userId: string,
  identity: GitHubUserIdentity,
  installation: GitHubAppInstallation,
  repo: { fullName: string; isPrivate: boolean; defaultBranch: string },
  tokenResult: { token: string; expiresAt: string },
  stateNonce?: string | null,
): Promise<NextResponse> {
  try {
    await prisma.personalWorkspaceGitHubConnection.upsert({
      where: { userId },
      create: {
        userId,
        installationId: installation.id,
        authorizedGitHubUserId: identity.id,
        authorizedGitHubUserLogin: identity.login,
        githubAccountId: installation.accountId,
        githubAccountLogin: installation.accountLogin,
        repoFullName: repo.fullName,
        defaultBranch: repo.defaultBranch,
        isPrivate: repo.isPrivate,
      },
      update: {
        disconnectedAt: null,
        installationId: installation.id,
        authorizedGitHubUserId: identity.id,
        authorizedGitHubUserLogin: identity.login,
        githubAccountId: installation.accountId,
        githubAccountLogin: installation.accountLogin,
        repoFullName: repo.fullName,
        defaultBranch: repo.defaultBranch,
        isPrivate: repo.isPrivate,
      },
    });
  } catch (dbErr: any) {
    // In production a cookie-only connection is silently lost on other devices or when
    // cookies are cleared, so fail the connect and let the user retry instead.
    if (process.env.NODE_ENV === 'production') {
      console.error('[GitHubApp] Failed to persist connection in DB:', dbErr);
      throw dbErr;
    }
    if (dbErr?.code === 'P2003') {
      console.warn(`[GitHubApp] User '${userId}' does not exist in users table (P2003 FK violation). Continuing with vault cookie only.`);
    } else {
      console.warn('[GitHubApp] Failed to persist connection in DB (continuing with vault cookie):', dbErr);
    }
  }

  const response = new NextResponse(
    renderAppSuccessHtml({
      repoFullName: repo.fullName,
      defaultBranch: repo.defaultBranch,
      installationId: installation.id,
      isPrivate: repo.isPrivate,
    }),
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
  clearAppFlowCookie(response, stateNonce);
  await setVaultCookie(response, userId, {
    token: tokenResult.token,
    repoFullName: repo.fullName,
    defaultBranch: repo.defaultBranch,
    isPrivate: repo.isPrivate,
    installationId: installation.id,
    expiresAt: tokenResult.expiresAt,
    githubAccountId: installation.accountId,
    githubAccountLogin: installation.accountLogin,
    connectedAt: Date.now(),
  });
  return response;
}

export async function handleResumeInstallation({
  req,
  user,
  state,
  installationId,
  appCredentials,
}: {
  req: NextRequest;
  user: { id: string };
  state: AppFlowState;
  installationId: string;
  appCredentials: GitHubAppCredentials;
}): Promise<NextResponse> {
  const isJson = req.nextUrl.searchParams.get('format') === 'json' ||
    req.headers.get('accept')?.includes('application/json');

  let targetInstallation: GitHubAppInstallation | undefined;
  let identity: GitHubUserIdentity;

  if (state.githubAccessToken && state.githubUser) {
    // OAuth mode: user token present
    const installations = await getUserAppInstallations(state.githubAccessToken, appCredentials.appId);
    targetInstallation = installations?.find((i) => i.id === installationId);
    identity = state.githubUser;
  } else {
    // No verified GitHub user session
    if (isJson) {
      return NextResponse.json(
        { success: false, error: 'session_expired', message: 'GitHub session expired. Please connect again.' },
        { status: 401 },
      );
    }
    const response = new NextResponse(renderAppErrorHtml('session_expired', 'GitHub session expired. Please connect again.'), {
      status: 401,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    clearAppFlowCookie(response, state.stateNonce);
    return response;
  }

  if (!targetInstallation) {
    if (isJson) {
      return NextResponse.json(
        { success: false, error: 'installation_not_found', message: 'Installation not found or not accessible.' },
        { status: 404 },
      );
    }
    const response = new NextResponse(renderAppErrorHtml('installation_not_found', 'Installation not found or not accessible.'), {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    clearAppFlowCookie(response, state.stateNonce);
    return response;
  }

  // Check repositories accessible to this installation
  let repos: InstallationRepo[];
  try {
    repos = await getInstallationRepos(installationId, appCredentials);
  } catch (err) {
    console.error('[github-app/resume] Listing repositories failed', err);
    const message = 'GitHub is not responding right now. Your notes are safe in this browser. Try connecting again in a minute.';
    if (isJson) {
      return NextResponse.json({ success: false, error: 'github_unavailable', message }, { status: 503 });
    }
    return new NextResponse(renderAppErrorHtml('github_unavailable', message), {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
  if (!repos.length) {
    if (isJson) {
      return NextResponse.json({
        success: false,
        error: 'no_repositories',
        message: 'No repositories accessible yet. Please select a repository on GitHub and click Save.',
      });
    }
    const manageUrl = getManageInstallationUrl(
      installationId,
      targetInstallation.accountLogin,
      targetInstallation.accountType,
    );
    return new NextResponse(
      renderAppExistingInstallationAccessHtml({
        installationId,
        accountLogin: targetInstallation.accountLogin,
        accountType: targetInstallation.accountType,
        manageUrl,
        stateNonce: state.stateNonce,
        notice: 'No repositories accessible yet. Please select a repository on GitHub and click Save.',
      }),
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }

  const repo = pickWorkspaceRepo(repos);
  const tokenResult = await getInstallationToken(installationId, appCredentials);
  if (!tokenResult) {
    if (isJson) {
      return NextResponse.json(
        { success: false, error: 'token_exchange_failed', message: 'Could not create GitHub installation token.' },
        { status: 500 },
      );
    }
    const response = new NextResponse(renderAppErrorHtml('token_exchange_failed', 'Could not create GitHub installation token.'), {
      status: 500,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    clearAppFlowCookie(response, state.stateNonce);
    return response;
  }

  let htmlRes: NextResponse;
  try {
    htmlRes = await finishGitHubAppConnection(user.id, identity, targetInstallation, repo, tokenResult, state.stateNonce);
  } catch {
    const message = 'GitHub is connected, but Undone could not save this connection. Try again.';
    if (isJson) {
      return NextResponse.json({ success: false, error: 'connection_storage_failed', message }, { status: 500 });
    }
    return new NextResponse(renderAppErrorHtml('connection_storage_failed', message), {
      status: 500,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
  if (isJson) {
    const jsonRes = NextResponse.json({
      success: true,
      repoFullName: repo.fullName,
      defaultBranch: repo.defaultBranch,
      isPrivate: repo.isPrivate,
    });
    for (const cookie of htmlRes.cookies.getAll()) {
      jsonRes.cookies.set(cookie.name, cookie.value, cookie);
    }
    return jsonRes;
  }

  return htmlRes;
}

export function createAppFlowState(userId: string, stateNonce: string, redirectUri?: string): AppFlowState {
  return {
    stateNonce,
    userId,
    createdAt: Date.now(),
    codeVerifier: crypto.randomBytes(48).toString('base64url'),
    ...(redirectUri ? { redirectUri } : {}),
  };
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isFreshAppFlowState(
  value: { stateNonce?: string; userId?: string; createdAt?: number } | null,
  stateNonce: string | null,
  userId: string,
): value is AppFlowState {
  const now = Date.now();
  return Boolean(
    value &&
      stateNonce &&
      value.stateNonce &&
      timingSafeStringEqual(value.stateNonce, stateNonce) &&
      value.userId === userId &&
      typeof value.createdAt === 'number' &&
      value.createdAt <= now + 30_000 &&
      now - value.createdAt <= GITHUB_APP_FLOW_TTL_MS,
  );
}

export function clearAppFlowCookie(response: NextResponse, stateNonce?: string | null): void {
  if (!stateNonce) return;
  response.cookies.set(appFlowCookieName(stateNonce), '', {
    ...GITHUB_APP_INSTALLATION_COOKIE_OPTIONS,
    maxAge: 0,
  });
}

/** Encrypts the flow state into its own per-nonce cookie. */
export async function setAppFlowCookie(response: NextResponse, state: AppFlowState): Promise<void> {
  response.cookies.set(
    appFlowCookieName(state.stateNonce),
    await encryptToken(JSON.stringify(state), state.userId),
    GITHUB_APP_INSTALLATION_COOKIE_OPTIONS,
  );
}

/** Reads and validates the flow state for a nonce. Returns null when missing, tampered or expired. */
export async function readAppFlowState(
  req: NextRequest,
  stateNonce: string | null,
  userId: string,
): Promise<AppFlowState | null> {
  if (!stateNonce) return null;
  const cookie = req.cookies.get(appFlowCookieName(stateNonce))?.value;
  if (!cookie) return null;
  let state: AppFlowState;
  try {
    state = JSON.parse(await decryptToken(cookie, userId)) as AppFlowState;
  } catch {
    return null;
  }
  return isFreshAppFlowState(state, stateNonce, userId) ? state : null;
}

export function createFlowStateNonce(): string {
  return crypto.randomBytes(32).toString('base64url');
}
