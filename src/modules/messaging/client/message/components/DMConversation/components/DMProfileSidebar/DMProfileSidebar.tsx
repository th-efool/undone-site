import { X } from 'lucide-react';
import { DMConversationModel } from '../../../../models';
import { ChatAvatar, MuteToggle } from '../../../shared';
import { AboutCard } from '../AboutCard/AboutCard';
import { NotificationCard } from '../NotificationCard/NotificationCard';
import { QuickActions } from '../QuickActions/QuickActions';
import { ResourceList } from '../ResourceList/ResourceList';
import { UserHero } from '../UserHero/UserHero';
import styles from './DMProfileSidebar.module.css';
interface Props {
  conversation: DMConversationModel;
  /** Account-level mute, shown on mobile */
  muted: boolean;
  onToggleMuted(): void;
  onClose(): void;
}
export function DMProfileSidebar({ conversation, muted, onToggleMuted, onClose }: Props) {
  return (
    <aside
      className={styles.sidebar}
      data-about-panel
    >
      <button
        type="button"
        className={styles.close}
        onClick={onClose}
        aria-label="Close about panel"
      >
        <X size={18} />
      </button>
      <button
        type="button"
        className={`${styles.close} ${styles.desktopOnly}`}
        aria-label="Close profile"
      >
        <X size={22} />
      </button>
      <ChatAvatar src={conversation.user.avatar} name={conversation.user.name} className={styles.picture} />
      <UserHero user={conversation.user} />
      <MuteToggle muted={muted} onToggle={onToggleMuted} />
      <div className={styles.desktopOnly}>
        <QuickActions />
        <AboutCard user={conversation.user} />
        <ResourceList resources={conversation.resources} />
        <NotificationCard notifications={conversation.notifications} />
      </div>
    </aside>
  );
}
