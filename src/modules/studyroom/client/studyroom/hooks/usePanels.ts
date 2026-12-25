'use client';

import { useCallback, useEffect, useState } from 'react';
import type { RoomPanelId } from '../types';

const KEY = 'studyroom:panels';
const FIRST: RoomPanelId[] = ['clock', 'progress', 'timer', 'todo'];
const onPhone = () => window.matchMedia('(max-width: 768px)').matches;

function remembered(): RoomPanelId[] {
  if (onPhone()) return ['timer'];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(saved) ? (saved as RoomPanelId[]) : FIRST;
  } catch { return FIRST; }
}

/** Which panels are on screen. A computer shows several and remembers them; a phone has room for one. */
export function usePanels() {
  const [open, setOpen] = useState<RoomPanelId[]>(remembered);
  useEffect(() => {
    if (onPhone()) return;
    try { localStorage.setItem(KEY, JSON.stringify(open.filter((id) => id !== 'more'))); } catch { /* not remembered in a private window */ }
  }, [open]);

  const close = useCallback((id: RoomPanelId) => setOpen((was) => was.filter((one) => one !== id)), []);
  const toggle = useCallback((id: RoomPanelId) => setOpen((was) => (was.includes(id) ? was.filter((one) => one !== id) : onPhone() ? [id] : [...was, id])), []);
  return { isOpen: (id: RoomPanelId) => open.includes(id), close, toggle };
}
