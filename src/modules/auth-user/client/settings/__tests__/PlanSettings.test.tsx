// @vitest-environment jsdom
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { TIER_LIMITS } from '@/src/shared/entitlements';

import { mcpSetup } from '../mcpSetup';
import { PlanSettings } from '../PlanSettings';

describe('PlanSettings', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/billing/status')) {
          return new Response(
            JSON.stringify({
              guest: false,
              ownTier: 'FREE',
              inheritedFromFamilyTier: 'PRO',
              effectiveTier: 'PRO',
              limits: TIER_LIMITS.PRO,
              subscriptionStatus: 'INACTIVE',
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
              isFamilyOwner: false,
              stripeConfigured: false,
            }),
          );
        }
        if (url.includes('/api/family')) {
          return new Response(
            JSON.stringify({
              hasFamily: true,
              isOwner: false,
              canManage: false,
              ownTier: 'FREE',
              effectiveTier: 'PRO',
              family: { id: 'fam_1', name: 'Test Family', maxSeats: 6, usedSeats: 2, owner: { id: 'u1', name: 'Owner', email: 'o@u.dev' }, members: [], invites: [] },
            }),
          );
        }
        return new Response(
          JSON.stringify({ allowed: true, hostedHttpAllowed: false, maxKeys: 3, effectiveTier: 'PRO', keys: [] }),
        );
      }),
    );
  });

  it('renders inherited family tier badge and plan catalog cards', async () => {
    render(<PlanSettings part="plans" onPart={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/through your family/).textContent).toBe('You’re on Pro, through your family.');
    });
    expect(screen.getByText('Pro+ Family')).toBeTruthy();
    expect(screen.getByText('Elite+ Family')).toBeTruthy();
  });

  it('shows how to connect an AI tool, for the site it is on', () => {
    // Claude Code reads a name right after --env as another variable.
    expect(mcpSetup('code', 'https://www.undone.one', 'k').text).toBe('claude mcp add --env UNDONE_MCP_KEY=k --scope user undone -- npx -y https://www.undone.one/mcp/undone-mcp.tgz');
    expect(JSON.parse(mcpSetup('desktop', 'http://localhost:3000', 'k').text).mcpServers.undone).toEqual({ command: 'npx', args: ['-y', 'http://localhost:3000/mcp/undone-mcp.tgz', '--url', 'http://localhost:3000'], env: { UNDONE_MCP_KEY: 'k' } });
    expect(mcpSetup('codex', 'https://www.undone.one', 'k').text).toBe('codex mcp add undone --env UNDONE_MCP_KEY=k -- npx -y https://www.undone.one/mcp/undone-mcp.tgz');
    expect(JSON.parse(mcpSetup('vscode', 'https://www.undone.one', 'k').text).servers.undone.command).toBe('npx');
    expect(mcpSetup('folder', 'https://www.undone.one', 'k').text).not.toContain('"k"');
  });
});
