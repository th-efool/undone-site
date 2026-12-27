import { Screens } from '../Screens';
import { House } from './House';

/** One screen, with nothing to finish. It is the same picture on both kinds of screen; the stylesheet arranges it. */
export function NeighboursSection({ id = 'community', className }: { id?: string; className?: string }) {
  const house = <House id={id} className={className} />;
  return <Screens wide={house} hand={house} />;
}
