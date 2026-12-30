import {
  describeCloudConnectError,
  type CloudProviderId,
} from '@/src/modules/notes/shared/personal-workspace/cloudProviders';

export const CLOUD_CONNECT_CHANNEL_NAME = 'undone-cloud-connect';

export interface CloudConnectSuccessMessage {
  type: 'UNDONE_CLOUD_AUTH_SUCCESS';
  provider: CloudProviderId;
  slug: string;
  accountLabel?: string;
}

export interface CloudConnectErrorMessage {
  type: 'UNDONE_CLOUD_AUTH_ERROR';
  provider?: CloudProviderId;
  slug?: string;
  error?: string;
  message?: string;
}

export interface CloudPopupHandlers {
  providerName: string;
  onSuccess: (msg: CloudConnectSuccessMessage) => void;
  onError: (msg: { error: string; message: string }) => void;
  onClosedWithoutResult: () => void;
}

function isCloudConnectMessage(
  data: unknown,
): data is CloudConnectSuccessMessage | CloudConnectErrorMessage {
  const type = (data as { type?: unknown } | null)?.type;
  return type === 'UNDONE_CLOUD_AUTH_SUCCESS' || type === 'UNDONE_CLOUD_AUTH_ERROR';
}

export function openCloudConnectPopup(url: string, handlers: CloudPopupHandlers) {
  const width = 620;
  const height = 740;
  const left = window.screenX + (window.outerWidth - width) / 2;
  const top = window.screenY + (window.outerHeight - height) / 2;

  const popup = window.open(
    url,
    'UndoneCloudConnect',
    `width=${width},height=${height},left=${left},top=${top},status=no,toolbar=no,menubar=no`,
  );

  if (!popup) {
    window.location.href = url;
    return { mode: 'redirect' as const, dispose: () => undefined };
  }

  let settled = false;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CLOUD_CONNECT_CHANNEL_NAME) : null;

  const dispose = () => {
    window.removeEventListener('message', onMessage);
    if (channel) {
      channel.removeEventListener('message', onChannel);
      channel.close();
    }
    clearInterval(poll);
    if (closeTimer) clearTimeout(closeTimer);
  };

  const settle = (data: unknown) => {
    if (settled || !isCloudConnectMessage(data)) return;
    settled = true;
    dispose();
    if (data.type === 'UNDONE_CLOUD_AUTH_SUCCESS') {
      handlers.onSuccess(data);
    } else {
      const code = data.error || 'unknown';
      handlers.onError({
        error: code,
        message: data.message || describeCloudConnectError(code, handlers.providerName),
      });
    }
  };

  function onMessage(e: MessageEvent) {
    if (e.origin !== window.location.origin) return;
    settle(e.data);
  }
  function onChannel(e: MessageEvent) {
    settle(e.data);
  }

  window.addEventListener('message', onMessage);
  channel?.addEventListener('message', onChannel);

  const poll = setInterval(() => {
    if (!popup.closed || settled || closeTimer) return;
    clearInterval(poll);
    closeTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      dispose();
      handlers.onClosedWithoutResult();
    }, 1200);
  }, 500);

  return { mode: 'popup' as const, dispose };
}
