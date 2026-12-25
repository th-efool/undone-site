'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { RoomRosterMemberDTO } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { STUDY_ROOM_LIMITS } from '@/src/modules/studyroom/shared/studyroom/contracts';
import { useRoomRefresh } from './useRoomRefresh';
import { getTabId } from './useRoomOrchestration';
import { useRealtime } from '@/src/client/realtime';

export interface UseRoomRosterOptions {
  roomId: string;
  enabled?: boolean;
  streamGeneration?: number;
}

function useSafeRealtime() {
  try {
    return useRealtime();
  } catch {
    return null;
  }
}

export interface UseRoomRosterResult {
  roster: RoomRosterMemberDTO[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useRoomRoster({
  roomId,
  enabled = true,
  streamGeneration = 1,
}: UseRoomRosterOptions): UseRoomRosterResult {
  const [roster, setRoster] = useState<RoomRosterMemberDTO[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const realtime = useSafeRealtime();
  const subscribe = realtime?.status === 'connected' ? realtime.subscribe : undefined;

  const requestVersion = useRef(0);
  /** How far every stream was at the last look. A stream that moved on tells whoever shows it to load again. */
  const streams = useRef<Record<string, string>>({});
  const fetchRoster = useCallback(async () => {
    if (!roomId || !enabled) return;

    try {
      const version = ++requestVersion.current;
      const res = await fetch(`/api/studyroom/roster?roomId=${encodeURIComponent(roomId)}&tab=${encodeURIComponent(getTabId())}`);
      if (!res.ok) {
        throw new Error(`Failed to load roster (${res.status})`);
      }
      const data: unknown = await res.json();
      if (isMountedRef.current && requestVersion.current === version) {
        let members: RoomRosterMemberDTO[] = [];
        if (Array.isArray(data)) {
          members = data;
        } else if (data && typeof data === 'object') {
          if ('members' in data && Array.isArray((data as { members: unknown }).members)) {
            members = (data as { members: RoomRosterMemberDTO[] }).members;
          } else if ('roster' in data && Array.isArray((data as { roster: unknown }).roster)) {
            members = (data as { roster: RoomRosterMemberDTO[] }).roster;
          }
        }
        setRoster(members);
        setError(null);
        const known = Object.keys(streams.current).length > 0;
        for (const [name, at] of (res.headers.get('X-Room-Streams') ?? '').split(',').map((one) => one.split('='))) {
          const before = streams.current[name];
          streams.current[name] = at;
          if (at && known && before !== at && !subscribe) window.dispatchEvent(new CustomEvent('studyroom:resync', { detail: name }));
        }
      }
    } catch (err: unknown) {
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to fetch roster');
      }
    }
  }, [roomId, enabled, subscribe]);

  useEffect(() => {
    isMountedRef.current = true;
    if (!enabled || !roomId) return;

    let ignore = false;
    void Promise.resolve().then(async () => {
      if (ignore || !isMountedRef.current) return;
      setIsLoading(true);
      await fetchRoster().finally(() => {
        if (isMountedRef.current && !ignore) setIsLoading(false);
      });
    });

    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void fetchRoster();
    }, subscribe ? 120_000 : STUDY_ROOM_LIMITS.ROSTER_POLL_INTERVAL_MS);

    const onFocus = () => {
      if (document.visibilityState === 'visible') void fetchRoster();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void fetchRoster();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      ignore = true;
      requestVersion.current++;
      isMountedRef.current = false;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled, roomId, fetchRoster, subscribe]);

  useRoomRefresh(enabled ? `room:${roomId}:g${streamGeneration}` : undefined, fetchRoster);

  // Realtime subscription for immediate roster changes
  useEffect(() => {
    if (!enabled || !roomId || typeof subscribe !== 'function') return;

    const roomChannel = `room:${roomId}:g${streamGeneration}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribe(roomChannel, (data: unknown) => {
      const envelope = data as {
        type?: string;
        payload?: { userId?: string; publicGoal?: string | null };
      };
      if (
        envelope?.type === 'room.participant.updated' ||
        envelope?.type === 'room.governance.changed' ||
        envelope?.type === 'room.roster.changed' ||
        envelope?.type === 'room.participant.joined' ||
        envelope?.type === 'room.participant.left'
      ) {
        requestVersion.current++;
        if (!timer) timer = setTimeout(() => { timer = undefined; void fetchRoster(); },200);

      }
    });

    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [enabled, roomId, streamGeneration, subscribe, fetchRoster]);

  return {
    roster,
    isLoading,
    error,
    refresh: fetchRoster,
  };
}
