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
  renderAppChooseRepoHtml,
  renderAppExistingInstallationAccessHtml,
  getManageInstallationUrl,
  getUserInstallationRepos,
  getInstallationToken,
  getUserAppInstallations,
  githubAppHtmlResponse,
  createGitHubAppHtmlHeaders,
} from './config';
import type { GitHubAppCredentials, GitHubAppInstallation, GitHubUserIdentity } from './config';

export interface AppFlowState {
  stateNonce: string;
  userId: string;
  createdAt: number;
  redirectUri?: string;
  githubAccessToken?: string;
  githubUser?: { id: string; login: string };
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
  const connection = {
    installationId: installation.id,
    authorizedGitHubUserId: identity.id,
    authorizedGitHubUserLogin: identity.login,
    githubAccountId: installation.accountId,
    githubAccountLogin: installation.accountLogin,
    repoFullName: repo.fullName,
    defaultBranch: repo.defaultBranch,
    isPrivate: repo.isPrivate,
  };
  await prisma.personalWorkspaceGitHubConnection.upsert({
    where: { userId },
    create: { userId, ...connection },
    update: { disconnectedAt: null, ...connection },
  });

  const response = githubAppHtmlResponse(
    (nonce) =>
      renderAppSuccessHtml(
        {
          repoFullName: repo.fullName,
          defaultBranch: repo.defaultBranch,
          installationId: installation.id,
          isPrivate: repo.isPrivate,
        },
        nonce,
      ),
    200,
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
  });
  return response;
}

const page = (html: string, status = 200) => new NextResponse(html, { status, headers: createGitHubAppHtmlHeaders() });
const scriptPage = (render: (nonce: string) => string, status = 200) => githubAppHtmlResponse(render, status);
type SignedIn = AppFlowState & Required<Pick<AppFlowState, 'githubAccessToken' | 'githubUser'>>;
export const isSignedIn = (state: AppFlowState): state is SignedIn => Boolean(state.githubAccessToken && state.githubUser);

const UNAVAILABLE = 'GitHub is not responding right now. Your notes are safe in this browser. Try connecting again in a minute.';

/** Everything this person may keep their notes in: private, and theirs to write to. Null when GitHub did not say. */
async function listChoices(state: SignedIn, appCredentials: GitHubAppCredentials) {
  const installations = await getUserAppInstallations(state.githubAccessToken, appCredentials.appId);
  if (!installations) return null;
  let failed = false;
  const lists = await Promise.all(installations.map((installation) =>
    getUserInstallationRepos(state.githubAccessToken, installation.id).then(
      (repos) => repos.filter((repo) => repo.isPrivate).map((repo) => ({ installation, repo })),
      (error: unknown) => { console.error('[github-app] Listing repositories failed', error); failed = true; return []; },
    )));
  // Their own account first, then organisations.
  const mine = (one: GitHubAppInstallation) => Number(one.accountId === state.githubUser.id);
  const choices = lists.flat().sort((a, b) => mine(b.installation) - mine(a.installation) || a.repo.fullName.localeCompare(b.repo.fullName));
  return { installations, choices, failed };
}

/** Shows the repositories and asks. Null when the app is not installed anywhere yet. */
export async function askWhichRepo(state: SignedIn, appCredentials: GitHubAppCredentials, json = false): Promise<NextResponse | null> {
  const found = await listChoices(state, appCredentials);
  if (found?.choices.length) {
    if (json) return NextResponse.json({ success: true });
    const response = page(renderAppChooseRepoHtml({
      stateNonce: state.stateNonce,
      choices: found.choices.map(({ installation, repo }) => ({ installationId: installation.id, fullName: repo.fullName })),
    }));
    await setAppFlowCookie(response, state);
    return response;
  }
  if (!found || found.failed) {
    return json
      ? NextResponse.json({ success: false, error: 'github_unavailable', message: UNAVAILABLE }, { status: 503 })
      : scriptPage((nonce) => renderAppErrorHtml('github_unavailable', UNAVAILABLE, nonce), 503);
  }
  if (!found.installations.length) return null;

  const notice = 'No private repository yet. Select one on GitHub and click Save.';
  if (json) return NextResponse.json({ success: false, error: 'no_repositories', message: notice });
  const installation = found.installations.find((one) => one.accountId === state.githubUser.id) ?? found.installations[0];
  const response = scriptPage((nonce) => renderAppExistingInstallationAccessHtml({
    installationId: installation.id,
    accountLogin: installation.accountLogin,
    accountType: installation.accountType,
    manageUrl: getManageInstallationUrl(installation.id, installation.accountLogin, installation.accountType),
    stateNonce: state.stateNonce,
    notice,
  }, nonce));
  await setAppFlowCookie(response, state);
  return response;
}

/** Connects the repository they picked, after asking GitHub again whether it is one of theirs. */
export async function connectChosenRepo(state: SignedIn, picked: string, appCredentials: GitHubAppCredentials): Promise<NextResponse> {
  const found = await listChoices(state, appCredentials);
  const choice = found?.choices.find(({ installation, repo }) => `${installation.id}/${repo.fullName}` === picked);
  if (!choice) {
    return !found || found.failed
      ? scriptPage((nonce) => renderAppErrorHtml('github_unavailable', UNAVAILABLE, nonce), 503)
      : scriptPage((nonce) => renderAppErrorHtml('repository_not_allowed', 'You can only keep your notes in a private repository of your own. Start Connect GitHub again.', nonce), 403);
  }
  const token = await getInstallationToken(choice.installation.id, appCredentials, false, {
    repoFullName: choice.repo.fullName,
    write: true,
  });
  if (!token) return scriptPage((nonce) => renderAppErrorHtml('token_exchange_failed', 'Could not create a GitHub installation token. Start Connect GitHub again.', nonce), 502);
  try {
    return await finishGitHubAppConnection(state.userId, state.githubUser, choice.installation, choice.repo, token, state.stateNonce);
  } catch (error) {
    console.error('[github-app] Failed to save the connection', error);
    return scriptPage((nonce) => renderAppErrorHtml('connection_storage_failed', 'GitHub is connected, but Undone could not save this connection. Try again.', nonce), 500);
  }
}

/** "I've updated access": looks again, as data for the open page or as the page itself. */
export async function handleResumeInstallation(req: NextRequest, state: AppFlowState, appCredentials: GitHubAppCredentials): Promise<NextResponse> {
  const json = req.nextUrl.searchParams.get('format') === 'json' || Boolean(req.headers.get('accept')?.includes('application/json'));
  const answer = isSignedIn(state) ? await askWhichRepo(state, appCredentials, json) : null;
  if (answer) return answer;
  const message = 'GitHub session expired. Please connect again.';
  if (json) return NextResponse.json({ success: false, error: 'session_expired', message }, { status: 401 });
  const response = scriptPage((nonce) => renderAppErrorHtml('session_expired', message, nonce), 401);
  clearAppFlowCookie(response, state.stateNonce);
  return response;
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
