'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { PenLine } from 'lucide-react';
import { SearchBar } from '@/src/client/components/global/SearchBar';
import { MUTE_UNTIL_TURNED_ON_HOURS } from '@/src/modules/messaging/client/message/components/ChatPane/ChatPane';
import { ComposeModal } from '@/src/modules/messaging/client/message/components/LeftSidebar/ComposeModal/ComposeModal';
import { SidebarFilters } from '@/src/modules/messaging/client/message/components/LeftSidebar/SidebarFilters/SidebarFilters';
import { inboxFilters } from '@/src/modules/messaging/client/message/constants';
import type { UseMessageResult } from '@/src/modules/messaging/client/message/hooks/useMessage';
import { ChatScreen } from './ChatScreen';
import { InboxRow } from './InboxRow';
import { directChat, useChatHistory } from './useChatHistory';
import { useInbox } from './useInbox';
import styles from './MessageMobile.module.css';

interface MessageMobileProps {
  model: UseMessageResult;
}

export function MessageMobile({ model: message }: MessageMobileProps) {
  const { actions, conversationFilter, searchQuery, selectedSidebarTab } = message;
  const [composing, setComposing] = useState(false);
  const { rows, unread } = useInbox(message);
  const { openChat, closeChat } = useChatHistory(actions);
  const chatOpen = message.view !== 'landing';

  return (
    <main className={`${styles.theme} ${styles.inbox}`} inert={chatOpen}>
      <header className={styles.header}>
        <span className={styles.brand}>Undone</span>
        <button type="button" className={styles.compose} aria-label="New message" onClick={() => setComposing(true)}>
          <PenLine size={19} strokeWidth={2.4} />
        </button>
      </header>
      <h1 className={styles.title}>Messages</h1>

      <SearchBar
        className={styles.search}
        value={searchQuery}
        onChange={actions.setSearchQuery}
        placeholder="Search communities, people"
        hideShortcut
      />
      <SidebarFilters
        tabs={[]}
        filters={inboxFilters}
        selectedTab={selectedSidebarTab}
        selectedFilter={conversationFilter}
        searchQuery={searchQuery}
        onTabChange={actions.setSelectedSidebarTab}
        onFilterChange={actions.setConversationFilter}
        onMarkAllRead={
          conversationFilter === 'unread' && unread.length > 0 ? () => actions.markRead(unread) : undefined
        }
      />

      {rows.length > 0 ? (
        <ul className={styles.rows}>
          {rows.map((conversation) => (
            <InboxRow
              key={conversation.id}
              conversation={conversation}
              onOpen={() => openChat(conversation)}
              onTogglePin={() => actions.togglePinConversation(conversation.id)}
              onToggleMute={() =>
                actions.muteConversation(conversation.id, conversation.mutedUntil ? 0 : MUTE_UNTIL_TURNED_ON_HOURS)
              }
            />
          ))}
        </ul>
      ) : (
        <EmptyInbox message={message} onCompose={() => setComposing(true)} />
      )}

      {chatOpen && <ChatScreen message={message} onBack={closeChat} />}

      {composing &&
        createPortal(
          <div className={styles.theme}>
            <ComposeModal
              onCreateDirect={actions.createDirectConversation}
              onCreateGroup={actions.createGroupConversation}
              onSelect={(id) => openChat(directChat(id))}
              onClose={() => setComposing(false)}
            />
          </div>,
          document.body,
        )}
    </main>
  );
}

function EmptyInbox({ message, onCompose }: { message: UseMessageResult; onCompose(): void }) {
  if (message.isLoadingCommunities || message.isLoadingConversations) {
    return <p className={styles.empty} role="status">Loading messages...</p>;
  }
  if (message.allConversations.length > 0) {
    const copy = message.searchQuery
      ? `Nothing matches "${message.searchQuery}".`
      : message.conversationFilter === 'unread'
        ? 'You are all caught up.'
        : 'Nothing here yet.';
    return <p className={styles.empty} role="status">{copy}</p>;
  }
  return (
    <div className={styles.empty} role="status">
      <strong>No messages yet</strong>
      <p>Join a cohort to talk with its community, or write to someone directly.</p>
      <button type="button" onClick={onCompose}>New message</button>
    </div>
  );
}
