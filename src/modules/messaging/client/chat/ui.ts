import { createContext, useContext } from 'react';
import type { ChatMessage, ChatPerson, ChatRow, GroupMember } from '../../shared/chat';
import type { MenuSpot } from '@/src/client/components/ui/PaperMenu';

/** Every popup of the messages page. `dialogs/Dialogs.tsx` draws them. */
export type ChatDialog =
  | { kind: 'write' }
  /** On the shared guest account: writing to somebody takes an account of one's own. */
  | { kind: 'account'; userId: string; text?: string }
  | { kind: 'new-group'; people?: ChatPerson[] }
  | { kind: 'group'; chat: ChatRow }
  | { kind: 'add'; chat: ChatRow; people?: ChatPerson[] }
  | { kind: 'link'; chat: ChatRow }
  | { kind: 'join'; code: string }
  | { kind: 'mute'; chat: ChatRow }
  | { kind: 'place'; chat: ChatRow }
  | { kind: 'empty' | 'leave' | 'delete-group' | 'block'; chat: ChatRow }
  | { kind: 'report'; chat: ChatRow; message?: ChatMessage }
  | { kind: 'owner' | 'remove'; chat: ChatRow; member: GroupMember }
  | { kind: 'delete'; chat: ChatRow; messages: ChatMessage[] }
  | { kind: 'forward'; messages: ChatMessage[] }
  | { kind: 'seen'; chat: ChatRow; message: ChatMessage }
  | { kind: 'reactions'; message: ChatMessage }
  | { kind: 'poll'; chat: ChatRow }
  /** Photos and files before they go, with a line to write under them. */
  | { kind: 'files'; chat: ChatRow; files: File[]; text: string; replyTo: ChatMessage | null }
  | { kind: 'later'; chat: ChatRow; text: string }
  | { kind: 'scheduled'; chat: ChatRow }
  | { kind: 'viewer'; chat: ChatRow; message: ChatMessage; fileId: string }
  | { kind: 'requests' }
  | { kind: 'keys' };

export type ChatMenu =
  | { kind: 'chat'; at: MenuSpot; chat: ChatRow }
  | { kind: 'header'; at: MenuSpot; chat: ChatRow }
  | { kind: 'message'; at: MenuSpot; chat: ChatRow; message: ChatMessage }
  | { kind: 'member'; at: MenuSpot; chat: ChatRow; member: GroupMember };

/** What happens on the page around the chats themselves. */
export interface ChatUi {
  show: (dialog: ChatDialog | null) => void;
  menu: (menu: ChatMenu | null) => void;
  /** Over the writing line of the open chat. */
  replyTo: ChatMessage | null;
  reply: (message: ChatMessage | null) => void;
  editing: ChatMessage | null;
  edit: (message: ChatMessage | null) => void;
  /** Ids being picked; null when not picking. */
  picked: ChatMessage[] | null;
  pick: (messages: ChatMessage[] | null) => void;
  panel: boolean;
  setPanel: (open: boolean) => void;
  searching: boolean;
  setSearching: (on: boolean) => void;
  /** Puts words into the writing line, at the end. */
  insert: (text: string) => void;
}
export const ChatUiContext = createContext<ChatUi | null>(null);
export const useChatUi = () => useContext(ChatUiContext)!;
