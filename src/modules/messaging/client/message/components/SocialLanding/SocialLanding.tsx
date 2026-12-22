import { Center } from '../Center/Center';
import { ChatPane } from '../ChatPane/ChatPane';
import { LeftSidebar } from '../LeftSidebar/LeftSidebar';
import { RightSidebar } from '../RightSidebar/RightSidebar';
import { useMessage } from '../../hooks';
import styles from './SocialLanding.module.css';

interface Props {
  message: ReturnType<typeof useMessage>;
}

export function SocialLanding({ message }: Props) {
  return (
    <div className={styles.landing}>
      <LeftSidebar
        tabs={message.sidebarTabs}
        filters={message.conversationFilters}
        selectedTab={message.selectedSidebarTab}
        selectedFilter={message.conversationFilter}
        conversations={message.conversations}
        dmConversations={message.conversations.filter((c) => c.kind === 'dm')}
        searchQuery={message.searchQuery}
        onTabChange={message.actions.setSelectedSidebarTab}
        onFilterChange={message.actions.setConversationFilter}
        onSelectConversation={message.actions.selectConversation}
        onCreateDirectConversation={message.actions.createDirectConversation}
        onCreateGroupConversation={message.actions.createGroupConversation}
        onSearchClear={() => message.actions.setSearchQuery('')}
        onMarkAllRead={message.actions.markAllRead}
        onGoHome={message.actions.backToLanding}
        isHome={message.view === 'landing'}
      />

      <ChatPane message={message} onBack={message.actions.backToLanding} />

      {message.view === 'landing' && (
        <>
          <Center
            query={message.searchQuery}
            liveSessions={message.liveSessions}
            recentMessages={message.recentMessages}
            onSearchChange={message.actions.setSearchQuery}
          />
          <RightSidebar
            upcomingEvents={message.upcomingEvents}
            friendsOnline={message.friendsOnline}
          />
        </>
      )}
    </div>
  );
}
