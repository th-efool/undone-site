import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  CLOUD_PROVIDER_REGISTRY,
  classifyCloudError,
  describeCloudConnectError,
  getProviderBySlug,
  type CloudProviderId,
  type CloudProviderMeta,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import {
  decryptToken,
  deriveWorkspaceKey,
  encryptToken,
} from '@/src/server/infrastructure/github/personal-workspace/crypto';

export const CLOUD_CONNECT_CHANNEL_NAME = 'undone-cloud-connect';
const STATE_COOKIE_PREFIX = 'undone_cloud_state_';
const VAULT_COOKIE_PREFIX = 'undone_cloud_vault_';

export interface CloudVaultPayload {
  provider: CloudProviderId;
  encryptedRefreshToken?: string;
  encryptedAccessToken?: string;
  expiresAt?: string;
  accountLabel?: string;
  accountEmail?: string;
  connectedAt: string;
}

export interface OAuthProviderConfig {
  meta: CloudProviderMeta;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  revokeUrl?: string;
  scopes: string[];
  extraAuthParams?: Record<string, string>;
  tokenAuthMode: 'body' | 'basic';
}

function readEnv(name: string): string {
  return (process.env[name] || '').trim();
}

export function getOAuthProviderConfig(slug: string): OAuthProviderConfig | null {
  const meta = getProviderBySlug(slug);
  if (!meta || !meta.requiresOAuth) return null;

  switch (meta.id) {
    case 'google_drive': {
      const clientId = readEnv('GOOGLE_DRIVE_CLIENT_ID') || readEnv('AUTH_GOOGLE_ID');
      const clientSecret = readEnv('GOOGLE_DRIVE_CLIENT_SECRET') || readEnv('AUTH_GOOGLE_SECRET');
      return {
        meta,
        clientId,
        clientSecret,
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        revokeUrl: 'https://oauth2.googleapis.com/revoke',
        scopes: ['https://www.googleapis.com/auth/drive.file', 'openid', 'email'],
        extraAuthParams: {
          access_type: 'offline',
          prompt: 'consent',
          include_granted_scopes: 'true',
        },
        tokenAuthMode: 'body',
      };
    }
    case 'onedrive': {
      const clientId = readEnv('ONEDRIVE_CLIENT_ID') || readEnv('AUTH_MICROSOFT_ENTRA_ID_ID');
      const clientSecret = readEnv('ONEDRIVE_CLIENT_SECRET') || readEnv('AUTH_MICROSOFT_ENTRA_ID_SECRET');
      return {
        meta,
        clientId,
        clientSecret,
        authorizeUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
        tokenUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
        scopes: ['Files.ReadWrite.AppFolder', 'offline_access', 'User.Read'],
        extraAuthParams: { prompt: 'select_account' },
        tokenAuthMode: 'body',
      };
    }
    case 'dropbox': {
      const clientId = readEnv('DROPBOX_CLIENT_ID');
      const clientSecret = readEnv('DROPBOX_CLIENT_SECRET');
      return {
        meta,
        clientId,
        clientSecret,
        authorizeUrl: 'https://www.dropbox.com/oauth2/authorize',
        tokenUrl: 'https://api.dropboxapi.com/oauth2/token',
        revokeUrl: 'https://api.dropboxapi.com/2/auth/token/revoke',
        scopes: ['files.content.read', 'files.content.write', 'account_info.read'],
        extraAuthParams: { token_access_type: 'offline' },
        tokenAuthMode: 'basic',
      };
    }
    case 'box': {
      const clientId = readEnv('BOX_CLIENT_ID');
      const clientSecret = readEnv('BOX_CLIENT_SECRET');
      return {
        meta,
        clientId,
        clientSecret,
        authorizeUrl: 'https://account.box.com/api/oauth2/authorize',
        tokenUrl: 'https://api.box.com/oauth2/token',
        revokeUrl: 'https://api.box.com/oauth2/revoke',
        scopes: [],
        tokenAuthMode: 'body',
      };
    }
    default:
      return null;
  }
}

export function isProviderConfigured(config: OAuthProviderConfig | null): boolean {
  return Boolean(config && config.clientId && config.clientSecret);
}

export function getRequestOrigin(req: NextRequest): string {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto =
    req.headers.get('x-forwarded-proto') ||
    (host?.startsWith('localhost') || host?.startsWith('127.0.0.1') ? 'http' : 'https');
  if (host) return `${proto}://${host}`;
  return new URL(req.url).origin;
}

export function getCloudRedirectUri(req: NextRequest, slug: string): string {
  return `${getRequestOrigin(req)}/api/personal-workspace/cloud/${slug}/callback`;
}

