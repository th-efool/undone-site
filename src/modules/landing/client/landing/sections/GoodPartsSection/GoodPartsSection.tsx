import { Played } from '../Played';
import { Cinema } from './Cinema';
import { READY, TIMES } from './hall';

export function GoodPartsSection({ id = 'good-parts', className }: { id?: string; className?: string }) {
  return <Played id={id} className={className} Stage={Cinema} ready={READY} times={TIMES} what="the lecture" />;
}
