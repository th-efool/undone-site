import { Played } from '../Played';
import { House } from './House';
import { READY, TIMES } from './week';

export function NeighboursSection({ id = 'community', className }: { id?: string; className?: string }) {
  return <Played id={id} className={className} Stage={House} ready={READY} times={TIMES} what="the week" />;
}
