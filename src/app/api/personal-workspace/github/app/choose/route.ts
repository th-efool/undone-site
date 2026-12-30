import { NextRequest, NextResponse } from 'next/server';
import { resolveAuthUser } from '../../vault';
import { getGitHubAppCredentials, GITHUB_APP_HTML_HEADERS, renderAppErrorHtml } from '../config';
import { connectChosenRepo, isSignedIn, readAppFlowState } from '../flow';

/** The repository picked on the page `askWhichRepo` showed. The nonce and its sealed cookie tie it to this person. */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const user = await resolveAuthUser(req);
  const form = await req.formData().catch(() => null);
  const state = user && (await readAppFlowState(req, String(form?.get('state') ?? ''), user.id));
  const appCredentials = getGitHubAppCredentials();
  if (!state || !isSignedIn(state) || !appCredentials) {
    return new NextResponse(renderAppErrorHtml('invalid_state', 'GitHub connection expired or could not be verified. Start Connect GitHub again.'), {
      status: 400,
      headers: GITHUB_APP_HTML_HEADERS,
    });
  }
  return connectChosenRepo(state, String(form?.get('repo') ?? ''), appCredentials);
}
