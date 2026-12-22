import { useEffect, useMemo, useState } from 'react';
import { messagesRepository } from '@/src/client/repositories/messagesRepository';
import { matchesSearch, type UseMessageResult } from '@/src/modules/messaging/client/message/hooks/useMessage';
import type { ConversationPreview } from '@/src/modules/messaging/client/message/models';
import { formatMessageTime } from '@/src/modules/messaging/client/message/utils/communityMapping';

type LastMessage = Pick<ConversationPreview, 'sender' | 'preview' | 'lastMessageAt'>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** "10:24 AM" today, then "Yesterday", the weekday, and the date. */
export function formatInboxTime(iso: string | undefined, now = new Date()): string {
  if (!iso) return '';
  const date = new Date(iso);
  const startOfDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (days <= 0) return formatMessageTime(iso);
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString('en-US', { weekday: 'long' });
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Communities and direct messages in one list: pinned first, then newest, with the model's filter and search applied. */
export function useInbox({ allConversations, conversationFilter, searchQuery, view }: UseMessageResult) {
  const [lastMessages, setLastMessages] = useState<Record<string, LastMessage>>({});

  // /api/community carries no last message, so read it from the channel each row opens.
  const channelKey = allConversations
    .filter((item) => item.kind === 'community' && item.channelId)
    .map((item) => item.channelId)
    .join(',');

  useEffect(() => {
    if (!channelKey || view !== 'landing') return;
    let active = true;
    channelKey.split(',').forEach(async (channelId) => {
      const latest = (await messagesRepository.fetchChannelMessages(channelId, 1)).at(-1);
      if (!active || !latest) return;
      setLastMessages((previous) => ({
        ...previous,
        [channelId]: {
          sender: latest.author.name || latest.author.username || '',
          preview: latest.content,
          lastMessageAt: latest.createdAt,
        },
      }));
    });
    return () => {
      active = false;
    };
  }, [channelKey, view]);

  const conversations = useMemo(
    () =>
      allConversations.map((item) => {
        const latest = item.kind === 'community' && item.channelId ? lastMessages[item.channelId] : undefined;
        return latest ? { ...item, ...latest } : item;
      }),
    [allConversations, lastMessages],
  );

  const rows = useMemo(
    () =>
      conversations
        .filter((item) => {
          if (conversationFilter === 'unread') return Boolean(item.unreadCount);
          if (conversationFilter === 'pinned') return Boolean(item.pinned);
          return conversationFilter === 'all' || item.kind === conversationFilter;
        })
        .filter((item) => matchesSearch(item, searchQuery))
        .sort(
          (a, b) =>
            Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
            (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? ''),
        ),
    [conversations, conversationFilter, searchQuery],
  );

  return { rows, unread: conversations.filter((item) => item.unreadCount) };
}