export function getCloudCookieOptions(maxAge = 60 * 60 * 24 * 365) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV !== 'development',
    sameSite: 'lax' as const,
    path: '/api/personal-workspace/cloud',
    maxAge,
  };
}

export function getVaultCookieName(slug: string): string {
  return `${VAULT_COOKIE_PREFIX}${slug.replace(/-/g, '_')}`;
}

export function getStateCookieName(slug: string): string {
  return `${STATE_COOKIE_PREFIX}${slug.replace(/-/g, '_')}`;
}

/** HMAC-signed CSRF state bound to the signed-in userId. */
export function createSignedOAuthState(userId: string, slug: string): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const ts = Date.now().toString(36);
  const payload = `${slug}.${ts}.${nonce}`;
  const sig = crypto
    .createHmac('sha256', deriveWorkspaceKey(userId))
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedOAuthState(
  userId: string,
  slug: string,
  incoming: string | null,
  cookieState: string | undefined,
): boolean {
  if (!incoming || !cookieState || incoming !== cookieState) return false;
  const parts = incoming.split('.');
  if (parts.length !== 4 || parts[0] !== slug) return false;
  const [s, ts, nonce, sig] = parts;
  const createdMs = parseInt(ts, 36);
  if (!Number.isFinite(createdMs) || Date.now() - createdMs > 15 * 60 * 1000) return false;
  const expected = crypto
    .createHmac('sha256', deriveWorkspaceKey(userId))
    .update(`${s}.${ts}.${nonce}`)
    .digest('base64url');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

export async function readCloudVault(
  req: NextRequest,
  userId: string,
  slug: string,
): Promise<CloudVaultPayload | null> {
  const raw = req.cookies.get(getVaultCookieName(slug))?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw.startsWith('%7') ? decodeURIComponent(raw) : raw) as CloudVaultPayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.provider) return null;
    // Smoke-verify decryption matches this userId (prevents cross-account cookie reuse)
    if (parsed.encryptedRefreshToken) {
      await decryptToken(parsed.encryptedRefreshToken, userId);
    } else if (parsed.encryptedAccessToken) {
      await decryptToken(parsed.encryptedAccessToken, userId);
    } else {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function writeCloudVault(
  res: NextResponse,
  userId: string,
  slug: string,
  data: {
    provider: CloudProviderId;
    refreshToken?: string;
    accessToken?: string;
    expiresInSeconds?: number;
    accountLabel?: string;
    accountEmail?: string;
    existingRefreshTokenEncrypted?: string;
  },
): Promise<void> {
  const encryptedRefreshToken = data.refreshToken
    ? await encryptToken(data.refreshToken, userId)
    : data.existingRefreshTokenEncrypted;
  const encryptedAccessToken = data.accessToken
    ? await encryptToken(data.accessToken, userId)
    : undefined;
  const expiresAt = data.expiresInSeconds
    ? new Date(Date.now() + data.expiresInSeconds * 1000).toISOString()
    : undefined;

  const payload: CloudVaultPayload = {
    provider: data.provider,
    ...(encryptedRefreshToken && { encryptedRefreshToken }),
    ...(encryptedAccessToken && { encryptedAccessToken }),
    ...(expiresAt && { expiresAt }),
    ...(data.accountLabel && { accountLabel: data.accountLabel }),
    ...(data.accountEmail && { accountEmail: data.accountEmail }),
    connectedAt: new Date().toISOString(),
  };

  res.cookies.set(getVaultCookieName(slug), JSON.stringify(payload), getCloudCookieOptions());
}

export function clearCloudVault(res: NextResponse, slug: string): void {
  res.cookies.set(getVaultCookieName(slug), '', getCloudCookieOptions(0));
}

export interface TokenExchangeResult {
  ok: boolean;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  errorCode?: string;
  errorMessage?: string;
  status?: number;
}

export async function exchangeOAuthToken(
  config: OAuthProviderConfig,
  params: Record<string, string>,
  fetchImpl: typeof fetch = fetch,
): Promise<TokenExchangeResult> {
  const body = new URLSearchParams(params);
  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  };
  if (config.tokenAuthMode === 'basic') {
    const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
    headers.Authorization = `Basic ${basic}`;
  } else {
    body.set('client_id', config.clientId);
    body.set('client_secret', config.clientSecret);
  }

  let res: Response;
  try {
    res = await fetchImpl(config.tokenUrl, { method: 'POST', headers, body: body.toString() });
  } catch (err) {
    return {
      ok: false,
      errorCode: 'provider_unavailable',
      errorMessage: err instanceof Error ? err.message : 'Network error contacting OAuth provider',
      status: 503,
    };
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof json.access_token !== 'string') {
    const rawCode = String(json.error || json.error_description || '');
    const rawMessage = String(json.error_description || json.error || `HTTP ${res.status}`);
    const classified = classifyCloudError({
      provider: config.meta.id,
      status: res.status,
      rawCode,
      rawMessage,
    });
    return {
      ok: false,
      errorCode: classified.code === 'unknown' ? 'token_exchange_failed' : classified.code,
      errorMessage: classified.message,
      status: res.status,
    };
  }

  return {
    ok: true,
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : undefined,
    expiresIn: typeof json.expires_in === 'number' ? json.expires_in : 3600,
    status: res.status,
  };
}

