import type { SocialCard } from '../cards';

const KINDS: readonly string[] = ['nudge', 'cheer', 'present', 'claim', 'promise', 'outfit', 'together', 'event'] satisfies SocialCard['card'][];
/** A card this version of the page can draw. */
export const isCard = (card: unknown): card is SocialCard => KINDS.includes((card as { card?: string } | null)?.card ?? '');

export type Answer = 'coming' | 'excuse' | 'open' | 'get-in' | 'true' | 'nonsense' | 'accept' | 'not-now' | 'take-back';
/** What somebody may press on a card. `mine`: they sent it. */
export function answersOf(card: SocialCard, { mine }: { mine: boolean }): Answer[] {
  switch (card.card) {
    case 'nudge': return mine || card.answer || card.came ? [] : ['coming', 'excuse'];
    case 'present': return mine || card.opened ? [] : [card.ready ? 'open' : 'get-in'];
    case 'claim': return mine || card.result ? [] : ['true', 'nonsense'];
    case 'promise':
      return card.status !== 'PROPOSED' ? [] : mine ? ['take-back'] : ['accept', 'not-now'];
    default: return [];
  }
}
