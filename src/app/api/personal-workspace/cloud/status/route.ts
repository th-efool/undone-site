import { NextRequest, NextResponse } from 'next/server';
import { OAUTH_CLOUD_PROVIDER_SLUGS } from '@/src/modules/notes/shared/personal-workspace/cloudProviders';
import { resolveAuthUser } from '../../github/vault';
import { getOAuthProviderConfig, isProviderConfigured, readCloudVault } from '../providers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await resolveAuthUser(req);
  const providers = await Promise.all(
    OAUTH_CLOUD_PROVIDER_SLUGS.map(async (slug) => {
      const config = getOAuthProviderConfig(slug)!;
      const configured = isProviderConfigured(config);
      const vault = user ? await readCloudVault(req, user.id, slug) : null;
      return {
        id: config.meta.id,
        slug: config.meta.slug,
        name: config.meta.name,
        freeSpaceLabel: config.meta.freeSpaceLabel,
        configured,
        connected: Boolean(vault),
        accountLabel: vault?.accountLabel ?? null,
        connectedAt: vault?.connectedAt ?? null,
        needsAuth: !user,
      };
    }),
  );

  return NextResponse.json(
    { ok: true, signedIn: Boolean(user), providers },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
