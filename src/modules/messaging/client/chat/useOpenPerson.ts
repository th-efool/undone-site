import { useCallback } from 'react';
import { chatStore } from './store';
import type { ChatUi } from './ui';
import { useTell } from './useTell';

/** Opens my chat with somebody. The shared guest account cannot write, so there it says how to. */
export function useOpenPerson(show: ChatUi['show']) {
  const tell = useTell();
  return useCallback((userId: string) => {
    if (chatStore.get().guest) show({ kind: 'account', userId });
    else void tell(chatStore.openWith({ userId }));
  }, [show, tell]);
}
