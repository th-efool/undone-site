'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  DEFAULT_USER_PREFERENCES,
  mergeUserPreferences,
  type UserPreferencesState,
} from './contracts';

const STORAGE_PREFIX = 'undone_user_prefs_v1:';
const CHANGE_EVENT = 'undone-preferences-change';

export type UserPreferencesPatch = {
  feed?: Partial<UserPreferencesState['feed']>;
  home?: Partial<UserPreferencesState['home']>;
  social?: Partial<UserPreferencesState['social']>;
  studyroom?: Partial<UserPreferencesState['studyroom']>;
  a11y?: Partial<UserPreferencesState['a11y']>;
  queueOverrides?: Partial<UserPreferencesState['queueOverrides']>;
};

function readCache(userId?: string): UserPreferencesState {
  if (typeof window === 'undefined' || !userId) return DEFAULT_USER_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    return raw ? mergeUserPreferences(JSON.parse(raw)) : DEFAULT_USER_PREFERENCES;
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
}

function writeCache(userId: string | undefined, next: UserPreferencesState) {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

function applyPatch(prev: UserPreferencesState, patch: UserPreferencesPatch): UserPreferencesState {
  return {
    feed: patch.feed ? { ...prev.feed, ...patch.feed } : prev.feed,
    home: patch.home ? { ...prev.home, ...patch.home } : prev.home,
    social: patch.social ? { ...prev.social, ...patch.social } : prev.social,
    studyroom: patch.studyroom ? { ...prev.studyroom, ...patch.studyroom } : prev.studyroom,
    a11y: patch.a11y ? { ...prev.a11y, ...patch.a11y } : prev.a11y,
    queueOverrides: patch.queueOverrides ? { ...prev.queueOverrides, ...patch.queueOverrides } : prev.queueOverrides,
  };
}

function useSafeSession() {
  try {
    return useSession();
  } catch {
    return { data: null, status: 'unauthenticated' as const };
  }
}

export function useUserPreferences() {
  const { data: session } = useSafeSession();
  const userId = session?.user?.id;
  const [prefs, setPrefs] = useState<UserPreferencesState>(() => readCache(userId));
  const [loading, setLoading] = useState(Boolean(userId));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    fetch('/api/preferences', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const merged = mergeUserPreferences(data);
        setPrefs(merged);
        writeCache(userId, merged);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<UserPreferencesState>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);

  const update = useCallback(async (patch: UserPreferencesPatch) => {
    let nextState = DEFAULT_USER_PREFERENCES;
    setPrefs((prev) => {
      nextState = applyPatch(prev, patch);
      writeCache(userId, nextState);
      return nextState;
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: nextState }));
    }
    if (!userId) return nextState;

    setSaving(true);
    try {
      const res = await fetch('/api/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const saved = mergeUserPreferences(await res.json());
        setPrefs(saved);
        writeCache(userId, saved);
        return saved;
      }
    } catch {
      // Optimistic local state already persisted
    } finally {
      setSaving(false);
    }
    return nextState;
  }, [userId]);

  return { prefs, loading, saving, update, userId };
}
