import { useState } from 'react';
import { Bell, BellOff, Pin, PinOff } from 'lucide-react';
import { ChatAvatar, ContextMenu } from '@/src/modules/messaging/client/message/components/shared';
import { useLongPress } from '@/src/modules/messaging/client/message/hooks/useLongPress';
import type { ConversationPreview } from '@/src/modules/messaging/client/message/models';
import { formatInboxTime } from './useInbox';
import styles from './MessageMobile.module.css';

interface Props {
  conversation: ConversationPreview;
  onOpen(): void;
  onTogglePin(): void;
  onToggleMute(): void;
}

export function InboxRow({ conversation, onOpen, onTogglePin, onToggleMute }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const longPress = useLongPress(() => setMenuOpen(true));
  const { name, avatar, kind, sender, preview, unreadCount = 0, pinned, mutedUntil, lastMessageAt } = conversation;
  // A direct chat has one other person; a community or group needs to say who wrote.
  const showSender = Boolean(lastMessageAt && sender && sender !== name);

  return (
    <li>
      <button
        type="button"
        className={styles.row}
        onClick={onOpen}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
        {...longPress}
      >
        <ChatAvatar src={avatar} name={name} square={kind === 'community'} />
        <span className={styles.rowText}>
          <span className={styles.rowName}>{name}</span>
          <span className={styles.rowPreview}>{showSender ? `${sender}: ${preview}` : preview}</span>
        </span>
        <span className={styles.rowMeta}>
          <time dateTime={lastMessageAt}>{formatInboxTime(lastMessageAt)}</time>
          <span className={styles.rowState}>
            {mutedUntil && <BellOff size={16} aria-label="Muted" />}
            {pinned && <Pin size={16} aria-label="Pinned" />}
            {unreadCount > 0 && (
              <b className={styles.badge} data-muted={Boolean(mutedUntil)} aria-label={`${unreadCount} unread`}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </b>
            )}
          </span>
        </span>
      </button>
      {menuOpen && (
        <ContextMenu
          items={[
            { label: pinned ? 'Unpin' : 'Pin to top', icon: pinned ? <PinOff size={18} /> : <Pin size={18} />, onClick: onTogglePin },
            { label: mutedUntil ? 'Unmute' : 'Mute', icon: mutedUntil ? <Bell size={18} /> : <BellOff size={18} />, onClick: onToggleMute },
          ]}
          x={0}
          y={0}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </li>
  );
}
