'use client';

import { useQuery } from '@tanstack/react-query';
import type { Rank } from '@/src/modules/social/shared/grades';
import type { Look } from '@/src/modules/social/shared/look';
import { todayQuery } from '@/src/modules/social/shared/today/api';
import { CreatureSheet } from '@/src/modules/social/shared/today/CreatureSheet';
import { useAct } from '@/src/modules/social/shared/useSocial';

/** Choosing my creature, opened from my own page. */
export function MyCreature({ look, rank, onSaved, onClose }: { look: Look; rank: Rank | null; onSaved: () => void; onClose: () => void }) {
  const { act, busy } = useAct();
  // What friends brought me is worked out there.
  const { data } = useQuery(todayQuery);
  return <CreatureSheet look={look} wears={data?.me.wears ?? []} frames={rank?.grade === 7} fresh busy={busy} onClose={onClose} onSave={async (next) => { if (await act({ action: 'look', look: next }, true)) { onSaved(); onClose(); } }} />;
}
