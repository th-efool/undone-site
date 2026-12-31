import fs from 'fs';
import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';

/** Prefix of the per-flow state cookie. Each connect attempt gets its own cookie keyed by nonce. */
export const GITHUB_APP_INSTALLATION_COOKIE_NAME = 'undone_gh_state';
/** Lifetime of one connect attempt (users may spend a while choosing repositories on GitHub). */
export const GITHUB_APP_FLOW_TTL_MS = 30 * 60 * 1000;
export const GITHUB_APP_INSTALLATION_COOKIE_OPTIONS = {
  httpOnly: true,
  // Secure everywhere except local `next dev` over plain http (G21).
  secure: process.env.NODE_ENV !== 'development',
  sameSite: 'lax' as const,
  path: '/api/personal-workspace/github/app',
  maxAge: GITHUB_APP_FLOW_TTL_MS / 1000,
};

/**
 * Cookie name for one connect attempt. Keyed by a hash of the nonce so concurrent attempts
 * (double click, two tabs) never overwrite each other's state.
 */
export function appFlowCookieName(stateNonce: string): string {
  const key = crypto.createHash('sha256').update(stateNonce).digest('base64url').slice(0, 16);
  return `${GITHUB_APP_INSTALLATION_COOKIE_NAME}_${key}`;
}

