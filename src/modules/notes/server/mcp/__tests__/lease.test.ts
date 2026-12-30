import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { connection, token, count } = vi.hoisted(() => ({ connection: vi.fn(), token: vi.fn(), count: vi.fn() }));
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: { personalWorkspaceGitHubConnection: { findUnique: connection } } }));
vi.mock('@/src/app/api/personal-workspace/github/app/config', () => ({ getGitHubAppCredentials: () => ({}), getInstallationToken: token }));
vi.mock('@/src/app/api/personal-workspace/github/vault', () => ({ PUBLIC_REPO_MESSAGE: 'public' }));
vi.mock('@/src/server/infrastructure/entitlements/resolver', () => ({ resolveEntitlementsForUserId: vi.fn() }));
vi.mock('@/src/server/infrastructure/rateLimit', () => ({ countTry: count }));

import { leaseForMcp } from '../mcpKeys.service';

describe('leave to work on the notes repository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connection.mockResolvedValue({ installationId: '7', repoFullName: 'me/notes', defaultBranch: 'main', isPrivate: true, disconnectedAt: null });
    token.mockResolvedValue({ token: 't', expiresAt: '2027-01-01T00:00:00Z' });
  });

  it('opens that one repository, and only to read without the right to write', async () => {
    await leaseForMcp({ userId: 'u', scopes: ['notes:read'] });
    expect(token.mock.calls[0]![3]).toEqual({ repoFullName: 'me/notes', write: false });
    await leaseForMcp({ userId: 'u', scopes: ['notes:read', 'notes:write'] });
    expect(token.mock.calls[1]![3]).toEqual({ repoFullName: 'me/notes', write: true });
    // Hosted calls are counted by their own route.
    expect(count).not.toHaveBeenCalled();
  });

  it('is refused for a public repository', async () => {
    connection.mockResolvedValue({ isPrivate: false, disconnectedAt: null });
    await expect(leaseForMcp({ userId: 'u', scopes: ['notes:read'] })).rejects.toThrow('public');
    expect(token).not.toHaveBeenCalled();
  });
});
