import { NextRequest, NextResponse } from 'next/server';
import { getUser } from '@/src/server/infrastructure/auth/getUser';
import { isSharedGuestAccount } from '@/src/server/infrastructure/auth/guestAccount';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import {
  encryptToken,
  decryptToken,
} from '@/src/server/infrastructure/github/personal-workspace';
import { getGitHubAppCredentials, getInstallationToken, invalidateInstallationToken } from './app/config';

export const VAULT_COOKIE_NAME = 'undone_gh_vault';

export const VAULT_COOKIE_OPTIONS = {
  httpOnly: true,
  // Secure everywhere except local `next dev` over plain http (G21).
  secure: process.env.NODE_ENV !== 'development',
  sameSite: 'lax' as const,
  path: '/api/personal-workspace/github',
  maxAge: 60 * 60 * 24 * 365, // 1 year
};

export interface VaultCookiePayload {
  encryptedToken: string;
  repoFullName: string;
  defaultBranch: string;
  isPrivate: boolean;
  installationId?: string;
  expiresAt?: string;
  githubAccountId?: string;
  githubAccountLogin?: string;
}

export interface WorkspaceCredentials {
  token: string;
  repoFullName: string;
  defaultBranch: string;
  isPrivate: boolean;
  installationId?: string;
  /** Expiry of a token minted during this request. */
  tokenExpiresAt?: string;
  /** True when the token was minted during this request and the vault cookie should be updated. */
  refreshed?: boolean;
  /** GitHub account that owns the installation (user or organization). */
  githubAccountLogin?: string;
  /** True when the installation belongs to an organization rather than the authorizing user. */
  isOrgInstallation?: boolean;
}

/** Account details for the installation, derived from the connection row without a GitHub call. */
function installationAccount(connection: {
  githubAccountId?: string;
  githubAccountLogin?: string;
  authorizedGitHubUserId?: string;
} | null): Pick<WorkspaceCredentials, 'githubAccountLogin' | 'isOrgInstallation'> {
  if (!connection?.githubAccountLogin) return {};
  return {
    githubAccountLogin: connection.githubAccountLogin,
    // GitHub Apps can only be installed on the user's own account or on organizations.
    isOrgInstallation: Boolean(
      connection.githubAccountId &&
        connection.authorizedGitHubUserId &&
        connection.githubAccountId !== connection.authorizedGitHubUserId,
    ),
  };
}

/** The connection exists but GitHub could not issue a token right now. Respond 503, never "disconnected". */
export class GitHubCredentialsUnavailableError extends Error {
  constructor(message = 'GitHub is temporarily unavailable. Your notes are saved locally and will sync when it recovers.') {
    super(message);
    this.name = 'GitHubCredentialsUnavailableError';
  }
}

export function githubUnavailableResponse(err: GitHubCredentialsUnavailableError): NextResponse {
  return NextResponse.json({ ok: false, error: 'github_unavailable', message: err.message }, { status: 503 });
}

export interface AuthenticatedUser {
  id: string;
}

/**
 * Resolves the authenticated user session.
 * In test or simulation mode, honors x-test-user-id or defaults to 'user-test-01'.
 * Supports x-test-unauthorized: 'true' to simulate 401 scenarios.
 * The shared guest is nobody here: a connection would be everybody's.
 */
export async function resolveAuthUser(req: NextRequest): Promise<AuthenticatedUser | null> {
  // Test-only identity overrides. Never honored outside the test runner.
  if (process.env.NODE_ENV === 'test') {
    if (req.headers.get('x-test-unauthorized') === 'true') {
      return null;
    }
    const explicitTestUserId = req.headers.get('x-test-user-id');
    if (explicitTestUserId) {
      if (explicitTestUserId === 'none' || explicitTestUserId === 'unauthorized') {
        return null;
      }
      return { id: explicitTestUserId };
    }
  }

  try {
    const user = await getUser();
    if (isSharedGuestAccount(user)) return null;
    if (user?.id) {
      return { id: user.id };
    }
  } catch (error) {
    if (process.env.NODE_ENV === 'production') {
      console.error('[personal-workspace] Session lookup failed', error);
      return null;
    }
  }

  if (process.env.NODE_ENV === 'test') {
    return { id: 'user-test-01' };
  }

  // Unsigned client cookie identity is a development convenience only.
  if (process.env.NODE_ENV !== 'production') {
    const localId = req.cookies.get('undone_local_user_id')?.value;
    return { id: localId || 'local-user' };
  }

  return null;
}

/**
 * GitHub credentials of this person. Which installation and which repository comes from their own row in the database and
 * from nowhere else; the cookie only saves asking GitHub for a new key while the one inside is fresh.
 */
