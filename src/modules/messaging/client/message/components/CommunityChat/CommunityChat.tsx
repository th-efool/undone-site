import { useEffect, useRef, useState } from 'react';

import type { CommunityChatModel, ReplyContext } from '../../models';
import { ChannelTabs } from './components/ChannelTabs/ChannelTabs';
import { CommunityHeader } from './components/CommunityHeader/CommunityHeader';
import { CommunitySidebar } from './components/CommunitySidebar/CommunitySidebar';
import { MessageComposer } from './components/MessageComposer/MessageComposer';
import { MessageTimeline } from './components/MessageTimeline/MessageTimeline';
import { PinnedBanner } from './components/PinnedBanner/PinnedBanner';
import { TypingIndicator } from '../shared/TypingIndicator/TypingIndicator';
import styles from './CommunityChat.module.css';

interface Props {
  community: CommunityChatModel;
  draft: string;
  scrollTop: number;
  onBack(): void;
  onDraftChange(value: string): void;
  onScrollChange(scrollTop: number): void;
  onSend(): void;
  onReaction(messageId: string, emoji: string): void;
  onUpload(file: File, kind: 'image' | 'pdf' | 'file' | 'video' | 'audio'): void;
  onSelectChannel?(channelId: string): void;
  // Batch C/D: Reply, typing indicator
  replyBanner?: ReplyContext | null;
  onReplyDismiss?(): void;
  onReply?(messageId: string, senderName: string, previewText: string, senderAvatar?: string): void;
  isTyping?: boolean;
  typingUsernames?: string[];
  onRetry?(messageId: string): void;
  onDeleteMessage?(messageId: string): void;
  /** Account-level mute, offered in the mobile about sheet */
  muted: boolean;
  onToggleMuted(): void;
}

export function CommunityChat({
  community,
  draft,
  scrollTop,
  onBack,
  onDraftChange,
  onScrollChange,
  onSend,
  onReaction,
  onUpload,
  onSelectChannel,
  replyBanner,
  onReplyDismiss,
  onReply,
  isTyping = false,
  typingUsernames = [],
  onRetry,
  onDeleteMessage,
  muted,
  onToggleMuted,
}: Props) {
  const [aboutOpen, setAboutOpen] = useState(false);
  const [dismissedPinned, setDismissedPinned] = useState(false);
  const [mutedChannels, setMutedChannels] = useState<ReadonlySet<string>>(new Set());
  const shellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aboutOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAboutOpen(false);
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-about-panel]') && !target.closest('[data-about-toggle]'))
        setAboutOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [aboutOpen]);

  const handleDismissPinned = () => {
    setDismissedPinned(true);
  };

  const handleToggleMute = (channelId: string) => {
    setMutedChannels((prev) => {
      const next = new Set(prev);
      if (next.has(channelId)) {
        next.delete(channelId);
      } else {
        next.add(channelId);
      }
      return next;
    });
  };

  const processedChannels = community.channels.map((ch) =>
    mutedChannels.has(ch.id) ? { ...ch, unreadCount: undefined } : ch
  );

  return (
    <div
      className={styles.community}
      ref={shellRef}
    >
      <main className={styles.main}>
        <CommunityHeader
          community={community}
          onBack={onBack}
          aboutOpen={aboutOpen}
          onToggleAbout={() => setAboutOpen((open) => !open)}
        />
        <ChannelTabs
          channels={processedChannels}
          selectedChannel={community.selectedChannel}
          onSelectChannel={onSelectChannel}
        />
        {!dismissedPinned && community.pinnedAnnouncement?.title && (
          <PinnedBanner
            pinned={community.pinnedAnnouncement}
            onDismiss={handleDismissPinned}
          />
        )}
        <MessageTimeline
          messages={community.messages}
          scrollTop={scrollTop}
          onScrollChange={onScrollChange}
          onReaction={onReaction}
          onReply={onReply}
          onRetry={onRetry}
          onDeleteMessage={onDeleteMessage}
        />
        <MessageComposer
          value={draft}
          onChange={onDraftChange}
          onSend={onSend}
          onUpload={onUpload}
          replyBanner={replyBanner}
          onReplyDismiss={onReplyDismiss}
          channelName={community.selectedChannel}
        />
        {isTyping && (
          <div className={styles.typing}>
            <TypingIndicator usernames={typingUsernames} />
          </div>
        )}
      </main>
      {aboutOpen && (
        <CommunitySidebar
          community={community}
          mutedChannels={mutedChannels}
          onToggleMute={handleToggleMute}
          muted={muted}
          onToggleMuted={onToggleMuted}
          onClose={() => setAboutOpen(false)}
        />
      )}
    </div>
  );
}
