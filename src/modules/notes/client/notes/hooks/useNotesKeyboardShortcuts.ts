import { useEffect, useRef } from 'react';

interface NotesShortcuts {
  /** Pages and boards have their own letter keys (N adds a card on a board), so ours are off there. */
  ownKeys: boolean;
  onNewNote: () => void;
  onNewNotebook: () => void;
  onShare: () => void;
  onToggleSidebar: () => void;
  onSearch: () => void;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || Boolean(target.closest('input, textarea, select, dialog, [role="dialog"]')));

/** `/` search, `[` sidebar, and outside an open page or board: N note, Shift+N notebook, O share. */
export function useNotesKeyboardShortcuts(shortcuts: NotesShortcuts) {
  const latestRef = useRef(shortcuts);
  useEffect(() => {
    latestRef.current = shortcuts;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      const now = latestRef.current;
      const run = {
        '/': now.onSearch,
        '[': now.onToggleSidebar,
        ...(now.ownKeys ? {} : { n: now.onNewNote, N: now.onNewNotebook, o: now.onShare }),
      }[event.key];
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