/** PKCE (RFC 7636) S256 challenge for a verifier. */
export function pkceChallenge(verifier: string): string {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

/**
 * Browser script shared by every connect result page. It reports the result to the app
 * window through postMessage (when the opener is still reachable) and a BroadcastChannel
 * (when GitHub's cross-origin navigation severed window.opener), then closes the popup.
 * In full-page mode (popup blocked) closing fails, so it navigates back to the app.
 */
export const CONNECT_RESULT_NOTIFY_JS = `
  function notifyUndoneConnectResult(payload, fallbackUrl) {
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(payload, window.location.origin);
      }
    } catch (e) {}
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        var channel = new BroadcastChannel('undone-gh-connect');
        channel.postMessage(payload);
        channel.close();
      }
    } catch (e) {}
    var isError = payload && payload.type === 'UNDONE_GITHUB_AUTH_ERROR';
    setTimeout(function() {
      window.close();
      setTimeout(function() {
        // Full-page mode: success returns to the app; errors stay readable with a back link.
        if (!window.closed && fallbackUrl) {
          window.location.href = fallbackUrl;
        }
      }, 400);
    }, isError ? 4000 : 800);
  }
`;

export interface GitHubAppCredentials {
  appId: string;
  clientId: string;
  clientSecret: string;
  privateKeyPem: string;
}

export interface GitHubUserIdentity {
  id: string;
  login: string;
}

export interface GitHubAppInstallation {
  id: string;
  appId: string;
  accountId: string;
  accountLogin: string;
  accountType: string;
}

const MAX_INSTALLATION_TOKEN_CACHE = 500;
const installationTokenCache = new Map<string, { token: string; expiresAt: number }>();

function setCachedInstallationToken(cacheKey: string, value: { token: string; expiresAt: number }): void {
  const now = Date.now();
  if (installationTokenCache.size >= MAX_INSTALLATION_TOKEN_CACHE) {
    for (const [k, v] of installationTokenCache) {
      if (v.expiresAt <= now) installationTokenCache.delete(k);
    }
  }
  while (installationTokenCache.size >= MAX_INSTALLATION_TOKEN_CACHE) {
    const oldest = installationTokenCache.keys().next().value;
    if (oldest === undefined) break;
    installationTokenCache.delete(oldest);
  }
  installationTokenCache.set(cacheKey, value);
}

export function invalidateInstallationToken(installationId?: string): void {
  if (installationId) {
    installationTokenCache.delete(installationId);
    const prefix = `${installationId}:`;
    for (const key of installationTokenCache.keys()) {
      if (key.startsWith(prefix)) installationTokenCache.delete(key);
    }
  } else {
    installationTokenCache.clear();
  }
}

export interface GitHubAppConfigHealth {
  ok: boolean;
  /** Names of missing or invalid settings. Never contains values. */
  missing: string[];
}

/** Reports which GitHub App settings are missing or invalid, without exposing any values (G9). */
export function getGitHubAppConfigHealth(): GitHubAppConfigHealth {
  const missing: string[] = [];
  for (const key of ['GITHUB_APP_ID', 'GITHUB_APP_CLIENT_ID', 'GITHUB_APP_CLIENT_SECRET'] as const) {
    if (!process.env[key]?.trim()) missing.push(key);
  }
  const hasKeySource = Boolean(
    process.env.GITHUB_APP_PRIVATE_KEY_BASE64 || process.env.GITHUB_APP_PRIVATE_KEY || process.env.GITHUB_APP_PRIVATE_KEY_PATH,
  );
  if (!hasKeySource) {
    missing.push('GITHUB_APP_PRIVATE_KEY_BASE64');
  } else if (!missing.includes('GITHUB_APP_ID') && !missing.includes('GITHUB_APP_CLIENT_ID') && !getGitHubAppCredentials()) {
    missing.push('GITHUB_APP_PRIVATE_KEY_BASE64 (invalid PEM)');
  }
  return { ok: missing.length === 0, missing };
}

/**
 * Loads GitHub App credentials from env vars. Returns null if not configured.
 */
export function getGitHubAppCredentials(): GitHubAppCredentials | null {
  const appId = process.env.GITHUB_APP_ID;
  const clientId = process.env.GITHUB_APP_CLIENT_ID;
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET;
  const keyPath = process.env.GITHUB_APP_PRIVATE_KEY_PATH;

  if (!appId || !clientId) return null;

  let privateKeyPem = '';

  // 1. Direct Base64 env var (gold standard for Vercel, Docker, CI - zero .pem file dependency)
  if (process.env.GITHUB_APP_PRIVATE_KEY_BASE64) {
    try {
      privateKeyPem = Buffer.from(
        process.env.GITHUB_APP_PRIVATE_KEY_BASE64.trim(),
        'base64',
      ).toString('utf8');
    } catch {
      // ignore decode error
    }
  }

  // 2. Direct PEM string env var with escaped or raw newlines
  if (!privateKeyPem && process.env.GITHUB_APP_PRIVATE_KEY) {
    privateKeyPem = process.env.GITHUB_APP_PRIVATE_KEY.replace(/\\n/g, '\n').trim();
  }

  // 3. Optional local file path fallback if explicitly configured and exists on disk
  if (!privateKeyPem && keyPath) {
    try {
      if (fs.existsSync(keyPath)) {
        privateKeyPem = fs.readFileSync(keyPath, 'utf8');
      }
    } catch {
      // ignore file error
    }
  }

  if (!privateKeyPem || !privateKeyPem.includes('BEGIN')) {
    console.error('[GitHubApp] GITHUB_APP_ID is set but no valid private key was found (expected a PEM containing "BEGIN"). Check GITHUB_APP_PRIVATE_KEY_BASE64.');
    return null;
  }

  return {
    appId,
    clientId,
    clientSecret: clientSecret || '',
    privateKeyPem,
  };
}

/**
 * Generates a signed RS256 JWT for authenticating as the GitHub App.
 * Valid for 10 minutes.
 */
export function generateAppJWT(credentials: GitHubAppCredentials): string {
  const now = Math.floor(Date.now() / 1000);

  const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    .toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({ iat: now - 60, exp: now + 10 * 60, iss: credentials.appId }),
  ).toString('base64url');

  const signing = `${headerB64}.${payloadB64}`;
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(signing)
    .sign(credentials.privateKeyPem, 'base64url');

  return `${signing}.${signature}`;
}

