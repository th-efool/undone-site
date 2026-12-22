import { ConversationFilter, SidebarTab } from '../models';

export const sidebarTabs: { id: SidebarTab; label: string }[] = [
  { id: 'community', label: 'Community' },
  { id: 'dm', label: 'DMs' },
];

export const quickReactions = ['❤️', '👍', '🔥', '😂', '🎉'];

export const reactionEmojis = [
  '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🥹', '😊',
  '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙',
  '😋', '😛', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🤩', '🥳',
  '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '😣', '😖', '😫',
  '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤬', '🤯', '😳',
  '😱', '😨', '😰', '😥', '😓', '🤗', '🫡', '🤔', '🤭', '🫢',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💖',
  '💗', '💓', '💞', '💕', '🔥', '✨', '⭐', '🌟', '💥', '💯',
  '👍', '👎', '👏', '🙌', '👐', '🤲', '🤝', '🙏', '✌️', '🤞',
  '🤟', '🤘', '🤙', '🖐️', '✋', '👌', '🎯', '🚀', '🎉', '💡',
];

export const conversationFilters: { id: ConversationFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'pinned', label: 'Pinned' },
];

/** Mobile inbox: one list for communities and direct messages, split by chips instead of tabs */
export const inboxFilters: { id: ConversationFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'community', label: 'Communities' },
  { id: 'dm', label: 'Direct' },
  { id: 'pinned', label: 'Pinned' },
];