export async function resolveCredentials(
  req: NextRequest,
  userId: string
): Promise<WorkspaceCredentials | null> {
  let connection;
  try {
    connection = await prisma.personalWorkspaceGitHubConnection.findUnique({ where: { userId } });
  } catch {
    throw new GitHubCredentialsUnavailableError();
  }

  if (connection) {
    if (connection.disconnectedAt) return null;
    const credentials = {
      repoFullName: connection.repoFullName,
      defaultBranch: connection.defaultBranch,
      isPrivate: connection.isPrivate,
      installationId: connection.installationId,
      ...installationAccount(connection),
    };
    const kept = await tokenFromCookie(req, userId, connection.installationId);
    if (kept) return { token: kept, ...credentials };

    const appCredentials = getGitHubAppCredentials();
    const minted = appCredentials
      ? await getInstallationToken(connection.installationId, appCredentials, false, {
          repoFullName: connection.repoFullName,
          write: true,
        })
      : null;
    // A failed mint (outage, rate limit) is not a lost connection, so it is reported as passing trouble.
    if (!minted) throw new GitHubCredentialsUnavailableError();
    return { token: minted.token, ...credentials, tokenExpiresAt: minted.expiresAt, refreshed: true };
  }

  // Dev/Test fallback: in automated tests or when explicit dev mock is opted into
  if (
    (process.env.NODE_ENV === 'test' || process.env.USE_TEST_GITHUB_REPO_IN_DEV === 'true') &&
    process.env.GITHUB_TEST_TOKEN &&
    process.env.GITHUB_TEST_REPO
  ) {
    return {
      token: process.env.GITHUB_TEST_TOKEN,
      repoFullName: process.env.GITHUB_TEST_REPO,
      defaultBranch: process.env.GITHUB_TEST_BRANCH || 'main',
      isPrivate: true,
    };
  }

  return null;
}

/** The key inside the cookie, when it is for this installation and good for another minute. */
async function tokenFromCookie(req: NextRequest, userId: string, installationId: string): Promise<string | null> {
  const cookie = req.cookies.get(VAULT_COOKIE_NAME)?.value;
  if (!cookie) return null;
  try {
    const parsed: VaultCookiePayload = JSON.parse(cookie.startsWith('%7') ? decodeURIComponent(cookie) : cookie);
    if (parsed.installationId !== installationId || !(Date.parse(parsed.expiresAt ?? '') > Date.now() + 60_000)) return null;
    return await decryptToken(parsed.encryptedToken, userId);
  } catch {
    return null;
  }
}

/** Notes may go only into a private repository that holds nobody else's. */
export const isOwnWorkspace = (workspaceId: string, userId: string) =>
  workspaceId === userId || (process.env.NODE_ENV !== 'production' && workspaceId === 'local-user');
export const PUBLIC_REPO_MESSAGE = 'This GitHub repository is public, so anybody could read your notes. Connect a private one.';
export const OTHER_ACCOUNT_MESSAGE = 'This GitHub repository already holds the notes of another Undone account. Connect a different one.';

/**
 * Encrypts and writes the vault cookie on a NextResponse.
 */
export async function setVaultCookie(
  res: NextResponse,
  userId: string,
  credentials: {
    token: string;
    repoFullName: string;
    defaultBranch: string;
    isPrivate: boolean;
    installationId?: string;
    expiresAt?: string;
    githubAccountId?: string;
    githubAccountLogin?: string;
  }
): Promise<void> {
  const encryptedToken = await encryptToken(credentials.token, userId);
  const payload: VaultCookiePayload = {
    encryptedToken,
    repoFullName: credentials.repoFullName,
    defaultBranch: credentials.defaultBranch,
    isPrivate: credentials.isPrivate,
    installationId: credentials.installationId,
    expiresAt: credentials.expiresAt,
    githubAccountId: credentials.githubAccountId,
    githubAccountLogin: credentials.githubAccountLogin,
  };

  res.cookies.set(VAULT_COOKIE_NAME, JSON.stringify(payload), VAULT_COOKIE_OPTIONS);
}

/**
 * Clears the vault cookie on a NextResponse.
 */
export function clearVaultCookie(res: NextResponse): void {
  res.cookies.set(VAULT_COOKIE_NAME, '', {
    ...VAULT_COOKIE_OPTIONS,
    maxAge: 0,
  });
}

export async function clearGitHubAppConnection(userId: string): Promise<void> {
  if (!userId) return;

  // Invalidate only this user's installation token, never the cache for every user.
  try {
    const connection = await prisma?.personalWorkspaceGitHubConnection?.findUnique({ where: { userId } });
    if (connection?.installationId) invalidateInstallationToken(connection.installationId);
  } catch {
    // Best effort: the cached token expires on its own within the hour.
  }

  await prisma.personalWorkspaceGitHubConnection.updateMany({ where: { userId }, data: { disconnectedAt: new Date() } });
}