export function getAppOAuthRedirectUri(req: NextRequest, preferredPath?: string): string {
  if (process.env.GITHUB_APP_OAUTH_REDIRECT_URI) {
    return process.env.GITHUB_APP_OAUTH_REDIRECT_URI.trim();
  }
  const rawProto = req.headers.get('x-forwarded-proto');
  const candidateProto = rawProto ? rawProto.split(',')[0].trim().toLowerCase() : req.nextUrl.protocol.replace(':', '').toLowerCase();
  let proto = candidateProto === 'http' || candidateProto === 'https' ? candidateProto : 'https';
  const rawHost = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host;
  const host = rawHost ? rawHost.split(',')[0].trim() : 'localhost:3000';

  const isLocal =
    host === 'localhost' ||
    host.startsWith('localhost:') ||
    host === '127.0.0.1' ||
    host.startsWith('127.0.0.1:');
  if (process.env.NODE_ENV === 'production' && !isLocal) {
    proto = 'https';
  }

  const path = preferredPath || '/api/personal-workspace/github/app/oauth/callback';
  return `${proto}://${host}${path}`;
}

export function getAppOAuthAuthorizeUrl(
  state: string,
  redirectUri: string,
  clientId: string,
  codeChallenge?: string,
): string {
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  if (codeChallenge) {
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  return url.toString();
}

export function getInstallationUrl(state: string): string {
  const slug = (process.env.GITHUB_APP_SLUG || 'undone-notes').trim();
  return `https://github.com/apps/${encodeURIComponent(slug)}/installations/new?state=${encodeURIComponent(state)}`;
}

export function getManageInstallationUrl(
  installationId: string,
  accountLogin?: string,
  accountType?: string,
): string {
  if (accountType?.toLowerCase() === 'organization' && accountLogin) {
    return `https://github.com/organizations/${encodeURIComponent(accountLogin)}/settings/installations/${encodeURIComponent(installationId)}`;
  }
  return `https://github.com/settings/installations/${encodeURIComponent(installationId)}`;
}

export async function exchangeGitHubAppUserCode(
  code: string,
  redirectUri: string | undefined,
  credentials: GitHubAppCredentials,
  codeVerifier?: string,
): Promise<string | null> {
  if (!credentials.clientSecret) return null;

  async function requestToken(uri?: string): Promise<{ token?: string; error?: string }> {
    const payload: Record<string, string> = {
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      code,
    };
    if (codeVerifier) payload.code_verifier = codeVerifier;
    if (uri) {
      payload.redirect_uri = uri;
    }
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return { error: `http_${response.status}` };
    const data = (await response.json()) as { access_token?: string; error?: string };
    return { token: data.access_token, error: data.error };
  }

  try {
    const primary = await requestToken(redirectUri);
    if (primary.token) return primary.token;

    // Self-annealing: If redirect_uri was passed but GitHub returned redirect_uri_mismatch,
    // retry without redirect_uri (useful when user installed directly via GitHub App screen)
    if (primary.error === 'redirect_uri_mismatch' && redirectUri) {
      const fallback = await requestToken(undefined);
      if (fallback.token) return fallback.token;
    }

    return null;
  } catch {
    return null;
  }
}

export async function getGitHubUserIdentity(userToken: string): Promise<GitHubUserIdentity | null> {
  try {
    const { status, data } = await httpsRequest<{ id?: number; login?: string }>({
      hostname: 'api.github.com',
      path: '/user',
      method: 'GET',
      headers: {
        Authorization: `Bearer ${userToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'undone-personal-workspace',
      },
    });
    return status === 200 && data?.id && data.login
      ? { id: String(data.id), login: data.login }
      : null;
  } catch {
    return null;
  }
}

export async function getUserAppInstallations(
  userToken: string,
  appId: string,
): Promise<GitHubAppInstallation[] | null> {
  const installations: GitHubAppInstallation[] = [];
  for (let page = 1; page <= 10; page++) {
    try {
      const { status, data } = await httpsRequest<{
        installations?: Array<{
          id: number;
          app_id: number;
          account?: { id?: number; login?: string; type?: string };
        }>;
      }>({
        hostname: 'api.github.com',
        path: `/user/installations?per_page=100&page=${page}`,
        method: 'GET',
        headers: {
          Authorization: `Bearer ${userToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'undone-personal-workspace',
        },
      });
      if (status !== 200 || !Array.isArray(data?.installations)) return null;
      for (const installation of data.installations) {
        if (
          String(installation.app_id) === appId &&
          installation.account?.id && installation.account.login && installation.account.type
        ) {
          installations.push({
            id: String(installation.id),
            appId: String(installation.app_id),
            accountId: String(installation.account.id),
            accountLogin: installation.account.login,
            accountType: installation.account.type,
          });
        }
      }
      if (data.installations.length < 100) break;
    } catch {
      return null;
    }
  }
  return installations;
}

/** Transient GitHub failure (timeout, network, 5xx, rate limit). Callers should offer "retry", never "grant access". */
export class GitHubUnavailableError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'GitHubUnavailableError';
  }
}

