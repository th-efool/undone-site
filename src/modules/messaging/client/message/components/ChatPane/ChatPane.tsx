import { useState } from 'react';
import type { ReplyContext } from '../../models';
import type { UseMessageResult } from '../../hooks/useMessage';
import { CommunityChat } from '../CommunityChat/CommunityChat';
import { DMConversation } from '../DMConversation/DMConversation';

export const MUTE_UNTIL_TURNED_ON_HOURS = 24 * 365;

interface Props {
  message: UseMessageResult;
  onBack(): void;
}

/** The open community or direct chat, wired to the message model. Renders nothing on the landing view. */
export function ChatPane({ message, onBack }: Props) {
  // Batch C: Local reply context per view (avoids cross-contamination)
  const [communityReply, setCommunityReply] = useState<ReplyContext | null>(null);
  const [dmReply, setDmReply] = useState<ReplyContext | null>(null);

  const { actions, communityChat, dmConversation } = message;
  const isTyping = message.typingUsernames.length > 0;
  const isMuted = (id: string) =>
    Boolean(message.allConversations.find((item) => item.id === id)?.mutedUntil);
  const toggleMuted = (id: string) =>
    actions.muteConversation(id, isMuted(id) ? 0 : MUTE_UNTIL_TURNED_ON_HOURS);

  if (message.view === 'community') {
    return (
      <CommunityChat
        community={communityChat}
        draft={message.communityDraft}
        scrollTop={message.communityScrollTop}
        onBack={onBack}
        onDraftChange={(value) => actions.setDraft(communityChat.id, value)}
        onScrollChange={(scrollTop) => actions.setConversationScroll(communityChat.id, scrollTop)}
        onSend={() => {
          actions.sendCommunityMessage(communityChat.id, communityReply);
          setCommunityReply(null);
        }}
        onReaction={(messageId, emoji) =>
          actions.toggleCommunityReaction(communityChat.id, messageId, emoji)
        }
        onUpload={(file, kind) => actions.uploadCommunityAttachment(communityChat.id, file, kind)}
        onSelectChannel={actions.setSelectedChannel}
        replyBanner={communityReply}
        onReplyDismiss={() => setCommunityReply(null)}
        onReply={(messageId, senderName, previewText, senderAvatar) =>
          setCommunityReply({ messageId, senderName, senderAvatar: senderAvatar || '/undone-logo.svg', previewText })
        }
        isTyping={isTyping}
        typingUsernames={message.typingUsernames}
        onRetry={(messageId) => actions.retryCommunityMessage(communityChat.id, messageId)}
        onDeleteMessage={(messageId) => actions.deleteCommunityMessage(messageId)}
        muted={isMuted(communityChat.id)}
        onToggleMuted={() => toggleMuted(communityChat.id)}
      />
    );
  }

  if (message.view === 'dm') {
    return (
      <DMConversation
        conversation={dmConversation}
        draft={message.dmDraft}
        scrollTop={message.dmScrollTop}
        onBack={onBack}
        onDraftChange={(value) => actions.setDraft(dmConversation.id, value)}
        onScrollChange={(scrollTop) => actions.setConversationScroll(dmConversation.id, scrollTop)}
        onSend={() => {
          actions.sendDMMessage(dmConversation.id, dmReply);
          setDmReply(null);
        }}
        onUpload={(file, kind) => actions.uploadDMAttachment(dmConversation.id, file, kind)}
        replyBanner={dmReply}
        onReplyDismiss={() => setDmReply(null)}
        onReply={(messageId, senderName, previewText, senderAvatar) =>
          setDmReply({ messageId, senderName, senderAvatar: senderAvatar || '/undone-logo.svg', previewText })
        }
        isTyping={isTyping}
        typingUsernames={message.typingUsernames}
        onRetry={(messageId) => actions.retryDMMessage(dmConversation.id, messageId)}
        onReaction={(messageId, emoji) =>
          actions.toggleCommunityReaction(dmConversation.id, messageId, emoji)
        }
        onDeleteMessage={(messageId) => actions.deleteDMMessage(dmConversation.id, messageId)}
        muted={isMuted(dmConversation.id)}
        onToggleMuted={() => toggleMuted(dmConversation.id)}
      />
    );
  }

  return null;
}
