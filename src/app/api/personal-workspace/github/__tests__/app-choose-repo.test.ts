import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { NextRequest } from 'next/server';
import type { InstallationRepo } from '../app/config';

const github = vi.hoisted(() => ({ exchange: vi.fn(), identity: vi.fn(), installations: vi.fn(), repos: vi.fn(), token: vi.fn() }));
vi.mock('../app/config', async (load) => ({
  ...(await load<typeof import('../app/config')>()),
  getGitHubAppCredentials: () => ({ appId: '42', clientId: 'client', clientSecret: 'secret', privateKeyPem: 'key' }),
  exchangeGitHubAppUserCode: github.exchange,
  getGitHubUserIdentity: github.identity,
  getUserAppInstallations: github.installations,
  getUserInstallationRepos: github.repos,
  getInstallationToken: github.token,
}));
const saved = vi.hoisted(() => vi.fn());
vi.mock('@/src/server/infrastructure/db/postgres/client', () => ({ prisma: { personalWorkspaceGitHubConnection: { upsert: saved, findUnique: vi.fn() } } }));

import { createAppFlowState, setAppFlowCookie, type AppFlowState } from '../app/flow';
import { GET as afterSignIn } from '../app/oauth/callback/route';
import { GET as afterInstall } from '../app/callback/route';
import { POST as choose } from '../app/choose/route';
import { NextResponse } from 'next/server';

const APP = 'https://undone.example/api/personal-workspace/github/app';
const own = { id: '12', appId: '42', accountId: '7', accountLogin: 'learner', accountType: 'User' };
const org = { id: '99', appId: '42', accountId: '1', accountLogin: 'acme', accountType: 'Organization' };
const repo = (fullName: string, isPrivate = true): InstallationRepo => ({ fullName, isPrivate, defaultBranch: 'main' });
const signedIn = { githubAccessToken: 'user-token', githubUser: { id: '7', login: 'learner' } };

/** The sealed cookie of a connect attempt that began a moment ago. */
async function cookie(more: Partial<AppFlowState> = {}) {
  const response = NextResponse.json({});
  await setAppFlowCookie(response, { ...createAppFlowState('user-1', 'nonce', `${APP}/oauth/callback`), ...more });
  return response.cookies.getAll().map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join('; ');
}
const open = async (path: string, more?: Partial<AppFlowState>, headers: Record<string, string> = {}) =>
  new NextRequest(`${APP}/${path}`, { headers: { 'x-test-user-id': 'user-1', cookie: await cookie(more), ...headers } });
const pick = async (picked: string, userId = 'user-1') => {
  const body = new FormData();
  body.set('state', 'nonce');
  body.set('repo', picked);
  return choose(new NextRequest(`${APP}/choose`, { method: 'POST', body, headers: { 'x-test-user-id': userId, cookie: await cookie(signedIn) } }));
};

beforeEach(() => {
  vi.clearAllMocks();
  github.exchange.mockResolvedValue('user-token');
  github.identity.mockResolvedValue({ id: '7', login: 'learner' });
  github.installations.mockResolvedValue([org, own]);
  github.repos.mockImplementation(async (_token: string, id: string) => (id === '12' ? [repo('learner/undone-notes'), repo('learner/blog', false)] : [repo('acme/plans')]));
  github.token.mockResolvedValue({ token: 'ghs', expiresAt: '2030-01-01T00:00:00Z' });
  saved.mockResolvedValue({});
});

describe('connecting GitHub', () => {
  it.each([['sign-in', afterSignIn, 'oauth/callback?code=c&state=nonce'], ['install', afterInstall, 'callback?installation_id=12&code=c&setup_action=install&state=nonce']] as const)(
    'asks which repository after %s, never public ones, and connects nothing by itself', async (_name, route, path) => {
      const html = await (await route(await open(path))).text();
      expect(html).toContain('12/learner/undone-notes');
      expect(html.indexOf('acme/plans')).toBeGreaterThan(html.indexOf('learner/undone-notes'));
      expect(html).not.toContain('learner/blog');
      expect(github.repos).toHaveBeenCalledWith('user-token', '12');
      expect(saved).not.toHaveBeenCalled();
    });

  it('keeps the redirect address of the attempt when it trades the code', async () => {
    await afterSignIn(await open('oauth/callback?code=c&state=nonce', { redirectUri: 'https://custom.example/cb', codeVerifier: 'v' }));
    expect(github.exchange).toHaveBeenCalledWith('c', 'https://custom.example/cb', expect.anything(), 'v');
  });

  it('connects the one that was picked', async () => {
    const response = await pick('12/learner/undone-notes');
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Connected to GitHub!');
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ userId: 'user-1', installationId: '12', repoFullName: 'learner/undone-notes', isPrivate: true }) }));
  });

  it.each([['a public one', '12/learner/blog'], ['somebody else’s', '55/victim/notes'], ['a wrong pair', '99/learner/undone-notes'], ['nothing', '']])('refuses %s', async (_name, picked) => {
    expect((await pick(picked)).status).toBe(403);
    expect(saved).not.toHaveBeenCalled();
  });

  it('refuses a pick by somebody who did not start it', async () => {
    expect((await pick('12/learner/undone-notes', 'user-2')).status).toBe(400);
    expect(saved).not.toHaveBeenCalled();
  });

  it('says it did not connect when the row was not saved', async () => {
    saved.mockRejectedValue(new Error('down'));
    const response = await pick('12/learner/undone-notes');
    expect(response.status).toBe(500);
    expect(response.cookies.get('undone_gh_vault')).toBeUndefined();
  });

  it('sends people without any private repository to their GitHub settings, and first-timers to install', async () => {
    github.installations.mockResolvedValue([own]);
    github.repos.mockResolvedValue([repo('learner/blog', false)]);
    const html = await (await afterSignIn(await open('oauth/callback?code=c&state=nonce'))).text();
    expect(html).toContain('No private repository yet');
    const again = await afterInstall(await open('callback?resume_installation_id=12&state=nonce&format=json', signedIn));
    expect(await again.json()).toMatchObject({ success: false, error: 'no_repositories' });
    github.repos.mockResolvedValue([repo('learner/undone-notes')]);
    expect(await (await afterInstall(await open('callback?resume_installation_id=12&state=nonce&format=json', signedIn))).json()).toEqual({ success: true });
    github.installations.mockResolvedValue([]);
    const first = await afterSignIn(await open('oauth/callback?code=c&state=nonce'));
    expect(first.headers.get('location')).toMatch(/github\.com\/apps\/.*installations\/new\?state=nonce/);
    expect((await afterInstall(await open('callback?installation_id=456&state=nonce', signedIn))).status).toBe(400);
  });

  it('calls an outage an outage', async () => {
    github.repos.mockRejectedValue(new Error('timeout'));
    expect(await (await afterSignIn(await open('oauth/callback?code=c&state=nonce'))).text()).toContain('github_unavailable');
  });

  it('refuses an expired attempt, no sign-in and unknown actions', async () => {
    expect(await (await afterInstall(await open('callback?installation_id=12&state=nonce', { ...signedIn, createdAt: 1 }))).text()).toContain('invalid_state');
    expect(await (await afterInstall(await open('callback?installation_id=12&state=nonce'))).text()).toContain('invalid_state');
    expect(await (await afterInstall(await open('callback?installation_id=12&setup_action=delete&state=nonce', signedIn))).text()).toContain('invalid_action');
    expect((await afterInstall(await open('callback?resume_installation_id=12&state=nonce&format=json'))).status).toBe(401);
  });
});
