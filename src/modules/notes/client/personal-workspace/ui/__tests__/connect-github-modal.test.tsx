// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as testingRender, screen, waitFor } from '@testing-library/react';
import { ToastProvider } from '@/src/client/components/global/Toast/ToastProvider';
const render = (ui: React.ReactElement, options?: Parameters<typeof testingRender>[1]) =>
  testingRender(ui, { wrapper: ToastProvider, ...options });
import { ConnectGitHubModal } from '../connect-github-modal';

afterEach(cleanup);

describe('ConnectGitHubModal', () => {
  it('does not render anything when isOpen is false', () => {
    const { container } = render(
      <ConnectGitHubModal isOpen={false} onClose={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('offers Cloud Sync options with GitHub App connect button when not connected', () => {
    render(<ConnectGitHubModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByRole('dialog')).toBeDefined();
    expect(screen.getByText('Where your notes are kept')).toBeDefined();
    expect(screen.getByTestId('btn-oauth-connect')).toBeDefined();
    expect(screen.getByTestId('cloud-provider-google-drive')).toBeDefined();
    expect(screen.getByTestId('cloud-provider-onedrive')).toBeDefined();
    expect(screen.getByTestId('cloud-provider-dropbox')).toBeDefined();
    expect(screen.getByTestId('cloud-provider-box')).toBeDefined();
    expect(screen.getByLabelText('Close dialog')).toBeDefined();
    expect(screen.queryByLabelText(/Personal Access Token/i)).toBeNull();
  });

  it('handles disconnect action with confirmation prompt and calls onDisconnected', async () => {
    const onDisconnected = vi.fn();
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    });

    render(
      <ConnectGitHubModal
        isOpen={true}
        onClose={vi.fn()}
        isConnected={true}
        initialRepo="octocat/connected-repo"
        onDisconnected={onDisconnected}
        fetchFn={mockFetch}
      />,
    );

    // Connected state elements
    expect(screen.getByTestId('connected-banner')).toBeDefined();
    expect(screen.getByText('octocat/connected-repo')).toBeDefined();

    // Clicking initial Disconnect button shows confirmation
    const disconnectBtn = screen.getByTestId('btn-disconnect');
    fireEvent.click(disconnectBtn);

    expect(screen.getByText('Disconnect sync?')).toBeDefined();
    const confirmBtn = screen.getByTestId('btn-disconnect-confirm');
    expect(confirmBtn).toBeDefined();

    // Confirm disconnect
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/personal-workspace/github/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      expect(onDisconnected).toHaveBeenCalled();
      expect(screen.queryByTestId('connected-banner')).toBeNull();
    });
  });

  it('stays connected when the server could not disconnect', async () => {
    const onDisconnected = vi.fn();
    const mockFetch = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({ ok: false, error: 'GitHub is still connected.' }) });
    render(<ConnectGitHubModal isOpen onClose={vi.fn()} isConnected initialRepo="octocat/connected-repo" onDisconnected={onDisconnected} fetchFn={mockFetch} />);
    fireEvent.click(screen.getByTestId('btn-disconnect'));
    fireEvent.click(screen.getByTestId('btn-disconnect-confirm'));
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    await waitFor(() => expect((screen.getByTestId('btn-close') as HTMLButtonElement).disabled).toBe(false));
    expect(onDisconnected).not.toHaveBeenCalled();
    expect(screen.getByTestId('connected-banner')).toBeDefined();
  });

  it('allows canceling disconnect confirmation', () => {
    const mockFetch = vi.fn();

    render(
      <ConnectGitHubModal
        isOpen={true}
        onClose={vi.fn()}
        isConnected={true}
        initialRepo="octocat/connected-repo"
        fetchFn={mockFetch}
      />,
    );

    const disconnectBtn = screen.getByTestId('btn-disconnect');
    fireEvent.click(disconnectBtn);

    expect(screen.getByText('Disconnect sync?')).toBeDefined();
    const cancelBtn = screen.getByText('Cancel');
    fireEvent.click(cancelBtn);

    // Confirmation dismissed, initial Disconnect button restored
    expect(screen.queryByText('Disconnect sync?')).toBeNull();
    expect(screen.getByTestId('btn-disconnect')).toBeDefined();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('renders Manage Access link when manageUrl or installationId is provided', () => {
    const { rerender } = render(
      <ConnectGitHubModal
        isOpen={true}
        onClose={vi.fn()}
        isConnected={true}
        initialRepo="octocat/connected-repo"
        manageUrl="https://github.com/settings/installations/12345"
      />,
    );

    const manageLink = screen.getByTestId('link-manage-access') as HTMLAnchorElement;
    expect(manageLink).toBeDefined();
    expect(manageLink.href).toBe('https://github.com/settings/installations/12345');
    expect(manageLink.target).toBe('_blank');
    expect(manageLink.rel).toContain('noreferrer');

    // Test fallback when only installationId is provided
    rerender(
      <ConnectGitHubModal
        isOpen={true}
        onClose={vi.fn()}
        isConnected={true}
        initialRepo="octocat/connected-repo"
        installationId="987654"
      />,
    );

    const fallbackManageLink = screen.getByTestId('link-manage-access') as HTMLAnchorElement;
    expect(fallbackManageLink).toBeDefined();
    expect(fallbackManageLink.href).toBe('https://github.com/settings/installations/987654');
  });

  it('renders PAT guidance when authType is pat', () => {
    render(
      <ConnectGitHubModal
        isOpen={true}
        onClose={vi.fn()}
        isConnected={true}
        initialRepo="octocat/connected-repo"
        authType="pat"
      />,
    );

    expect(screen.getByText(/Connected via Personal Access Token/i)).toBeDefined();
    const patLink = screen.getByText('Manage PATs') as HTMLAnchorElement;
    expect(patLink).toBeDefined();
    expect(patLink.href).toBe('https://github.com/settings/tokens');
  });

  it('triggers onCheckAccess when Check Access button is clicked', async () => {
    const onCheckAccess = vi.fn().mockResolvedValue(undefined);

    render(
      <ConnectGitHubModal
        isOpen={true}
        onClose={vi.fn()}
        isConnected={true}
        initialRepo="octocat/connected-repo"
        onCheckAccess={onCheckAccess}
      />,
    );

    const checkAccessBtn = screen.getByTestId('btn-check-access');
    expect(checkAccessBtn).toBeDefined();

    fireEvent.click(checkAccessBtn);

    await waitFor(() => {
      expect(onCheckAccess).toHaveBeenCalledTimes(1);
    });
  });

  it('triggers onClose when the X button, backdrop, or Escape key is pressed', () => {
    const onClose = vi.fn();
    render(<ConnectGitHubModal isOpen={true} onClose={onClose} />);

    // 1. X button in header
    const xBtn = screen.getByLabelText('Close dialog');
    fireEvent.click(xBtn);
    expect(onClose).toHaveBeenCalledTimes(1);

    // 2. Backdrop click
    const backdrop = screen.getByTestId('modal-backdrop');
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);

    // 3. Escape key press
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('triggers 1-Click OAuth authorization popup when Connect with GitHub is clicked', () => {
    const mockOpen = vi.fn().mockReturnValue({ closed: false });
    window.open = mockOpen;

    render(<ConnectGitHubModal isOpen={true} onClose={vi.fn()} />);

    const oauthBtn = screen.getByTestId('btn-oauth-connect');
    expect(oauthBtn).toBeDefined();

    fireEvent.click(oauthBtn);
    expect(mockOpen).toHaveBeenCalled();
    const [openedUrl, targetName] = mockOpen.mock.calls[0];
    expect(openedUrl).toContain('/api/personal-workspace/github/app/install');
    expect(targetName).toBe('UndoneGitHubConnect');
  });

  it('handles successful OAuth postMessage event and transitions to connected state', async () => {
    const onConnected = vi.fn();
    const mockOpen = vi.fn().mockReturnValue({ closed: false });
    window.open = mockOpen;

    render(<ConnectGitHubModal isOpen={true} onClose={vi.fn()} onConnected={onConnected} />);

    const oauthBtn = screen.getByTestId('btn-oauth-connect');
    fireEvent.click(oauthBtn);

    // Simulate popup sending postMessage event
    fireEvent(
      window,
      new MessageEvent('message', {
        origin: window.location.origin,
        data: {
          type: 'UNDONE_GITHUB_AUTH_SUCCESS',
          repoFullName: 'octocat/undone-notes',
          defaultBranch: 'main',
        },
      })
    );

    await waitFor(() => {
      expect(onConnected).toHaveBeenCalledWith({
        repoFullName: 'octocat/undone-notes',
        defaultBranch: 'main',
      });
      expect(screen.getByTestId('connected-banner')).toBeDefined();
      expect(screen.getByText('octocat/undone-notes')).toBeDefined();
    });
  });
});
