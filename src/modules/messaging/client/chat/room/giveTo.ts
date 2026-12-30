import { bloom, toss } from '@/src/client/feel/bursts';
import type { Shown } from '../store';
import { keyOf } from './runs';

/** A reaction flies to its message and opens there. */
export function giveTo(message: Shown, emoji: string, from: DOMRect | null) {
  const bubble = document.querySelector(`[data-key="${CSS.escape(keyOf(message))}"] [data-hold]`)?.getBoundingClientRect();
  if (!bubble) return;
  const to = { x: message.mine ? bubble.right - 34 : bubble.left + 34, y: Math.min(innerHeight - 90, bubble.bottom) };
  if (from?.width) toss(emoji, from, to, () => bloom(emoji, to.x, to.y)); else bloom(emoji, to.x, to.y);
}
