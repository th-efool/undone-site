'use client';
import { useContext, useEffect } from 'react';
import { ToastContext } from '@/src/client/components/global/Toast/ToastProvider';
import {
  reportRuntimeError,
  subscribeRuntimeErrors,
  subscribeSiteFailures,
  type RuntimeErrorReport,
} from './site-failures';

const CHUNK_ERROR_RE = /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i;
const BENIGN_NOISE_RE = /ResizeObserver loop|Script error\.|ERR_BLOCKED_BY_CLIENT|cloudflareinsights\.com/i;

export function buildDiagnostics(label: string, extra?: string): string {
  const path = typeof window !== 'undefined' ? window.location.pathname + window.location.search : 'unknown';
  const online = typeof navigator !== 'undefined' ? String(navigator.onLine) : 'unknown';
  return [
    `Error: ${label}`,
    `Route: ${path}`,
    `Online: ${online}`,
    `Time: ${new Date().toISOString()}`,
    ...(extra ? [`Detail: ${extra.slice(0, 240)}`] : []),
  ].join('\n');
}

function classifyError(raw: unknown): RuntimeErrorReport | null {
  const msg = raw instanceof Error ? `${raw.name}: ${raw.message}` : typeof raw === 'string' ? raw : '';
  if (!msg || BENIGN_NOISE_RE.test(msg)) return null;

  if (CHUNK_ERROR_RE.test(msg)) {
    return {
      signature: 'chunk-load',
      message: 'A new version of Undone is available.',
      detail: 'Reload this page to load the latest files.',
      diagnostics: buildDiagnostics('ChunkLoadError', msg),
      action: { label: 'Reload', onPick: () => window.location.reload() },
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      signature: 'offline',
      message: 'You appear to be offline.',
      detail: 'Check your internet connection and try again.',
      diagnostics: buildDiagnostics('OfflineError', msg),
    };
  }

  const safeSummary = msg.replace(/\s+/g, ' ').slice(0, 140);
  return {
    signature: safeSummary.slice(0, 60),
    message: 'Something went wrong on this page.',
    detail: `${safeSummary} — Other parts of the page should keep working.`,
    diagnostics: buildDiagnostics('RuntimeError', msg),
  };
}

export function SiteFailureBridge() {
  const context = useContext(ToastContext);
  const add = context?.addToast;

  useEffect(() => {
    if (!add) return;

    const unsubFailures = subscribeSiteFailures((failure) => {
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
      add({
        type: 'error',
        message: failure.message,
        detail: online ? undefined : 'You appear to be offline. Reconnect and retry.',
        diagnostics: buildDiagnostics(`SiteFailure(${failure.code})`),
        duration: 0,
      });
    });

    const unsubRuntime = subscribeRuntimeErrors((report) => {
      add({
        type: 'error',
        message: report.message,
        detail: report.detail,
        diagnostics: report.diagnostics,
        action: report.action,
        duration: 0,
      });
    });

    const onWindowError = (event: ErrorEvent) => {
      if (event.filename && /cloudflareinsights\.com/i.test(event.filename)) return;
      const classified = classifyError(event.error ?? event.message);
      if (classified) reportRuntimeError(classified);
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const classified = classifyError(event.reason);
      if (classified) reportRuntimeError(classified);
    };

    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      unsubFailures();
      unsubRuntime();
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, [add]);

  return null;
}