const GITHUB_REQUEST_TIMEOUT_MS = 6000;

/**
 * Single GitHub HTTP helper for the connect flow. Every request is bounded by a timeout so
 * one slow call cannot consume the serverless budget. Only idempotent GETs are retried
 * (once, on network errors, 5xx and rate limits); POSTs such as token minting never are.
 */
async function httpsRequest<T>(
  options: { hostname: string; path: string; method: string; headers: Record<string, string> },
  postData?: string,
): Promise<{ status: number; data: T | null }> {
  const url = `https://${options.hostname}${options.path}`;
  const maxAttempts = options.method === 'GET' ? 2 : 1;
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, {
        method: options.method,
        headers: options.headers,
        body: postData,
        signal: AbortSignal.timeout(GITHUB_REQUEST_TIMEOUT_MS),
        cache: 'no-store',
      });
      const isRateLimited =
        response.status === 429 ||
        (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0');
      if ((response.status >= 500 || isRateLimited) && attempt < maxAttempts) {
        const retryAfter = Number(response.headers.get('retry-after'));
        await new Promise((r) => setTimeout(r, Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500, 2000)));
        continue;
      }
      if (response.status >= 500 || isRateLimited) {
        throw new GitHubUnavailableError(`GitHub responded ${response.status}`, response.status);
      }
      const text = await response.text();
      let data: T | null = null;
      try {
        data = text ? (JSON.parse(text) as T) : null;
      } catch {
        data = null;
      }
      return { status: response.status, data };
    } catch (err) {
      if (err instanceof GitHubUnavailableError) throw err;
      lastError = err;
      if (attempt >= maxAttempts) break;
    }
  }
  throw new GitHubUnavailableError(
    lastError instanceof Error ? `GitHub request failed: ${lastError.message}` : 'GitHub request failed',
  );
}

/**
 * Exchanges a GitHub App installation ID for an Installation Access Token.
 * It opens every repository the user selected; with `only`, that one alone. Always limit a token that leaves this server.
 */
