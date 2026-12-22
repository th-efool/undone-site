'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Crown, MoreHorizontal, RefreshCw, Send, Smile, UserPlus } from 'lucide-react';
import type { RoomParticipantView, Viewer } from '../../types';
import { ParticipantAvatar } from '../../components/ParticipantAvatar';
import { RoomBans } from './RoomBans';
import ParticipantActionsMenu from './ParticipantActionsMenu';
import { useRoomChat } from '../../hooks/useRoomChat';
import { copyRoomLink } from '../../utils/copyRoomLink';
import styles from './RoomSocial.module.css';

interface Props {
  participants: RoomParticipantView[];
  viewer: Viewer;
  onOpenPeople: (trigger: HTMLElement) => void;
  onNotify: (text: string) => void;
  showPeople?: boolean;
  roomSlug?: string;
  canManageParticipants?: boolean;
  /** Room revision, needed to offer an ownership transfer from the roster. */
  roomRevision?: number;
  onRosterMutated?: () => void;
  cohortTitle?: string | null;
  channelId?: string | null;
  streamGeneration?: number;
  /** Phone chat sheet: keeps the newest message in view and reports it for the unread dot. */
  onLatestMessage?: (id: string, sentAt: string, mine: boolean) => void;
}

export default function RoomSocial({
  participants,
  viewer,
  onOpenPeople,
  onNotify,
  showPeople = true,
  roomSlug,
  canManageParticipants = false,
  roomRevision,
  onRosterMutated,
  cohortTitle,
  channelId,
  streamGeneration = 1,
  onLatestMessage,
}: Props) {
  const [draft, setDraft] = useState('');
  const {
    messages,
    isLoading,
    sendMessage,
    retryMessage,
    refreshMessages,
  } = useRoomChat({
    channelId,
    streamGeneration,
    enabled: Boolean(channelId),
  });

  const feedRef = useRef<HTMLDivElement>(null);
  const pinnedToEnd = useRef(true);
  const latest = messages[messages.length - 1];
  const latestId = latest?.id;
  const latestAt = latest?.createdAt;
  const latestIsMine = latest?.authorId === viewer.userId;
  useEffect(() => {
    if (!onLatestMessage || !latestId || !latestAt) return;
    // Reading older messages is not interrupted by someone else's new one.
    const feed = feedRef.current;
    if (feed && (pinnedToEnd.current || latestIsMine)) feed.scrollTop = feed.scrollHeight;
    onLatestMessage(latestId, latestAt, latestIsMine);
  }, [onLatestMessage, latestId, latestAt, latestIsMine]);

  // Opening the keyboard shrinks the list: keep its end in view.
  const followsEnd = Boolean(onLatestMessage);
  useEffect(() => {
    const feed = feedRef.current;
    if (!followsEnd || !feed || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (pinnedToEnd.current) feed.scrollTop = feed.scrollHeight;
    });
    observer.observe(feed);
    return () => observer.disconnect();
  }, [followsEnd]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;

    void sendMessage(text);
    setDraft('');
  };

  // Build the list of participants to display, ensuring current viewer is at top
  const sortedParticipants = [...participants].sort((a, b) => {
    if (a.isCurrentUser) return -1;
    if (b.isCurrentUser) return 1;
    return 0;
  });

  return (
    <aside className={styles.social} aria-label="Room community">
      {showPeople && (
        <section className={styles.peopleCard} aria-label="People in room">
          <header className={styles.cardHeader}>
            <span className={styles.cardTitle}>People · {participants.length}</span>
            <button
              type="button"
              className={styles.moreBtn}
              aria-label="View all participants"
              title="View all participants"
              onClick={(e) => onOpenPeople(e.currentTarget)}
            >
              <MoreHorizontal size={18} />
            </button>
          </header>

          {canManageParticipants && roomSlug && <RoomBans slug={roomSlug} />}
          <ul className={styles.roster}>
            {sortedParticipants.slice(0, 3).map((person) => {
              const isOwner = person.role === 'OWNER';
              const isMod = person.role === 'MODERATOR';
              const isHost = person.role === 'HOST' || (person.isAdmin && !person.role && !isOwner);
              const isCurrent = person.isCurrentUser;
              const nameDisplay = isCurrent ? 'You' : person.displayName;

              return (
                <li key={person.userId} className={styles.rosterItem}>
                  <ParticipantAvatar
                    name={person.displayName}
                    src={person.avatarUrl}
                    size={38}
                  />
                  <div className={styles.personDetails}>
                    <div className={styles.personHeader}>
                      <span className={styles.personName}>{nameDisplay}</span>
                      {isOwner && (
                        <span className={styles.hostBadge} title="Room owner">
                          (Owner) <Crown size={12} className={styles.crownIcon} />
                        </span>
                      )}
                      {isMod && (
                        <span className={styles.hostBadge} style={{ color: '#38bdf8' }} title="Room moderator">
                          (Mod)
                        </span>
                      )}
                      {isHost && (
                        <span className={styles.hostBadge} title="Room host">
                          (Host) <Crown size={12} className={styles.crownIcon} />
                        </span>
                      )}
                    </div>
                    <p className={styles.personGoal}>
                      {person.publicGoal || 'Focusing'}
                    </p>
                  </div>
                  {canManageParticipants && roomSlug && !isCurrent && !isOwner && (
                    <ParticipantActionsMenu
                      roomSlug={roomSlug}
                      targetUserId={person.userId}
                      targetName={person.displayName}
                      targetRole={person.role}
                      canManageRoles={viewer.capabilities?.canManageRoles}
                      canManageParticipants={canManageParticipants}
                      capabilities={viewer.capabilities}
                      roomRevision={roomRevision}
                      onActionSuccess={(msg) => onNotify(msg)}
                      onActionError={(err) => onNotify(`Error: ${err}`)}
                      onRosterMutated={onRosterMutated}
                    />
                  )}
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            className={styles.inviteBtn}
            onClick={() => void copyRoomLink(roomSlug, cohortTitle, onNotify)}
          >
            <UserPlus size={16} aria-hidden="true" />
            <span>Invite people</span>
          </button>
        </section>
      )}

      <section className={styles.chatCard} aria-label="Room chat">
        <header className={styles.cardHeader}>
          <span className={styles.cardTitle}>Chat</span>
          <button
            type="button"
            className={styles.moreBtn}
            aria-label="Refresh messages"
            title="Refresh messages"
            onClick={() => void refreshMessages()}
          >
            {showPeople ? <MoreHorizontal size={18} /> : <RefreshCw size={18} />}
          </button>
        </header>

        <div
          ref={feedRef}
          onScroll={(e) => {
            const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
            pinnedToEnd.current = scrollHeight - scrollTop - clientHeight < 80;
          }}
          className={styles.messageFeed} role="log" aria-label="Chat messages">
          {messages.length === 0 ? (
            <div className={styles.emptyChat}>
              {isLoading ? 'Loading chat...' : 'No messages yet. Say hello!'}
            </div>
          ) : (
            messages.map((msg) => {
              const isCurrentUser =
                Boolean(viewer.userId) &&
                (msg.authorId === viewer.userId || msg.author?.id === viewer.userId);
              const senderName = isCurrentUser
                ? 'You'
                : msg.author?.name || msg.author?.username || 'Participant';
              const avatarSrc = isCurrentUser
                ? viewer.avatarUrl || msg.author?.image
                : msg.author?.image;
              const timeDisplay = msg.createdAt
                ? new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : '';

              return (
                <div key={msg.id} className={styles.messageRow}>
                  <ParticipantAvatar
                    name={senderName === 'You' ? viewer.displayName : senderName}
                    src={avatarSrc}
                    size={32}
                  />
                  <div className={styles.messageContent}>
                    <div className={styles.messageMeta}>
                      <strong className={styles.senderName}>{senderName}</strong>
                      <time className={styles.messageTime}>{timeDisplay}</time>
                      {msg.deliveryStatus === 'pending' && (
                        <span className={styles.statusPending}>(sending...)</span>
                      )}
                    </div>
                    <p className={styles.messageBody}>{msg.content}</p>
                    {msg.reactions?.map(r => <span key={r.emoji}>{r.emoji} {r.count} </span>)}
                    {msg.deliveryStatus === 'failed' && (
                      <div className={styles.statusFailed}>
                        <span>Failed to send</span>
                        {msg.clientRequestId && (
                          <button
                            type="button"
                            className={styles.retryBtn}
                            onClick={() => void retryMessage(msg.clientRequestId!)}
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form className={styles.composerForm} onSubmit={handleSendMessage}>
          <input
            type="text"
            className={styles.composerInput}
            aria-label="Write a message"
            placeholder="Write a message..."
            maxLength={500}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button
            type="button"
            className={styles.emojiBtn}
            aria-label="Insert emoji"
            title="Insert emoji"
            onClick={() => setDraft((prev) => prev + ' 👋')}
          >
            <Smile size={18} />
          </button>
          <button
            type="submit"
            className={styles.sendBtn}
            aria-label="Send message"
            disabled={!draft.trim()}
          >
            <Send size={16} />
          </button>
        </form>
      </section>
    </aside>
  );
}
