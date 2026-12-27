'use client';

import { Played } from '../Played';
import { Friend } from './Friend';
import { READY, TIMES } from './story';

/** You know your best friend's whole life, and nobody ever told it to you from the start. A long video can come to you the same way. */
export function GoodPartsSection({ id = 'good-parts', className }: { id?: string; className?: string }) {
  return <Played id={id} className={className} Stage={Friend} ready={READY} times={TIMES} what="the story" />;
}
