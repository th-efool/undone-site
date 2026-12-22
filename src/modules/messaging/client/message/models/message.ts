import type { PersonPreview, LiveSession, UpcomingEvent } from '@/src/client/types/dashboard';
export type { PersonPreview, LiveSession, UpcomingEvent };

export type SidebarTab = 'community' | 'dm';
export type ConversationFilter = 'all' | 'unread' | 'mentions' | 'pinned' | 'community' | 'dm';

export interface ConversationPreview {
  id: string;
  kind: SidebarTab;
  name: string;
  avatar: string;
  sender: string;
  preview: string;
  timestamp: string;
  onlineCount?: number;
  statusLabel?: string;
  unreadCount?: number;
  hasMention?: boolean;
  pinned?: boolean;
  selected?: boolean;
  mutedUntil?: number | null; // Batch A
  channelId?: string;
  /** ISO time of the last message, for sorting and relative dates */
  lastMessageAt?: string;
}

export interface RecentMessage {
  id: string;
  sender: PersonPreview;
  community: string;
  message: string;
  timestamp: string;
  unreadCount?: number;
  attachment?: string;
  live?: boolean;
}

export interface ChallengeCard {
  tag: string;
  title: string;
  description: string;
  participants: PersonPreview[];
  participantCount: number;
}

export interface MessageMock {
  conversations: ConversationPreview[];
  liveSessions: LiveSession[];
  recentMessages: RecentMessage[];
  upcomingEvents: UpcomingEvent[];
  challenge: ChallengeCard;
  friendsOnline: PersonPreview[];
}

export type MessageView = 'landing' | 'community' | 'dm';
export type ChatAttachmentKind = 'image' | 'pdf' | 'file' | 'video' | 'audio';

export interface ChatReaction {
  emoji: string;
  count: number;
  reactedByMe?: boolean;
}

export interface ChatAttachment {
  id: string;
  kind: ChatAttachmentKind;
  title: string;
  url?: string;
  caption?: string;
  meta?: string;
  duration?: string;
}

export interface ReplyPreviewModel {
  avatars: PersonPreview[];
  count: number;
  lastReplyBy: string;
  timestamp: string;
}

export interface CommunityMessage {
  id: string;
  author: PersonPreview;
  isOwn?: boolean;
  badge?: string;
  timestamp: string;
  body?: string;
  attachment?: ChatAttachment;
  reactions?: ChatReaction[];
  replies?: ReplyPreviewModel;
  /** Batch D1: Optional date label for grouping (e.g. "Today", "Yesterday") */
  dateLabel?: string;
  /** Reply-to context: the message this is a reply to */
  replyTo?: { messageId?: string; authorName: string; authorAvatar: string; previewText: string };
  /** Delivery status for optimistic sending */
  status?: 'sending' | 'sent' | 'failed';
  /** Authoritative message sequence number */
  messageSequence?: number;
}

export type ChannelTab = { id: string; label: string; unreadCount?: number };

export interface PinnedAnnouncement {
  author: string;
  title: string;
  actionLabel: string;
}

export interface PinnedMessage {
  id: string;
  author: PersonPreview;
  preview: string;
  timestamp: string;
}

export interface CommunityEvent {
  id: string;
  title: string;
  subtitle: string;
  startsIn: string;
}

export interface CommunityChatModel {
  id: string;
  name: string;
  avatar: string;
  description: string;
  onlineCount: number;
  createdBy: string;
  createdAt: string;
  members: PersonPreview[];
  channels: ChannelTab[];
  selectedChannel: string;
  pinnedAnnouncement: PinnedAnnouncement;
  messages: CommunityMessage[];
  pinnedMessages: PinnedMessage[];
  media: ChatAttachment[];
  events: CommunityEvent[];
}

export type DMMessageType = 'incoming' | 'outgoing';
export type DMMessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface DMUser {
  id: string;
  name: string;
  avatar: string;
  online: boolean;
  role: string;
  company: string;
  bio: string;
}

export interface DMReaction {
  emoji: string;
  count: number;
  reactedByMe?: boolean;
}

export interface DMMessage {
  id: string;
  type: DMMessageType;
  text: string;
  isDeleted?: boolean;
  timestamp: string;
  /** Sender, needed in group conversations where the user is the group itself */
  author?: Pick<PersonPreview, 'name' | 'avatar'>;
  status?: DMMessageStatus;
  reactions?: DMReaction[];
  tail?: boolean;
  showAvatar?: boolean;
  dateLabel?: string;
  attachment?: ChatAttachment;
  /** Reply-to context: the message this is a reply to */
  replyTo?: { messageId?: string; authorName: string; authorAvatar: string; previewText: string };
}

export interface DMResource {
  id: string;
  title: string;
  count: number;
  icon: 'files' | 'pin' | 'media' | 'links';
}

export interface DMNotificationSettings {
  enabled: boolean;
}

export interface DMConversationModel {
  id: string;
  user: DMUser;
  messages: DMMessage[];
  resources: DMResource[];
  notifications: DMNotificationSettings;
}

/** Reply-to-message inline banner context (Batch C) */
export interface ReplyContext {
  messageId: string;
  senderName: string;
  senderAvatar: string;
  previewText: string;
}
