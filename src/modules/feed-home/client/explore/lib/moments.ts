import type { ExploreBite } from '@/src/modules/feed-home/shared/explore/contracts';

/** How many earlier moments a cohort sits out: five hang on the wall at once, and each should sell another cohort. */
const REST = 4;

/** A random order that keeps moments of the same cohort as far apart as it can. */
export function shuffleBites(bites: ExploreBite[], seed: number): ExploreBite[] {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const left = new Map<string, ExploreBite[]>();
  for (const bite of bites) left.set(bite.cohortId, [...(left.get(bite.cohortId) ?? []), bite]);

  const order: ExploreBite[] = [];
  while (order.length < bites.length) {
    const last = order.at(-1)?.cohortId;
    const open = [...left.values()].filter((pile) => pile.length);
    const others = open.filter((pile) => pile[0].cohortId !== last);
    const near = order.slice(-REST).map((bite) => bite.cohortId);
    // The longest rest that still leaves a cohort to pick from.
    let choice = open;
    for (let rest = REST; rest > 0 && choice === open; rest -= 1) {
      const rested = open.filter((pile) => !near.slice(-rest).includes(pile[0].cohortId));
      if (rested.length) choice = rested;
    }
    // A pile this big has to go now, or its last moments would end up next to each other.
    const due = others.find((pile) => pile.length > Math.ceil((bites.length - order.length - 1) / 2));
    const pile = due ?? choice[Math.floor(random() * choice.length)];
    order.push(...pile.splice(Math.floor(random() * pile.length), 1));
  }
  // The wall is a ring. Start in the middle, away from where the ends meet and a cohort may repeat sooner.
  const middle = Math.floor(order.length / 2);
  return [...order.slice(middle), ...order.slice(0, middle)];
}
