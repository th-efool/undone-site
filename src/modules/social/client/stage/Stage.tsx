'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { placeOf, type Look } from '@/src/modules/social/shared/look';
import { Figure } from '../photo/Picture';
import styles from './Stage.module.css';

/** Classes for what stands in the panel. */
export const stage = { main: styles.main, soft: styles.soft, chip: styles.chip, row: styles.row, lead: styles.lead, quiet: styles.quiet, quote: styles.quote, tiles: styles.tiles, tile: styles.tile, back: styles.back, stick: styles.stick };

/** One person, full length, with something to do next to them. On phones they stand above it. */
export function Stage({ title, kicker, look, pencil, scene = 'place', onClose, children }: {
  title: string; kicker?: string; look: Look; pencil?: boolean; scene?: 'place' | 'yellow' | 'pink' | 'blue'; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.shade} />
        <Dialog.Content className={styles.stage} aria-describedby={undefined}>
          <div className={styles.scene} data-scene={scene} style={scene === 'place' ? { backgroundImage: `url(${placeOf(look.place)})` } : undefined} aria-hidden="true">
            <span className={styles.figure} data-with={look.company ? true : undefined}><Figure look={look} pencil={pencil} eager /></span>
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
