'use client';

import { useState } from 'react';
import { Gem } from 'lucide-react';
import { paper } from '@/src/client/components/ui/PaperSheet/PaperSheet';
import type { GemOffer } from '@/src/modules/social/shared/contracts';
import styles from './Sheet.module.css';

/** The only place where gems are ever mentioned: behind a tap, to somebody who has enough of them to bring a streak back. */
export function Rescue({ days, whose, offer, busy, onUse, onBack }: { days: number; whose: string | null; offer: GemOffer; busy: boolean; onUse: () => Promise<unknown>; onBack: () => void }) {
  const [used, setUsed] = useState(false);
  return (
    <div className={styles.rescue}>
      <Gem aria-hidden="true" data-used={used || undefined} />
      <p className={paper.lead}>You’ve picked up {offer.saved} gems while learning. {offer.price} of them bring {whose ? `${whose}’s` : 'your'} {days} days back.</p>
      <button type="button" className={paper.main} disabled={busy || used} onClick={async () => { setUsed(true); if (!(await onUse())) setUsed(false); }}>Use {offer.price} gems</button>
      <button type="button" className={paper.plain} onClick={onBack}>Not now</button>
    </div>
  );
}