export async function getInstallationToken(
  installationId: string,
  credentials: GitHubAppCredentials,
  forceRefresh = false,
  only?: { repoFullName: string; write: boolean },
): Promise<{ token: string; expiresAt: string } | null> {
  if (!/^\d+$/.test(installationId)) return null;
  const parts = only?.repoFullName.split('/');
  const repoName = parts && parts.length === 2 && parts[0] && parts[1] ? parts[1] : null;
  if (only && !repoName) return null;
  const cacheKey = only ? `${installationId}:${only.repoFullName}:${only.write ? 'write' : 'read'}` : installationId;
  const cached = installationTokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 5 * 60 * 1000) {
    return { token: cached.token, expiresAt: new Date(cached.expiresAt).toISOString() };
  }
  const jwt = generateAppJWT(credentials);

  try {
    const { status, data } = await httpsRequest<{ token?: string; expires_at?: string }>({
      hostname: 'api.github.com',
      path: `/app/installations/${encodeURIComponent(installationId)}/access_tokens`,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'undone-notes-app',
        ...(only && { 'Content-Type': 'application/json' }),
      },
    }, only && JSON.stringify({ repositories: [repoName], permissions: { contents: only.write ? 'write' : 'read' } }));

    if (status >= 200 && status < 300 && data?.token && data?.expires_at) {
      setCachedInstallationToken(cacheKey, {
        token: data.token,
        expiresAt: Date.parse(data.expires_at),
      });
      return { token: data.token, expiresAt: data.expires_at };
    }
  } catch (err) {
    console.warn('[GitHubApp] Failed to get installation token:', err);
  }

  return null;
}

export interface InstallationRepo {
  fullName: string;
  isPrivate: boolean;
  defaultBranch: string;
}

/**
 * Every repository of the installation that this person can write to themselves (paginated), asked with their own key: an
 * organisation's installation may hold more than its members are allowed to see.
 * Returns [] only when GitHub confirms there are none; throws GitHubUnavailableError on passing trouble.
 */
export async function getUserInstallationRepos(userToken: string, installationId: string): Promise<InstallationRepo[]> {
  const repos: InstallationRepo[] = [];
  for (let page = 1; page <= 20; page++) {
    const { status, data } = await httpsRequest<{
      repositories?: Array<{ full_name: string; private: boolean; default_branch: string; permissions?: { push?: boolean } }>;
    }>({
      hostname: 'api.github.com',
      path: `/user/installations/${encodeURIComponent(installationId)}/repositories?per_page=100&page=${page}`,
      method: 'GET',
      headers: {
        Authorization: `Bearer ${userToken}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'undone-notes-app',
      },
    });
    if (status < 200 || status >= 300 || !Array.isArray(data?.repositories)) {
      throw new GitHubUnavailableError(`Listing installation repositories failed (${status})`, status);
    }
    for (const r of data.repositories) {
      if (r.permissions?.push) repos.push({ fullName: r.full_name, isPrivate: r.private, defaultBranch: r.default_branch });
    }
    if (data.repositories.length < 100) break;
  }
  return repos;
}

/**
 * Lists installations of the GitHub App using the App JWT.
 * Useful for installation discovery when GITHUB_APP_CLIENT_SECRET is not configured.
 */
export async function listAppInstallations(
  credentials: GitHubAppCredentials,
): Promise<GitHubAppInstallation[]> {
  const jwt = generateAppJWT(credentials);
  const installations: GitHubAppInstallation[] = [];

  for (let page = 1; page <= 5; page++) {
    try {
      const { status, data } = await httpsRequest<
        Array<{
          id: number;
          app_id: number;
          account?: { id?: number; login?: string; type?: string };
          repository_selection?: string;
        }>
      >({
        hostname: 'api.github.com',
        path: `/app/installations?per_page=100&page=${page}`,
        method: 'GET',
        headers: {
          Authorization: `Bearer ${jwt}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'undone-notes-app',
        },
      });

      if (status >= 200 && status < 300 && Array.isArray(data)) {
        for (const item of data) {
          installations.push({
            id: String(item.id),
            appId: String(item.app_id || credentials.appId),
            accountId: String(item.account?.id || ''),
            accountLogin: item.account?.login || '',
            accountType: item.account?.type || 'User',
          });
        }
        if (data.length < 100) break;
      } else {
        break;
      }
    } catch (err) {
      console.warn('[GitHubApp] Failed to list app installations via JWT:', err);
      break;
    }
  }

  return installations;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function safeHttpsUrl(value: string): string {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' && parsed.hostname === 'github.com') return parsed.toString();
  } catch {
    // Fall through to safe fallback
  }
  return 'https://github.com/settings/installations';
}

