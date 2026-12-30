import { NextRequest, NextResponse } from 'next/server';
import { validateMutationOrigin } from '@/src/app/api/studyroom/security';
import { resolveAuthUser } from '../../vault';
import { getGitHubAppCredentials, githubAppHtmlResponse, renderAppErrorHtml } from '../config';
import { connectChosenRepo, isSignedIn, readAppFlowState } from '../flow';

/** The repository picked on the page `askWhichRepo` showed. The nonce and its sealed cookie tie it to this person. */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const originCheck = validateMutationOrigin(req);
  if (!originCheck.valid && originCheck.errorResponse) return originCheck.errorResponse as NextResponse;

  const user = await resolveAuthUser(req);
  const form = await req.formData().catch(() => null);
  const state = user && (await readAppFlowState(req, String(form?.get('state') ?? ''), user.id));
  const appCredentials = getGitHubAppCredentials();
  if (!state || !isSignedIn(state) || !appCredentials) {
    return githubAppHtmlResponse(
      (nonce) => renderAppErrorHtml('invalid_state', 'GitHub connection expired or could not be verified. Start Connect GitHub again.', nonce),
      400,
    );
  }
  return connectChosenRepo(state, String(form?.get('repo') ?? ''), appCredentials);
}
