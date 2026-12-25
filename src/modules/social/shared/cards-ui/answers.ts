import type { SocialCard } from '../cards';
import { isOver } from '../today/time';
import { here, mayJoin } from '../today/who';

const KINDS: readonly string[] = ['nudge', 'cheer', 'present', 'claim', 'promise', 'outfit', 'together', 'event'] satisfies SocialCard['card'][];
/** A card this version of the page can draw. */
export const isCard = (card: unknown): card is SocialCard => KINDS.includes((card as { card?: string } | null)?.card ?? '');

export type Answer = 'coming' | 'excuse' | 'open' | 'get-in' | 'true' | 'nonsense' | 'accept' | 'not-now' | 'take-back' | 'dress' | 'join' | 'show';
/** What somebody may press on a card. `mine`: they sent it. */
export function answersOf(card: SocialCard, { mine, meId, now }: { mine: boolean; meId: string; now: number }): Answer[] {
  switch (card.card) {
    case 'nudge': return mine || card.answer || card.came ? [] : ['coming', 'excuse'];
    case 'present': return mine || card.opened ? [] : [card.ready ? 'open' : 'get-in'];
    case 'claim': return mine || card.result ? [] : ['true', 'nonsense'];
    case 'promise':
      if (card.status === 'PROPOSED') return mine ? ['take-back'] : ['accept', 'not-now'];
      return card.status === 'KEPT' && card.treats.includes(meId) ? ['dress'] : [];
    case 'together':
      if (card.over || isOver(card.endsAt, now)) return [];
      if (here(card).some(({ userId }) => userId === meId)) return ['show'];
      return mayJoin(card, meId, now) ? ['join', 'not-now'] : [];
    default: return [];
  }
}
