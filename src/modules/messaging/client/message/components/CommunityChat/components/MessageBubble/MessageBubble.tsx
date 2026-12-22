import Image from 'next/image';
import { useEffect, useState } from 'react';
import { Check, Copy, MoreHorizontal, Reply, RotateCcw, SmilePlus, Trash2 } from 'lucide-react';
import { reactionEmojis } from '../../../../constants';
import { useLongPress } from '../../../../hooks/useLongPress';
import { CommunityMessage } from '../../../../models';
import { ChatAvatar, ContextMenu } from '../../../shared';
import { AvatarConnector } from '../AvatarConnector/AvatarConnector';
import { InReplyTo } from '../InReplyTo/InReplyTo';
import { MessageAttachment } from '../MessageAttachment/MessageAttachment';
import { ReactionBar } from '../ReactionBar/ReactionBar';
import { ReplyPreview } from '../ReplyPreview/ReplyPreview';
import styles from './MessageBubble.module.css';

const quickEmojis = ['❤️', '👍', '🔥'];

interface Props {
  message: CommunityMessage;
  isAdjacentReply?: boolean;
  hasAdjacentReplyBelow?: boolean;
  /** Follows a message from the same person: the mobile layout drops the repeated avatar and name */
  isContinuation?: boolean;
  onReaction(messageId: string, emoji: string): void;
  onReply?(messageId: string, senderName: string, previewText: string, senderAvatar?: string): void;
  onRetry?(messageId: string): void;
  onDeleteMessage?(messageId: string): void;
}

