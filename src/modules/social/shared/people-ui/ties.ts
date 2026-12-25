import type { PeopleAction, Tie } from '../people';

/** What every answer about somebody carries: where the two of us stand now. */
export interface TieState { tie: Tie; followsMe: boolean; asksMe: boolean }
export type TieAction = Extract<PeopleAction['action'], 'follow' | 'unfollow' | 'accept' | 'decline' | 'remove-follower' | 'block' | 'unblock'>;

/** Where a tap leads before the server answers. `open` people are followed at once, everybody else is asked. */
export function tieAfter({ tie, followsMe, asksMe }: TieState, action: TieAction, { open = false, back = false } = {}): TieState {
  switch (action) {
    case 'follow': return followsMe || asksMe ? { tie: 'friends', followsMe: true, asksMe: false } : { tie: open ? 'following' : 'asked', followsMe, asksMe };
    case 'unfollow': return { tie: followsMe ? 'follower' : 'none', followsMe, asksMe };
    case 'accept': return { tie: back || tie === 'following' ? 'friends' : tie === 'asked' ? 'asked' : 'follower', followsMe: true, asksMe: false };
    case 'decline': return { tie, followsMe, asksMe: false };
    case 'remove-follower': return { tie: tie === 'friends' ? 'following' : tie === 'follower' ? 'none' : tie, followsMe: false, asksMe };
    case 'block': return { tie: 'blocked', followsMe: false, asksMe: false };
    case 'unblock': return { tie: 'none', followsMe: false, asksMe: false };
  }
}
