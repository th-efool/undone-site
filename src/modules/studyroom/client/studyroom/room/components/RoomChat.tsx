'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, RefreshCw } from 'lucide-react';
import type { Viewer } from '../../types';
import { ParticipantAvatar } from '../../components/ParticipantAvatar';
import { useRoomChat, type OptimisticChatMessage } from '../../hooks/useRoomChat';
import ui from '../../components/ui.module.css';
import { Widget } from './Widget';
import frame from './Widget.module.css';
import styles from './RoomChat.module.css';

const SAME_THOUGHT_MS = 5 * 60_000;

export interface RoomChatProps {
  open: boolean;
  onClose: () => void;
  viewer: Viewer;
  channelId?: string | null;
  streamGeneration?: number;
  /** People whose messages are not shown, because one blocked the other. */
  hiddenUserIds?: string[];
  /** Reports the newest message, for the unread dot. */
  onLatestMessage?: (id: string, sentAt: string, mine: boolean) => void;
}

/** Consecutive messages by one person within a few minutes read as one block. */
function continues(message: OptimisticChatMessage, previous?: OptimisticChatMessage): boolean {
  return (
    previous?.authorId === message.authorId &&
    Date.parse(message.createdAt) - Date.parse(previous.createdAt) < SAME_THOUGHT_MS
  );
}

export function RoomChat({ open, onClose, viewer, channelId, streamGeneration = 1, hiddenUserIds, onLatestMessage }: RoomChatProps) {
  const [draft, setDraft] = useState('');
  const { messages: written, isLoading, error, sendMessage, retryMessage, refreshMessages } = useRoomChat({
    channelId,
    streamGeneration,
    enabled: Boolean(channelId),
  });

  const messages = hiddenUserIds?.length ? written.filter(({ authorId }) => !hiddenUserIds.includes(authorId)) : written;

  const feedRef = useRef<HTMLDivElement>(null);
  const pinnedToEnd = useRef(true);
  const latest = messages[messages.length - 1];
  const latestId = latest?.id;
  const latestAt = latest?.createdAt;
  const latestIsMine = latest?.authorId === viewer.userId;

  useEffect(() => {
    if (!latestId || !latestAt) return;
    // Reading older messages is not interrupted by someone else's new one.
    const feed = feedRef.current;
    if (feed && (pinnedToEnd.current || latestIsMine)) feed.scrollTop = feed.scrollHeight;
    onLatestMessage?.(latestId, latestAt, latestIsMine);
  }, [onLatestMessage, latestId, latestAt, latestIsMine]);

  // Without a live connection nothing arrives by itself, so opening the chat always catches up.
  useEffect(() => {
    if (open) void refreshMessages();
  }, [open, refreshMessages]);

  // Opening the keyboard shrinks the list: keep its end in view.
  useEffect(() => {
    const feed = feedRef.current;
    if (!feed || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (pinnedToEnd.current) feed.scrollTop = feed.scrollHeight;
    });
    observer.observe(feed);
    return () => observer.disconnect();
  }, []);

  const send = (text: string) => {
    if (!text.trim()) return;
    void sendMessage(text.trim());
    setDraft('');
  };

  return (
    <Widget
      title="Chat"
      open={open}
      onClose={onClose}
      wide
      action={
        <button
          type="button"
          className={frame.icon}
          aria-label="Refresh messages"
          title="Refresh messages"
          disabled={isLoading}
          onClick={() => void refreshMessages()}
        >
          <RefreshCw size={18} strokeWidth={1.6} aria-hidden="true" />
        </button>
      }
      footer={channelId &&
        <form
          className={styles.composer}
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <input
            type="text"
            className={ui.input}
            aria-label="Write a message"
            placeholder="Message the room"
            maxLength={500}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
          />
          <button type="submit" aria-label="Send message" disabled={!draft.trim()}>
            <ArrowUp size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        </form>
      }
    >
      <div
        ref={feedRef}
        className={styles.feed}
        role="log"
        aria-label="Chat messages"
        onScroll={(e) => {
          const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
          pinnedToEnd.current = scrollHeight - scrollTop - clientHeight < 80;
        }}
      >
        {error && (
          <p className={ui.error} role="alert">
            Messages could not be loaded. Refresh to try again.
          </p>
        )}
        {messages.length === 0 && !error ? (
          <div className={styles.empty}>
            <p className={ui.note}>{isLoading ? 'Loading messages' : channelId ? 'Nobody has said anything yet.' : 'Chat is for people with an account.'}</p>
            {!isLoading && channelId && (
              <button type="button" className={ui.secondary} onClick={() => send('👋')}>
                Send a wave
              </button>
            )}
          </div>
        ) : (
          messages.map((message, index) => {
            const isMine = message.authorId === viewer.userId;
            const name = isMine ? viewer.displayName : message.author?.name || message.author?.username || 'Participant';
            const isContinued = continues(message, messages[index - 1]);
            return (
              <div key={message.id} className={styles.message} data-continued={isContinued || undefined}>
                {!isContinued && (
                  <>
                    <ParticipantAvatar name={name} src={isMine ? viewer.avatarUrl : message.author?.image} size={32} />
                    <p className={styles.meta}>
                      <strong>{isMine ? 'You' : name}</strong>
                      <time dateTime={message.createdAt}>
                        {new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                      </time>
                    </p>
                  </>
                )}
                <p className={styles.body} data-pending={message.deliveryStatus === 'pending' || undefined}>
                  {message.content}
                </p>
                {message.reactions && message.reactions.length > 0 && (
                  <p className={styles.reactions}>
                    {message.reactions.map((r) => (
                      <span key={r.emoji}>
                        {r.emoji} {r.count}
                      </span>
                    ))}
                  </p>
                )}
                {message.deliveryStatus === 'failed' && (
                  <p className={styles.failed}>
                    Not sent
                    {message.clientRequestId && (
                      <button type="button" onClick={() => void retryMessage(message.clientRequestId!)}>
                        Try again
                      </button>
                    )}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>
    </Widget>
  );
}

export default RoomChat;
