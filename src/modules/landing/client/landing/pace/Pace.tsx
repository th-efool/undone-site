'use client';

import { useHandPage } from './useHandPage';
import { useWidePage } from './useWidePage';

/** How the page moves: one swipe is one stop in the hand, and on a computer the page follows the wheel and settles on a picture. */
export function Pace() {
  useHandPage();
  useWidePage();
  return null;
}
