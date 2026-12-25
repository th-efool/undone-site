/**
 * Shared GitHub connect popup handling.
 *
 * The connect result page reports back through two channels:
 *  - window.postMessage to the opener (works while the opener reference survives);
 *  - BroadcastChannel('undone-gh-connect') (works when GitHub's cross-origin navigation
 *    severed window.opener, which otherwise loses the success message).
 * When the popup closes without either message, the caller is told so it can re-check
 * the connection status instead of assuming failure.
 */

export const CONNECT_CHANNEL_NAME = 'undone-gh-connect';

export interface ConnectSuccessMessage {
  type: 'UNDONE_GITHUB_AUTH_SUCCESS';
  repoFullName?: string;
  defaultBranch?: string;
  isPrivate?: boolean;
}

export interface ConnectErrorMessage {
  type: 'UNDONE_GITHUB_AUTH_ERROR';
  error?: string;
  description?: string;
}

/** Friendly copy for connect error codes (G22). Raw GitHub responses are never shown to users. */
const CONNECT_ERROR_COPY: Record<string, string> = {
  access_denied: 'GitHub access was cancelled. Connect again whenever you are ready.',
  invalid_state: 'The connection attempt expired. Please try connecting again.',
  invalid_callback: 'GitHub could not confirm the connection. Please try connecting again.',
  session_expired: 'Your GitHub session expired. Please try connecting again.',
  github_unavailable: 'GitHub is not responding right now. Your notes are safe here; try again in a minute.',
  github_app_misconfigured: 'GitHub sync is not available right now. Please try again later.',
  server_misconfigured: 'GitHub sync is not available right now. Please try again later.',
  oauth_exchange_failed: 'GitHub did not authorize the account. Please try connecting again.',
  github_identity_failed: 'Could not verify your GitHub account. Please try connecting again.',
  installations_lookup_failed: 'GitHub could not list your Undone installations. Please try again.',
  repository_not_allowed: 'Your notes can only go into a private repository of your own. Please try connecting again.',
  installation_not_found: 'That GitHub installation is not available to your account.',
  installation_not_authorized: 'Your GitHub account does not have access to that installation.',
  token_exchange_failed: 'GitHub did not issue an access token. Please try again.',
  connection_storage_failed: 'GitHub connected, but Undone could not save the connection. Please try again.',
  no_repositories: 'Undone cannot see any repositories yet. Select a repository in GitHub and save.',
};

export function describeConnectError(error?: string | null): string {
  return (error && CONNECT_ERROR_COPY[error]) || 'Connecting to GitHub failed. Please try again.';
}

export interface ConnectPopupHandlers {
  onSuccess: (message: ConnectSuccessMessage) => void;
  onError: (message: ConnectErrorMessage) => void;
  /** Popup closed with no result message: re-check status on the server. */
  onClosedWithoutResult: () => void;
}

export interface ConnectPopupHandle {
  /** 'popup' when a window opened; 'redirect' when blocked and the page navigated instead. */
  mode: 'popup' | 'redirect';
  dispose: () => void;
}

/** Time to wait after the popup closes for a late message before reporting "closed". */
const CLOSE_GRACE_MS = 1500;

function isConnectMessage(data: unknown): data is ConnectSuccessMessage | ConnectErrorMessage {
  const type = (data as { type?: unknown } | null)?.type;
  return type === 'UNDONE_GITHUB_AUTH_SUCCESS' || type === 'UNDONE_GITHUB_AUTH_ERROR';
}

export function openGitHubConnectPopup(url: string, handlers: ConnectPopupHandlers): ConnectPopupHandle {
  const width = 1024;
  const height = 800;
  const left = window.screenX + (window.outerWidth - width) / 2;
  const top = window.screenY + (window.outerHeight - height) / 2;

  const popup = window.open(
    url,
    'UndoneGitHubConnect',
    `width=${width},height=${height},left=${left},top=${top},status=no,toolbar=no,menubar=no`,
  );

  if (!popup) {
    // Popup blocked: continue in this tab. Result pages navigate back to /notes.
    window.location.href = url;
    return { mode: 'redirect', dispose: () => undefined };
  }

  let settled = false;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CONNECT_CHANNEL_NAME) : null;

  const dispose = () => {
    window.removeEventListener('message', handleWindowMessage);
    if (channel) {
      channel.removeEventListener('message', handleChannelMessage);
      channel.close();
    }
    clearInterval(closedPoll);
    if (closeTimer) clearTimeout(closeTimer);
  };

  const settle = (data: unknown) => {
    if (settled || !isConnectMessage(data)) return;
    settled = true;
    dispose();
    if (data.type === 'UNDONE_GITHUB_AUTH_SUCCESS') handlers.onSuccess(data);
    else handlers.onError(data);
  };

  function handleWindowMessage(event: MessageEvent) {
    if (event.origin !== window.location.origin) return;
    settle(event.data);
  }

  function handleChannelMessage(event: MessageEvent) {
    settle(event.data);
  }

  window.addEventListener('message', handleWindowMessage);
  channel?.addEventListener('message', handleChannelMessage);

  const closedPoll = setInterval(() => {
    if (!popup.closed || settled || closeTimer) return;
    clearInterval(closedPoll);
    // Messages can arrive just after close; wait briefly before reporting no result.
    closeTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      dispose();
      handlers.onClosedWithoutResult();
    }, CLOSE_GRACE_MS);
  }, 500);

  return { mode: 'popup', dispose };
}
