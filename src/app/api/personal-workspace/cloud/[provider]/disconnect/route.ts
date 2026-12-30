import { NextRequest, NextResponse } from 'next/server';
import { decryptToken } from '@/src/server/infrastructure/github/personal-workspace/crypto';
import { resolveAuthUser } from '../../../github/vault';
import {
  clearCloudVault,
  getOAuthProviderConfig,
  readCloudVault,
  revokeProviderToken,
} from '../../providers';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider: slug } = await context.params;
  const config = getOAuthProviderConfig(slug);
  if (!config) {
    return NextResponse.json({ ok: false, error: 'unknown_provider' }, { status: 404 });
  }

  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const vault = await readCloudVault(req, user.id, slug);
  if (vault) {
    const tokenEncrypted = vault.encryptedRefreshToken || vault.encryptedAccessToken;
    if (tokenEncrypted) {
      try {
        const raw = await decryptToken(tokenEncrypted, user.id);
        await revokeProviderToken(config, raw);
      } catch {
        // Best effort revoke
      }
    }
  }

  const res = NextResponse.json({ ok: true, provider: config.meta.id });
  clearCloudVault(res, slug);
  return res;
}
