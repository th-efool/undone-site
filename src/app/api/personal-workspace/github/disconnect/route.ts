import { NextRequest, NextResponse } from 'next/server';
import { resolveAuthUser, clearGitHubAppConnection, clearVaultCookie } from '../vault';

export async function POST(req: NextRequest): Promise<NextResponse> {
  const user = await resolveAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await clearGitHubAppConnection(user.id);
  } catch (err) {
    console.error('[GitHubDisconnect] Failed to clear the connection:', err);
    return NextResponse.json({ ok: false, error: 'GitHub is still connected. Try again in a minute.' }, { status: 503 });
  }

  const response = NextResponse.json({ connected: false });
  clearVaultCookie(response);
  return response;
}
