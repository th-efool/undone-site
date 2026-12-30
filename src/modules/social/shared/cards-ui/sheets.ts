import { useSyncExternalStore } from 'react';

/** What the attach menu, a card or the panel can open over a chat. `name`: the friend, or the group. */
interface InChat { chatId: string; name: string }
export type SocialSheet =
  | InChat & { kind: 'together' }
  | InChat & { kind: 'leave' | 'promise' | 'tease'; userId: string };

let sheet: SocialSheet | null = null;
const listeners = new Set<() => void>();
export const openSheet = (next: SocialSheet | null) => { sheet = next; listeners.forEach((tell) => tell()); };
const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
export const useSheet = () => useSyncExternalStore(subscribe, () => sheet, () => null);
