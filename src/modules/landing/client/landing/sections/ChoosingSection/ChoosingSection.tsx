'use client';

import { Played } from '../Played';
import { Choosing } from './Choosing';
import { FAST, READY, TIMES } from './story';

/** Ten free minutes go on choosing what to watch. On Undone she presses play, and it is what the moment asked for. */
export function ChoosingSection({ id = 'why-the-feed', className }: { id?: string; className?: string }) {
  return <Played id={id} className={className} Stage={Choosing} ready={READY} times={TIMES} fast={FAST} what="the ten minutes" />;
}
