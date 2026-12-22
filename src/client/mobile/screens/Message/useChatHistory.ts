import { useCallback, useEffect } from 'react';
import type { UseMessageResult } from '@/src/modules/messaging/client/message/hooks/useMessage';
import type { ConversationPreview } from '@/src/modules/messaging/client/message/models';

/** Enough of a conversation to select it by id; the loaded list supplies the rest. */
export function directChat(id: string): ConversationPreview {
  return { id, kind: 'dm', name: '', avatar: '', sender: '', preview: '', timestamp: '' };
}

/**
 * An open chat is a history entry, so the device back button returns to the inbox.
 * It uses the ?community= link the desktop page already reads (useMessage opens it) and adds ?dm=.
 */
export function useChatHistory({ selectConversation, backToLanding }: UseMessageResult['actions']) {
  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const dmId = params.get('dm');
      if (dmId) selectConversation(directChat(dmId));
      else if (!params.has('community')) backToLanding();
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, [selectConversation, backToLanding]);

  const openChat = useCallback(
    (conversation: ConversationPreview) => {
      const { kind, id } = conversation;
      window.history.pushState({ openedFromInbox: true }, '', `/message?${kind}=${encodeURIComponent(id)}`);
      selectConversation(conversation);
    },
    [selectConversation],
  );

  const closeChat = useCallback(() => {
    if (window.history.state?.openedFromInbox) {
      window.history.back();
      return;
    }
    // Opened by a direct link: there is no inbox entry to go back to.
    window.history.replaceState(null, '', '/message');
    backToLanding();
  }, [backToLanding]);

  return { openChat, closeChat };
}
