'use client';

import type { Look } from '@/src/modules/social/shared/look';
import { CreatureSheet } from '@/src/modules/social/shared/today/CreatureSheet';
import { useAct } from '@/src/modules/social/shared/useSocial';

/** Choosing my creature, opened from my own page. */
export function MyCreature({ look, onSaved, onClose }: { look: Look; onSaved: () => void; onClose: () => void }) {
  const { act, busy } = useAct();
  return <CreatureSheet look={look} fresh busy={busy} onClose={onClose} onSave={async (next) => { if (await act({ action: 'look', look: next }, true)) { onSaved(); onClose(); } }} />;
}