export function createGitHubAppHtmlHeaders(nonce?: string): Record<string, string> {
  const scriptSrc = nonce ? `'nonce-${nonce}'` : "'none'";
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      `default-src 'none'; style-src 'unsafe-inline'; script-src ${scriptSrc}; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  };
}

export const GITHUB_APP_HTML_HEADERS: Record<string, string> = createGitHubAppHtmlHeaders();

export function githubAppHtmlResponse(render: (nonce: string) => string, status = 200): NextResponse {
  const nonce = crypto.randomBytes(16).toString('base64');
  return new NextResponse(render(nonce), {
    status,
    headers: createGitHubAppHtmlHeaders(nonce),
  });
}

export function renderAppSuccessHtml(data: {
  repoFullName: string;
  defaultBranch: string;
  installationId: string;
  isPrivate?: boolean;
}, nonce?: string): string {
  const safeRepo = escapeHtml(data.repoFullName);
  const payload = safeJsonForScript({
    type: 'UNDONE_GITHUB_AUTH_SUCCESS',
    repoFullName: data.repoFullName,
    defaultBranch: data.defaultBranch,
    isPrivate: Boolean(data.isPrivate ?? true),
  });

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>GitHub Connected - Undone</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #09090b; color: #f4f4f5; }
      .card { text-align: center; padding: 2.5rem 2rem; background: #18181b; border: 1px solid #27272a; border-radius: 1rem; max-width: 420px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5); }
      .icon-box { width: 56px; height: 56px; margin: 0 auto 1.25rem; border-radius: 50%; background: rgba(16,185,129,0.1); border: 1px solid rgba(16,185,129,0.3); display: flex; align-items: center; justify-content: center; color: #10b981; }
      h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 0.5rem; }
      p { font-size: 0.875rem; color: #a1a1aa; line-height: 1.5; margin: 0; }
      .repo-badge { display: inline-block; margin-top: 0.75rem; padding: 0.25rem 0.625rem; border-radius: 0.375rem; background: #27272a; color: #38bdf8; font-family: monospace; font-size: 0.8125rem; }
    </style>
  </head>
  <body>
    <div class="card" role="status">
      <div class="icon-box">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
      </div>
      <h1>Connected to GitHub!</h1>
      <p>Your personal workspace is now connected and synchronizing.</p>
      <div><span class="repo-badge">${safeRepo}</span></div>
      <p style="margin-top: 1rem; font-size: 0.75rem; color: #71717a;">This window will close automatically...</p>
    </div>
    <script${nonce ? ` nonce="${escapeHtml(nonce)}"` : ''}>
      (function() {
        var payload = ${payload};
        ${CONNECT_RESULT_NOTIFY_JS}
        notifyUndoneConnectResult(payload, '/notes?github_connected=true');
      })();
    </script>
  </body>
</html>`;
}

