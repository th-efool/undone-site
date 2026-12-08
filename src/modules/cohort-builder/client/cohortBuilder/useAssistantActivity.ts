'use client';

import { useEffect, useRef, useState } from 'react';
import { useInteractionState } from '@/src/client/interaction/hooks';

export type AssistantTurnView = { messageId: string; runId: string | null; status: string };

const FAST_POLL_INTERVAL_MS = 2000;
const IDLE_POLL_INTERVAL_MS = 20000;
/** A message the server has not admitted to a run for this long is reported as stalled. */
export const PENDING_STALL_AFTER_MS = 30000;
/** Polling backs off to this interval once the only outstanding work is a stalled pending message. */
const STALLED_POLL_INTERVAL_MS = 10000;

const isRunActive = (status: string) => status === 'running' || status === 'queued';

/** Bounded run diagnostics only; the package store remains workspace authority. */
export function useAssistantActivity() {
  const state = useInteractionState();
  const [turns, setTurns] = useState<AssistantTurnView[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [stalledMessageId, setStalledMessageId] = useState<string | null>(null);
  const etagRef = useRef<string | null>(null);
  const turnsRef = useRef<AssistantTurnView[]>([]);
  /** messageId -> first time (ms) this client saw it as `pending`. */
  const pendingSinceRef = useRef(new Map<string, number>());
  const currentWorkspaceIdRef = useRef(state?.workspaceId);

  useEffect(() => {
    if (!state?.workspaceId) {
      return;
    }

    // Reset ETag and pending tracking when switching workspaces
    if (currentWorkspaceIdRef.current !== state.workspaceId) {
      currentWorkspaceIdRef.current = state.workspaceId;
      etagRef.current = null;
      turnsRef.current = [];
      pendingSinceRef.current = new Map();
    }

    const controller = new AbortController();
    let active = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let currentDelay = FAST_POLL_INTERVAL_MS;

    /** Tracks pending age, publishes the stalled message and returns the next poll delay. */
    const evaluate = (turns: AssistantTurnView[]) => {
      const now = Date.now();
      const since = pendingSinceRef.current;
      const pendingIds = new Set(turns.filter(t => t.status === 'pending').map(t => t.messageId));
      for (const id of [...since.keys()]) if (!pendingIds.has(id)) since.delete(id);
      let stalled: string | null = null;
      let freshPending = false;
      for (const id of pendingIds) {
        if (!since.has(id)) since.set(id, now);
        if (now - since.get(id)! >= PENDING_STALL_AFTER_MS) stalled ??= id;
        else freshPending = true;
      }
      setStalledMessageId(stalled);
      if (turns.some(t => isRunActive(t.status)) || freshPending) return FAST_POLL_INTERVAL_MS;
      if (stalled) return STALLED_POLL_INTERVAL_MS;
      return IDLE_POLL_INTERVAL_MS;
    };

    const scheduleNext = (delay: number) => {
      if (timer) {
        clearTimeout(timer);
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      timer = setTimeout(() => {
        void refresh();
      }, delay);
    };

    const refresh = async () => {
      // Skip fetch if tab or window is backgrounded/hidden
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      if (active) return;
      active = true;

      if (timer) {
        clearTimeout(timer);
        timer = null;
      }

      try {
        const headers: Record<string, string> = {};
        if (etagRef.current) {
          headers['If-None-Match'] = etagRef.current;
        }

        const response = await fetch(`/api/cohort-builder/workspaces/${state.workspaceId}/activity`, {
          cache: 'no-store',
          signal: controller.signal,
          headers,
        });

        // 304 Not Modified: data is unchanged, preserve existing turns without re-rendering or re-parsing JSON
        if (response.status === 304) {
          if (!controller.signal.aborted) {
            setUnavailable(false);
            currentDelay = evaluate(turnsRef.current);
            scheduleNext(currentDelay);
          }
          return;
        }

        if (!response.ok) {
          throw new Error('ACTIVITY_UNAVAILABLE');
        }

        const etag = response.headers.get('ETag') || response.headers.get('etag');
        if (etag) {
          etagRef.current = etag;
        }

        const body = await response.json();
        if (!controller.signal.aborted) {
          const nextTurns: AssistantTurnView[] = body.turns ?? [];
          turnsRef.current = nextTurns;
          setTurns(nextTurns);
          setUnavailable(false);
          currentDelay = evaluate(nextTurns);
          scheduleNext(currentDelay);
        }
      } catch {
        if (!controller.signal.aborted) {
          setUnavailable(true);
          scheduleNext(currentDelay);
        }
      } finally {
        active = false;
      }
    };

    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'visible') {
        void refresh();
      } else if (document.visibilityState === 'hidden') {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    void refresh();

    return () => {
      controller.abort();
      if (timer) {
        clearTimeout(timer);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [state?.workspaceId, state?.sequence]);

  return { turns, unavailable, stalledMessageId };
}
