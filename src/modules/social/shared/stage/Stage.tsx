'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { squash } from '@/src/client/feel/bursts';
import { flickThrough } from '@/src/client/feel/flickThrough';
import { usePickUp } from '@/src/client/feel/usePickUp';
import { usePullAway } from '@/src/client/feel/usePullAway';
import { placeOf, type Look } from '../look';
import { Figure } from '../picture/Picture';
import styles from './Stage.module.css';

/** Classes for what stands in the panel. */
export const stage = { main: styles.main, soft: styles.soft, chip: styles.chip, row: styles.row, lead: styles.lead, quiet: styles.quiet, quote: styles.quote, tiles: styles.tiles, tile: styles.tile, back: styles.back, stick: styles.stick };

/** One person, full length, with something to do next to them. On phones they stand above it. */
export function Stage({ title, kicker, look, pencil, scene = 'place', onStep, onClose, children }: {
  title: string; kicker?: string; look: Look; pencil?: boolean; scene?: 'place' | 'yellow' | 'pink' | 'blue'; /** Pushing them aside brings the next one: 1, or -1 for the one before. Without it they can be picked up. */ onStep?: (by: number) => void; onClose: () => void; children: React.ReactNode;
}) {
  const figure = useRef<HTMLSpanElement>(null);
  const pulled = usePullAway(onClose);
  const pickUp = usePickUp();
  const worn = `${look.face} ${look.outfit} ${look.company}`;
  const before = useRef(worn);
  // Something new on: they give a little under it.
  useEffect(() => { if (before.current !== worn) { before.current = worn; squash(figure.current); } }, [worn]);
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <Dialog.Content ref={pulled} className={styles.stage} aria-describedby={undefined}>
          <div className={styles.scene} data-scene={scene} data-wears onPointerDown={onStep ? (event) => flickThrough(event, figure.current, onStep) : undefined} style={scene === 'place' ? { backgroundImage: `url(${placeOf(look.place)})` } : undefined} aria-hidden="true">
            <span ref={figure} className={styles.figure} onPointerDown={onStep ? undefined : pickUp} data-with={look.company ? true : undefined}><Figure look={look} pencil={pencil} eager /></span>
          </div>
          <div className={styles.panel}>
            {kicker && <p className={styles.kicker}>{kicker}</p>}
            <Dialog.Title className={styles.title}>{title}</Dialog.Title>
            {children}
          </div>
          <Dialog.Close className={styles.close} aria-label="Close"><X aria-hidden="true" /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
