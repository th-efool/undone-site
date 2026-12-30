import { carryFrom, type Load } from '@/src/client/feel/carry';

/** Picks up a creature: with a mouse by pulling, with a finger by holding first. What follows the pointer is as large as what stays. */
export function lift(event: React.PointerEvent<HTMLElement>, load: Omit<Load, 'el' | 'onEnd'>) {
  const el = event.currentTarget;
  carryFrom(event, () => {
    el.style.setProperty('--u', getComputedStyle(el).getPropertyValue('--u'));
    return { el, ...load, onEnd: () => el.style.removeProperty('--u') };
  }, { touch: true });
}
export const STAGE = '[data-stage]';
export const personUnder = (under: Element) => under.closest<HTMLElement>('[data-stage] [data-person]');
/** Where somebody stands now. */
export const figureOf = (id: string) => document.querySelector<HTMLElement>(`[data-person="${CSS.escape(id)}"] svg`);
