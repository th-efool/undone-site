import 'server-only';
import { randomBytes } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { resolveEntitlementsForUserId } from '@/src/server/infrastructure/entitlements/resolver';
import { getGitHubAppCredentials, getInstallationToken } from '@/src/app/api/personal-workspace/github/app/config';
import { PUBLIC_REPO_MESSAGE } from '@/src/app/api/personal-workspace/github/vault';
import { countTry } from '@/src/server/infrastructure/rateLimit';
import {
  authenticateMcpBearer,
  DEFAULT_MCP_SCOPES,
  hasMcpScope,
  hashMcpKey,
  McpAuthError,
} from '@/src/server/infrastructure/mcp/mcpAuth';

import { accessOf, keyScopes, type KeyAccess } from '@/src/modules/cohort/shared/manage';

export { authenticateMcpBearer, hashMcpKey, McpAuthError };

export async function listMcpKeys(userId: string) {
  const ent = await resolveEntitlementsForUserId(userId);
  const keys = await prisma.mcpApiKey.findMany({
    where: { userId, revokedAt: null },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, keyPrefix: true, scopes: true, lastUsedAt: true, createdAt: true },
  });
  return {
    allowed: ent.limits.mcpCloudAllowed,
    hostedHttpAllowed: ent.limits.mcpHostedHttpAllowed,
    maxKeys: ent.limits.mcpMaxKeys,
    effectiveTier: ent.effectiveTier,
    keys: keys.map((k) => ({
      ...k,
      /** What it opens on live cohorts. Null: nothing. */
      live: accessOf(k.scopes),
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      createdAt: k.createdAt.toISOString(),
    })),
  };
}

/** `live`: a key for running live cohorts instead of one for notes. It opens no notes and no repository. */
export async function createMcpKey(userId: string, name: string, live?: KeyAccess) {
  const ent = await resolveEntitlementsForUserId(userId);
  if (!ent.limits.mcpCloudAllowed || ent.limits.mcpMaxKeys <= 0) {
    throw new McpAuthError('Upgrade to Pro, Pro+, Elite, or Elite+ to create cloud Notes MCP keys.', 403, 'UPGRADE_REQUIRED');
  }
  const activeCount = await prisma.mcpApiKey.count({ where: { userId, revokedAt: null } });
  if (activeCount >= ent.limits.mcpMaxKeys) {
    throw new McpAuthError(`Your ${ent.limits.label} plan allows up to ${ent.limits.mcpMaxKeys} active MCP keys.`, 409, 'TIER_QUOTA_EXCEEDED');
  }
  const rawSecret = `undone_mcp_${randomBytes(24).toString('base64url')}`;
  const keyPrefix = rawSecret.slice(0, 18);
  const row = await prisma.mcpApiKey.create({
    data: {
      userId,
      name: name.trim().slice(0, 60) || 'Local Agent',
      keyPrefix,
      keyHash: hashMcpKey(rawSecret),
      scopes: live ? keyScopes(live) : [...DEFAULT_MCP_SCOPES],
    },
  });
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    secret: rawSecret,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function revokeMcpKey(userId: string, keyId: string) {
  const res = await prisma.mcpApiKey.updateMany({
    where: { id: keyId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (res.count === 0) throw new McpAuthError('MCP key not found.', 404, 'NOT_FOUND');
  return { ok: true };
}

/** Leave to work on the one notes repository for up to an hour. Only to read it, unless the key may write notes. */
export async function issueMcpGitHubLease(authHeader: string | null) {
  const auth = await authenticateMcpBearer(authHeader, 'notes:read');
  if (!(await countTry('mcp-lease', auth.userId, auth.entitlements.limits.mcpLeasesPerHour, 60))) {
    throw new McpAuthError('Hourly MCP lease limit reached.', 429, 'TIER_QUOTA_EXCEEDED');
  }
  return leaseForMcp(auth);
}

/** The same for the hosted server, which counts its calls itself. */
export async function leaseForMcp({ userId, scopes }: { userId: string; scopes: string[] }) {
  const conn = await prisma.personalWorkspaceGitHubConnection.findUnique({ where: { userId } });
  if (!conn || conn.disconnectedAt) {
    throw new McpAuthError('Connect your private GitHub repository in /notes before using cloud MCP.', 400, 'GITHUB_NOT_CONNECTED');
  }
  if (!conn.isPrivate) throw new McpAuthError(PUBLIC_REPO_MESSAGE, 403, 'GITHUB_REPO_PUBLIC');
  const creds = getGitHubAppCredentials();
  if (!creds) {
    throw new McpAuthError('GitHub App credentials are not configured on this server.', 503, 'GITHUB_UNAVAILABLE');
  }
  const minted = await getInstallationToken(conn.installationId, creds, false, { repoFullName: conn.repoFullName, write: hasMcpScope(scopes, 'notes:write') });
  if (!minted) {
    throw new McpAuthError('Could not mint GitHub installation token.', 503, 'GITHUB_UNAVAILABLE');
  }
  return {
    token: minted.token,
    repoFullName: conn.repoFullName,
    defaultBranch: conn.defaultBranch,
    workspaceId: userId,
    expiresAt: minted.expiresAt,
  };
}
