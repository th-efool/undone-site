'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, RefreshCw } from 'lucide-react';
import { play, SPRING } from '@undone/notes-board/feel';
import { bloom, hop, toss } from '@/src/client/feel/bursts';
import type { Viewer } from '../../types';
import { ParticipantAvatar } from '../../components/ParticipantAvatar';
import { useRoomChat, type OptimisticChatMessage } from '../../hooks/useRoomChat';
import ui from '../../components/ui.module.css';
import { Widget } from './Widget';
import frame from './Widget.module.css';
import styles from './RoomChat.module.css';

const SAME_THOUGHT_MS = 5 * 60_000;
/** A message that is one gesture: a wave, a heart. */
const GESTURE = /^\p{Extended_Pictographic}[\u{FE0F}\u{1F3FB}-\u{1F3FF}]*$/u;

export interface RoomChatProps {
  open: boolean;
  onClose: () => void;
  viewer: Viewer;
  channelId?: string | null;
  streamGeneration?: number;
  /** People whose messages are not shown, because one blocked the other. */
  hiddenUserIds?: string[];
  /** Reports the newest message, for the unread dot. */
  onLatestMessage?: (id: string, sentAt: string, mine: boolean, said?: { author: string; text: string }) => void;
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

  const waveRef = useRef<HTMLButtonElement>(null);
  const lastSent = useRef(-1000);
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
    const words = latest?.content.trim();
    onLatestMessage?.(latestId, latestAt, latestIsMine, words && !GESTURE.test(words) ? { author: latest.authorId, text: words.length > 140 ? `${words.slice(0, 139)}…` : words } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a message is told once, by its id
  }, [onLatestMessage, latestId, latestAt, latestIsMine]);

  // What just came in slides up. A single wave is seen by everybody who is here, also with the chat closed.
  const [cameIn] = useState(() => new Date().toISOString());
  const seen = useRef<string | null>(null);
  const text = latest?.content.trim() ?? '';
  const author = latest?.authorId;
  const pending = latest?.deliveryStatus === 'pending';
  useEffect(() => {
    if (!latestId || !latestAt || latestAt < cameIn || seen.current === latestAt) return;
    // My own arrives a second time, once it is saved.
    if (latestIsMine && !pending) return;
    seen.current = latestAt;
    const line = feedRef.current?.lastElementChild;
    play(line, [{ translate: '0 26px', opacity: 0 }, { translate: '0 0', opacity: 1 }], 340, SPRING);
    if (!GESTURE.test(text)) return;
    const face = [...document.querySelectorAll<HTMLElement>('[data-face]')].find((one) => one.dataset.face === author) ?? document.querySelector('[data-dock-for="people"]');
    if (!face) return;
    const { left, top, width, height } = face.getBoundingClientRect();
    const at = { x: left + width / 2, y: top + height / 2 };
    const greet = () => { hop(face); bloom(text, at.x, Math.max(at.y, 120)); };
    const from = waveRef.current?.offsetParent ? waveRef.current.getBoundingClientRect() : null;
    if (latestIsMine && from) toss(text, from, at, greet); else greet();
  }, [latestId, latestAt, latestIsMine, pending, cameIn, text, author]);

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
    lastSent.current = performance.now();
  };
  // The wave stands where the arrow was: a second press on that is no wave.
  const wave = () => { if (performance.now() - lastSent.current > 700) send('👋'); };

  return (
    <Widget
      id="chat"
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
          {draft.trim() || messages.length === 0 ? (
            <button type="submit" aria-label="Send message" disabled={!draft.trim()}><ArrowUp size={20} strokeWidth={2} aria-hidden="true" /></button>
          ) : (
            <button ref={waveRef} type="button" className={styles.wave} aria-label="Wave to the room" title="Wave to the room" onClick={wave}><span aria-hidden="true">👋</span></button>
          )}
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
                <p className={styles.body} data-gesture={GESTURE.test(message.content.trim()) || undefined} data-pending={message.deliveryStatus === 'pending' || undefined}>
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