/** Asks which repository the notes go to. */
export function renderAppChooseRepoHtml(data: { choices: { installationId: string; fullName: string }[]; stateNonce: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Where should your notes go? - Undone</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #09090b; color: #f4f4f5; }
      .card { padding: 2rem; background: #18181b; border: 1px solid #27272a; border-radius: 1rem; width: min(400px, 86vw); }
      h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 0.5rem; }
      p { font-size: 0.875rem; color: #a1a1aa; line-height: 1.5; margin: 0 0 1rem; }
      .list { max-height: 45vh; overflow: auto; margin-bottom: 1.25rem; }
      label { display: flex; gap: 0.625rem; align-items: center; padding: 0.625rem 0.75rem; border-radius: 0.5rem; font-size: 0.875rem; cursor: pointer; overflow-wrap: anywhere; }
      label:hover, label:has(:checked) { background: #27272a; }
      button { width: 100%; padding: 0.7rem; border: 0; border-radius: 999px; background: #f4f4f5; color: #09090b; font-size: 0.875rem; font-weight: 600; cursor: pointer; }
    </style>
  </head>
  <body>
    <form class="card" method="post" action="/api/personal-workspace/github/app/choose">
      <h1>Where should your notes go?</h1>
      <p>Pick a private repository. Anybody who can open it on GitHub can read your notes.</p>
      <input type="hidden" name="state" value="${escapeHtml(data.stateNonce)}" />
      <div class="list">
        ${data.choices.map(({ installationId, fullName }) => `<label><input type="radio" name="repo" required value="${escapeHtml(installationId)}/${escapeHtml(fullName)}" />${escapeHtml(fullName)}</label>`).join('\n        ')}
      </div>
      <button type="submit">Keep my notes here</button>
    </form>
  </body>
</html>`;
}

export function renderAppErrorHtml(error: string, description?: string, nonce?: string): string {
  const cleanError = String(error || 'github_error').slice(0, 120);
  const cleanDesc = String(description || 'GitHub App installation failed.').slice(0, 400);
  const payload = safeJsonForScript({
    type: 'UNDONE_GITHUB_AUTH_ERROR',
    error: cleanError,
    description: cleanDesc,
  });

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>GitHub Connection Failed - Undone</title>
    <style>
      body { font-family: -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #09090b; color: #f4f4f5; }
      .card { text-align: center; padding: 2.5rem 2rem; background: #18181b; border: 1px solid #27272a; border-radius: 1rem; max-width: 420px; }
      h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 0.5rem; }
      p { font-size: 0.875rem; color: #a1a1aa; line-height: 1.5; margin: 0; }
    </style>
  </head>
  <body>
    <div class="card" role="alert">
      <h1>Connection Failed</h1>
      <p>${escapeHtml(cleanDesc)}</p>
      <p style="margin-top:1rem;font-size:0.75rem;color:#71717a">Error: ${escapeHtml(cleanError)}</p>
      <p style="margin-top:1.25rem"><a href="/notes" style="color:#a78bfa">Back to notes</a></p>
    </div>
    <script${nonce ? ` nonce="${escapeHtml(nonce)}"` : ''}>
      (function() {
        var payload = ${payload};
        ${CONNECT_RESULT_NOTIFY_JS}
        notifyUndoneConnectResult(payload, null);
      })();
    </script>
  </body>
</html>`;
}

export function renderAppExistingInstallationAccessHtml(data: {
  installationId: string;
  accountLogin: string;
  accountType?: string;
  manageUrl: string;
  stateNonce: string;
  notice?: string;
}, nonce?: string): string {
  const safeLogin = escapeHtml(data.accountLogin);
  const safeManageUrl = escapeHtml(safeHttpsUrl(data.manageUrl));
  const safeNotice = escapeHtml(data.notice || '');
  const resumeQuery = `resume_installation_id=${encodeURIComponent(data.installationId)}&state=${encodeURIComponent(data.stateNonce)}`;
  const resumeUrlJson = safeJsonForScript(`/api/personal-workspace/github/app/callback?${resumeQuery}&format=json`);
  const resumeUrlHtml = safeJsonForScript(`/api/personal-workspace/github/app/callback?${resumeQuery}`);

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Grant Repository Access - Undone</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #09090b; color: #f4f4f5; }
      .card { text-align: center; padding: 2.25rem 2rem; background: #18181b; border: 1px solid #27272a; border-radius: 1rem; max-width: 440px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.5); }
      .icon-box { width: 56px; height: 56px; margin: 0 auto 1.25rem; border-radius: 50%; background: rgba(59,130,246,0.1); border: 1px solid rgba(59,130,246,0.3); display: flex; align-items: center; justify-content: center; color: #60a5fa; }
      h1 { font-size: 1.25rem; font-weight: 600; margin: 0 0 0.5rem; }
      p { font-size: 0.875rem; color: #a1a1aa; line-height: 1.5; margin: 0 0 1rem; }
      .account-badge { display: inline-block; padding: 0.2rem 0.6rem; border-radius: 0.375rem; background: #27272a; color: #38bdf8; font-family: monospace; font-size: 0.8125rem; margin-bottom: 1rem; }
      .steps { text-align: left; background: #121214; border: 1px solid #27272a; border-radius: 0.5rem; padding: 0.875rem 1rem; margin-bottom: 1.5rem; font-size: 0.8125rem; color: #d4d4d8; line-height: 1.6; }
      .steps ol { margin: 0; padding-left: 1.25rem; }
      .btn-container { display: flex; flex-direction: column; gap: 0.75rem; }
      .btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.625rem 1.25rem; border-radius: 0.5rem; font-size: 0.875rem; font-weight: 500; cursor: pointer; text-decoration: none; transition: background 0.15s, border-color 0.15s; }
      .btn-github { background: #27272a; color: #f4f4f5; border: 1px solid #3f3f46; }
      .btn-github:hover { background: #3f3f46; }
      .btn-primary { background: #2563eb; color: #ffffff; border: 1px solid #1d4ed8; }
      .btn-primary:hover { background: #1d4ed8; }
      .status-msg { margin-top: 1rem; font-size: 0.8125rem; min-height: 1.25rem; }
    </style>
  </head>
  <body>
    <div class="card" role="region">
      <div class="icon-box">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
      </div>
      <h1>Existing Installation Detected</h1>
      <div><span class="account-badge">@${safeLogin}</span></div>
      <p>The Undone App is already installed, but it can't open a private repository of yours yet.</p>
      
      <div class="steps">
        <ol>
          <li>Open GitHub settings and select a private repository for your notes.</li>
          <li>Click <b>Save</b> on GitHub, then return here.</li>
        </ol>
      </div>

      <div class="btn-container">
        <a href="${safeManageUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-github">
          Configure Repository Access on GitHub &rarr;
        </a>
        <button id="resume-btn" type="button" class="btn btn-primary">
          I've Updated Access — Resume Connection
        </button>
      </div>

      <div id="status-msg" class="status-msg">${safeNotice}</div>
    </div>

    <script${nonce ? ` nonce="${escapeHtml(nonce)}"` : ''}>
      var isChecking = false;
      var resumeUrlJson = ${resumeUrlJson};
      var resumeUrlHtml = ${resumeUrlHtml};
      function checkAccess() {
        if (isChecking) return;
        isChecking = true;
        var btn = document.getElementById('resume-btn');
        var statusMsg = document.getElementById('status-msg');
        if (btn) btn.innerText = 'Checking repository access...';
        if (statusMsg) {
          statusMsg.style.color = '#a1a1aa';
          statusMsg.innerText = 'Checking permissions...';
        }

        fetch(resumeUrlJson, {
          headers: { Accept: 'application/json' }
        })
        .then(function(res) { return res.json(); })
        .then(function(data) {
          isChecking = false;
          if (data && data.success) {
            window.location.href = resumeUrlHtml;
          } else {
            if (btn) btn.innerText = "I've Updated Access — Resume Connection";
            if (statusMsg) {
              statusMsg.style.color = '#f59e0b';
              statusMsg.innerText = (data && data.message) || 'No repositories found yet. Make sure you selected a repository and saved on GitHub.';
            }
          }
        })
        .catch(function() {
          isChecking = false;
          if (btn) btn.innerText = "I've Updated Access — Resume Connection";
          if (statusMsg) {
            statusMsg.style.color = '#ef4444';
            statusMsg.innerText = 'Connection check failed. Please try again.';
          }
        });
      }

      var resumeBtn = document.getElementById('resume-btn');
      if (resumeBtn) resumeBtn.addEventListener('click', checkAccess);
      window.addEventListener('focus', function() {
        setTimeout(checkAccess, 1000);
      });
    </script>
  </body>
</html>`;
}
