import { createContext, useContext } from 'react';
import type { Load } from '@/src/client/feel/carry';
import type { MenuSpot } from '@/src/client/components/ui/PaperMenu';
import type { Shown } from '../store';

/** What can be done with a message in the open chat. The object never changes, so bubbles draw only when their message does. */
export interface RoomActs {
  jump: (seq: number, from?: number) => void;
  react: (message: Shown, emoji: string, on: boolean) => void;
  /** Who reacted. */
  who: (message: Shown) => void;
  vote: (message: Shown, options: number[]) => void;
  view: (message: Shown, fileId: string) => void;
  menu: (message: Shown, at: MenuSpot) => void;
  /** Lifts a message: onto the writing line to answer it, onto somebody in the list to send it on. */
  lift: (message: Shown, el: HTMLElement) => Load | null;
  reply: (message: Shown) => void;
  retry: (message: Shown) => void;
  drop: (message: Shown) => void;
}
export const RoomActsContext = createContext<RoomActs | null>(null);
export const useRoomActs = () => useContext(RoomActsContext)!;
/** Ids of picked messages; null when nobody is picking. */
export const PickedContext = createContext<ReadonlySet<string> | null>(null);
