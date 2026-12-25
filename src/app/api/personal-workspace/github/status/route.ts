import { NextRequest, NextResponse } from 'next/server';
import {
  GitHubGitDataClient,
  GitHubApiError,
} from '@/src/server/infrastructure/github/personal-workspace';
import {
  GitHubCredentialsUnavailableError,
  githubUnavailableResponse,
  resolveAuthUser,
  resolveCredentials,
  setVaultCookie,
  PUBLIC_REPO_MESSAGE,
  VAULT_COOKIE_NAME,
  type WorkspaceCredentials,
} from '../vault';
import { getGitHubAppConfigHealth, getManageInstallationUrl } from '../app/config';

export const maxDuration = 30;

function manageUrlFor(credentials: WorkspaceCredentials): string {
  return getManageInstallationUrl(
    credentials.installationId!,
    credentials.githubAccountLogin,
    credentials.isOrgInstallation ? 'Organization' : 'User',
  );
}

async function persistCookieIfNeeded(
  req: NextRequest,
  response: NextResponse,
  userId: string,
  credentials: WorkspaceCredentials,
): Promise<void> {
  // Write the cookie when it is missing, or when the token was re-minted, so the next
  // request does not have to mint again on a cold serverless instance.
  if (!req.cookies.get(VAULT_COOKIE_NAME)?.value || credentials.refreshed) {
    await setVaultCookie(response, userId, {
      ...credentials,
      expiresAt: credentials.tokenExpiresAt,
    });
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let credentials: WorkspaceCredentials | null;
  try {
    credentials = await resolveCredentials(req, user.id);
  } catch (err) {
    if (err instanceof GitHubCredentialsUnavailableError) return githubUnavailableResponse(err);
    throw err;
  }
  if (!credentials) {
    // Only names of missing settings are exposed, never values (G9).
    const configHealth = getGitHubAppConfigHealth();
    return NextResponse.json(configHealth.ok ? { connected: false } : { connected: false, configHealth });
  }

  try {
    const client = new GitHubGitDataClient({
      token: credentials.token,
      repoFullName: credentials.repoFullName,
    });
    const repoInfo = await client.verifyRepository();

    if (!repoInfo.isPrivate) return NextResponse.json({ connected: false, notice: PUBLIC_REPO_MESSAGE });

    const responseData: Record<string, unknown> = {
      connected: true,
      authType: credentials.installationId ? 'github_app' : 'pat',
      repoFullName: repoInfo.fullName,
      defaultBranch: repoInfo.defaultBranch,
      isPrivate: repoInfo.isPrivate,
    };
    if (credentials.installationId) {
      responseData.installationId = credentials.installationId;
      responseData.manageUrl = manageUrlFor(credentials);
    }
    const response = NextResponse.json(responseData);
    await persistCookieIfNeeded(req, response, user.id, credentials);
    return response;
  } catch (err) {
    if (err instanceof GitHubApiError && (err.status === 401 || err.status === 404)) {
      return NextResponse.json({
        connected: false,
        error: err.message,
      });
    }

    // Temporary network error or rate limit: return cached info
    const cachedData: Record<string, unknown> = {
      connected: true,
      authType: credentials.installationId ? 'github_app' : 'pat',
      repoFullName: credentials.repoFullName,
      defaultBranch: credentials.defaultBranch,
      isPrivate: credentials.isPrivate,
    };
    if (credentials.installationId) {
      cachedData.installationId = credentials.installationId;
      cachedData.manageUrl = manageUrlFor(credentials);
    }
    const response = NextResponse.json(cachedData);
    await persistCookieIfNeeded(req, response, user.id, credentials);
    return response;
  }
}
