'use client';

import { useContext, useMemo } from 'react';

import { ToastContext } from '@/src/client/components/global/Toast/ToastProvider';

type ToastType = 'success' | 'error' | 'info';

/**
 * No-op toast implementation used when no provider is available (e.g. SSR).
 */
const noopToast = {
  success: (_msg: string, _dur?: number) => {},
  error: (_msg: string, _dur?: number) => {},
  info: (_msg: string, _dur?: number) => {},
};

export function useToast() {
  const context = useContext(ToastContext);
  const addToast = context?.addToast;
  // The same functions on every render, so effects may depend on them.
  const say = useMemo(() => (addToast ? {
    success: (message: string, duration?: number) => addToast({ type: 'success', message, duration }),
    error: (message: string, duration?: number) => addToast({ type: 'error', message, duration }),
    info: (message: string, duration?: number) => addToast({ type: 'info', message, duration }),
  } : noopToast), [addToast]);
  // Graceful fallback for SSR / missing provider
  return context ? { ...context, ...say } : noopToast;
}