export function MessageBubble({ message, isAdjacentReply = false, hasAdjacentReplyBelow = false, isContinuation = false, onReaction, onReply, onRetry, onDeleteMessage }: Props) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [cardHovered, setCardHovered] = useState(false);

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  const longPress = useLongPress((point) => setContextMenu(point));
  const isDeleted = message.badge === 'deleted';
  const isDelivered = (message.status ?? 'sent') === 'sent' && !isDeleted;

  const handleCopy = () => {
    if (message.body) {
      navigator.clipboard.writeText(message.body);
    }
  };

  const react = (emoji: string) => {
    onReaction(message.id, emoji);
    setPickerOpen(false);
  };

  useEffect(() => {
    if (!pickerOpen) return;
    const handleGlobalClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(`.${styles.reactWrap}`)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('click', handleGlobalClick);
    return () => document.removeEventListener('click', handleGlobalClick);
  }, [pickerOpen]);

  return (
    <article
      id={`msg-${message.id}`}
      className={[
        styles.message,
        isAdjacentReply && styles.adjacentReply,
        message.isOwn && styles.own,
        isContinuation && styles.continuation,
        isDeleted && styles.deleted,
      ].filter(Boolean).join(' ')}
      onContextMenu={handleContextMenu}
    >
      <div className={styles.avatarWrap}>
        {isAdjacentReply && <AvatarConnector type="top" />}
        {message.replyTo && !isAdjacentReply && (
          <>
            <Image width={400} height={300}
              className={`${styles.desaturatedAvatar} ${cardHovered ? styles.desaturatedAvatarHover : ''}`}
              src={message.replyTo.authorAvatar}
              alt=""
             />
            <div className={`${styles.threadLine} ${cardHovered ? styles.threadLineHover : ''}`} />
          </>
        )}
        <Image width={400} height={300} className={styles.avatar} src={message.author.avatar} alt=""  />
        <ChatAvatar src={message.author.avatar} name={message.author.name} />
        {hasAdjacentReplyBelow && <AvatarConnector type="bottom" />}
      </div>

      <div className={styles.content} {...longPress}>
        {/* Non-adjacent reply inline reference row (aligned with top 20px faded avatar) */}
        {message.replyTo && !isAdjacentReply && (
          <InReplyTo
            messageId={message.replyTo.messageId}
            authorName={message.replyTo.authorName}
            authorAvatar={message.replyTo.authorAvatar}
            previewText={message.replyTo.previewText}
            onHoverChange={setCardHovered}
          />
        )}

        <div className={styles.meta}>
          <strong>{message.author.name}</strong>
          {message.badge && <span>{message.badge}</span>}
          <time>{message.timestamp}</time>
          {message.status === 'sending' && (
            <span className={styles.statusSending} title="Sending..." aria-label="Sending">⏳</span>
          )}
          {message.status === 'failed' && (
            <button
              type="button"
              className={styles.statusFailed}
              title="Failed to send. Click to retry."
              aria-label="Retry message"
              onClick={onRetry ? () => onRetry(message.id) : undefined}
              style={{
                background: 'none',
                border: 'none',
                cursor: onRetry ? 'pointer' : 'default',
                padding: 0,
                font: 'inherit',
                color: 'inherit',
              }}
            >
              ⚠️ Failed {onRetry ? '(retry)' : ''}
            </button>
          )}
          {message.isOwn && isDelivered && <Check size={14} className={styles.sentIcon} aria-label="Sent" />}
        </div>

        <div className={styles.body}>
          {message.body && <p>{message.body}</p>}

          {message.attachment && <MessageAttachment attachment={message.attachment} />}
        </div>

        {message.reactions && (
          <ReactionBar reactions={message.reactions} onReaction={react} />
        )}

        {message.replies && <ReplyPreview reply={message.replies} />}
      </div>

      {/* ── Discord-style floating action bar – top-right corner of message ── */}
      <div className={styles.actionBar} onClick={(e) => e.stopPropagation()}>
        {quickEmojis.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className={styles.actionBtn}
            aria-label={`React with ${emoji}`}
            onClick={() => react(emoji)}
          >
            {emoji}
          </button>
        ))}

        <span className={styles.actionDivider} />

        {/* Emoji picker */}
        <div className={styles.reactWrap}>
          <button
            type="button"
            className={styles.actionBtn}
            aria-label="More emojis"
            onClick={(e) => { e.stopPropagation(); setPickerOpen((o) => !o); }}
          >
            <SmilePlus size={15} />
          </button>

          {pickerOpen && (
            <div className={styles.emojiPicker}>
              <div className={styles.pickerHeader}>
                <span>Select Reaction</span>
                <button type="button" onClick={() => setPickerOpen(false)}>×</button>
              </div>
              <div className={styles.pickerGrid}>
                {reactionEmojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className={styles.pickerBtn}
                    onClick={() => react(emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <span className={styles.actionDivider} />

        {/* Reply Action Button with curved arrow icon */}
        {onReply && (
          <button
            type="button"
            className={styles.actionBtn}
            aria-label="Reply"
            onClick={() => onReply(message.id, message.author.name, message.body || '', message.author.avatar)}
          >
            <Reply size={15} />
          </button>
        )}

        {/* More */}
        <button
          type="button"
          className={styles.actionBtn}
          aria-label="More actions"
          onClick={(e) => { e.stopPropagation(); setContextMenu({ x: e.clientX, y: e.clientY }); }}
        >
          <MoreHorizontal size={15} />
        </button>
      </div>

      {contextMenu && (
        <ContextMenu
          items={[
            ...(onReply ? [{ label: 'Reply', icon: <Reply size={16} />, onClick: () => onReply?.(message.id, message.author.name, message.body || '', message.author.avatar) }] : []),
            ...(message.body ? [{ label: 'Copy', icon: <Copy size={16} />, kbd: '⌘C', onClick: handleCopy }] : []),
            { label: 'React', only: 'desktop', icon: <SmilePlus size={16} />, onClick: () => setPickerOpen(true) },
            ...(onRetry && message.status === 'failed' ? [{ label: 'Try again', only: 'mobile' as const, icon: <RotateCcw size={16} />, onClick: () => onRetry(message.id) }] : []),
            ...(onDeleteMessage && message.isOwn && isDelivered ? [{ label: 'Delete', only: 'mobile' as const, danger: true, icon: <Trash2 size={16} />, onClick: () => onDeleteMessage(message.id) }] : []),
          ]}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onReact={isDelivered ? react : undefined}
        />
      )}
    </article>
  );
}
