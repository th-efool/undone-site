// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECT_CHANNEL_NAME, openGitHubConnectPopup } from '../connect-popup';

describe('openGitHubConnectPopup', () => {
  let popup: { closed: boolean };

  beforeEach(() => {
    vi.useFakeTimers();
    popup = { closed: false };
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const handlers = () => ({
    onSuccess: vi.fn(),
    onError: vi.fn(),
    onClosedWithoutResult: vi.fn(),
  });

  it('accepts a same-origin postMessage result', () => {
    const h = handlers();
    openGitHubConnectPopup('/connect', h);
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: window.location.origin,
        data: { type: 'UNDONE_GITHUB_AUTH_SUCCESS', repoFullName: 'me/undone-notes' },
      }),
    );
    expect(h.onSuccess).toHaveBeenCalledWith(expect.objectContaining({ repoFullName: 'me/undone-notes' }));
  });

  it('ignores messages from other origins', () => {
    const h = handlers();
    openGitHubConnectPopup('/connect', h);
    window.dispatchEvent(
      new MessageEvent('message', { origin: 'https://evil.example', data: { type: 'UNDONE_GITHUB_AUTH_SUCCESS' } }),
    );
    expect(h.onSuccess).not.toHaveBeenCalled();
  });

  it('accepts a BroadcastChannel result when the opener was severed', async () => {
    vi.useRealTimers();
    const h = handlers();
    const handle = openGitHubConnectPopup('/connect', h);
    const sender = new BroadcastChannel(CONNECT_CHANNEL_NAME);
    sender.postMessage({ type: 'UNDONE_GITHUB_AUTH_ERROR', error: 'github_unavailable' });
    await vi.waitFor(() => expect(h.onError).toHaveBeenCalled());
    sender.close();
    handle.dispose();
  });

  it('reports closed-without-result after a grace period so the caller can re-check status', () => {
    const h = handlers();
    openGitHubConnectPopup('/connect', h);
    popup.closed = true;
    vi.advanceTimersByTime(600);
    expect(h.onClosedWithoutResult).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1600);
    expect(h.onClosedWithoutResult).toHaveBeenCalledTimes(1);
  });
});
