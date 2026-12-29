import 'server-only';
import { createHash } from 'node:crypto';
import { prisma } from '@/src/server/infrastructure/db/postgres/client';
import { resolveEntitlementsForUserId, type ResolvedEntitlements } from '@/src/server/infrastructure/entitlements/resolver';

export const DEFAULT_MCP_SCOPES = ['notes:read', 'notes:write', 'cohorts:read', 'cohorts:write'] as const;
export type McpScope = (typeof DEFAULT_MCP_SCOPES)[number];

export class McpAuthError extends Error {
  constructor(message: string, readonly status = 403, readonly code = 'MCP_FORBIDDEN') {
    super(message);
    this.name = 'McpAuthError';
  }
}

export function hashMcpKey(rawKey: string): string {
  return createHash('sha256').update(rawKey.trim(), 'utf8').digest('hex');
}

export function hasMcpScope(scopes: readonly string[], required?: McpScope): boolean {
  if (!required) return true;
  if (scopes.includes(required)) return true;
  // Keys made for live cohorts say exactly what they open.
  if (scopes.some((scope) => scope.startsWith('live:'))) return false;
  // Legacy keys minted before Cohort MCP only stored notes:read / notes:write; honor matching read/write capability.
  if (required === 'cohorts:read' && (scopes.includes('notes:read') || scopes.includes('notes:write'))) return true;
  if (required === 'cohorts:write' && scopes.includes('notes:write')) return true;
  return false;
}

export interface AuthenticatedMcpContext {
  keyId: string;
  /** What its owner called it. */
  keyName: string;
  userId: string;
  scopes: string[];
  entitlements: ResolvedEntitlements;
}

export async function authenticateMcpBearer(
  authHeader: string | null,
  requiredScope?: McpScope,
): Promise<AuthenticatedMcpContext> {
  const raw = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!raw.startsWith('undone_mcp_')) {
    throw new McpAuthError('Invalid or missing MCP Bearer key.', 401, 'UNAUTHORIZED');
  }
  const key = await prisma.mcpApiKey.findUnique({
    where: { keyHash: hashMcpKey(raw) },
    select: { id: true, name: true, userId: true, scopes: true, revokedAt: true },
  });
  if (!key || key.revokedAt) {
    throw new McpAuthError('MCP key has been revoked or does not exist.', 401, 'UNAUTHORIZED');
  }
  const scopes = Array.isArray(key.scopes) && key.scopes.length > 0 ? key.scopes : [...DEFAULT_MCP_SCOPES];
  if (!hasMcpScope(scopes, requiredScope)) {
    throw new McpAuthError(`MCP key is missing required scope: ${requiredScope}.`, 403, 'INSUFFICIENT_SCOPE');
  }
  const ent = await resolveEntitlementsForUserId(key.userId);
  if (!ent.limits.mcpCloudAllowed) {
    throw new McpAuthError('Active Pro or Elite plan required for cloud MCP.', 403, 'UPGRADE_REQUIRED');
  }
  await prisma.mcpApiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return { keyId: key.id, keyName: key.name, userId: key.userId, scopes, entitlements: ent };
}