/** Best-effort lookup of the connected user email/label for clear UI display. */
export async function fetchProviderAccountInfo(
  provider: CloudProviderId,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ label?: string; email?: string }> {
  try {
    if (provider === 'google_drive') {
      const res = await fetchImpl(
        'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!res.ok) return {};
      const data = (await res.json()) as { user?: { displayName?: string; emailAddress?: string } };
      return {
        label: data.user?.emailAddress || data.user?.displayName,
        email: data.user?.emailAddress,
      };
    }
    if (provider === 'onedrive') {
      const res = await fetchImpl('https://graph.microsoft.com/v1.0/me?$select=displayName,userPrincipalName,mail', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return {};
      const data = (await res.json()) as { displayName?: string; userPrincipalName?: string; mail?: string };
      const email = data.mail || data.userPrincipalName;
      return { label: email || data.displayName, email };
    }
    if (provider === 'dropbox') {
      const res = await fetchImpl('https://api.dropboxapi.com/2/users/get_current_account', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return {};
      const data = (await res.json()) as { email?: string; name?: { display_name?: string } };
      return { label: data.email || data.name?.display_name, email: data.email };
    }
    if (provider === 'box') {
      const res = await fetchImpl('https://api.box.com/2.0/users/me?fields=name,login', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return {};
      const data = (await res.json()) as { login?: string; name?: string };
      return { label: data.login || data.name, email: data.login };
    }
  } catch {
    // Non-fatal metadata lookup
  }
  return {};
}

export async function revokeProviderToken(
  config: OAuthProviderConfig,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (!config.revokeUrl) return;
  try {
    if (config.meta.id === 'google_drive') {
      await fetchImpl(`${config.revokeUrl}?token=${encodeURIComponent(token)}`, { method: 'POST' });
    } else if (config.meta.id === 'dropbox') {
      await fetchImpl(config.revokeUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } else if (config.meta.id === 'box') {
      const body = new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        token,
      });
      await fetchImpl(config.revokeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    }
  } catch {
    // Best-effort revocation; cookie is cleared regardless.
  }
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderCloudPopupResultHtml(
  payload:
    | {
        type: 'UNDONE_CLOUD_AUTH_SUCCESS';
        provider: CloudProviderId;
        slug: string;
        accountLabel?: string;
      }
    | {
        type: 'UNDONE_CLOUD_AUTH_ERROR';
        provider?: CloudProviderId;
        slug?: string;
        error: string;
        message: string;
      },
): NextResponse {
  const isOk = payload.type === 'UNDONE_CLOUD_AUTH_SUCCESS';
  const title = isOk ? 'Connected' : 'Could not connect';
  const providerName = payload.provider ? CLOUD_PROVIDER_REGISTRY[payload.provider]?.name ?? 'Cloud storage' : 'Cloud storage';
  const message = isOk
    ? `${providerName}${payload.accountLabel ? ` (${payload.accountLabel})` : ''} is now linked to your Undone notes.`
    : payload.message || describeCloudConnectError(payload.error, providerName);
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — Undone</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
           background:#0a0c10; color:#eceae4; font-family:system-ui,-apple-system,sans-serif; padding:24px; }
    .card { max-width:420px; width:100%; background:#14171f; border:1px solid rgba(255,255,255,.1);
            border-radius:20px; padding:28px; text-align:center; }
    h1 { margin:0 0 10px; font-size:20px; }
    p { margin:0 0 20px; font-size:14px; line-height:1.5; color:#b8b4aa; }
    a, button { display:inline-flex; align-items:center; justify-content:center; height:40px; padding:0 18px;
                border-radius:999px; border:0; background:#eceae4; color:#0a0c10; font-weight:600;
                font-size:13px; text-decoration:none; cursor:pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
    <a href="/notes">Return to Notes</a>
  </div>
  <script>
    (function() {
      var msg = ${safeJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(msg, window.location.origin);
        }
      } catch (e) {}
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          var ch = new BroadcastChannel(${JSON.stringify(CLOUD_CONNECT_CHANNEL_NAME)});
          ch.postMessage(msg);
          ch.close();
        }
      } catch (e) {}
      if (window.opener) {
        setTimeout(function() { window.close(); }, ${isOk ? 450 : 2500});
      }
    })();
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    status: isOk ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
