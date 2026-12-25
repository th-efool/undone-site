'use client';

import { useQuery } from '@tanstack/react-query';
import type { Look } from '@/src/modules/social/shared/look';
import { DressStage } from '@/src/modules/social/shared/stage/DressStage';
import { Stage, stage } from '@/src/modules/social/shared/stage/Stage';
import { todayQuery } from '@/src/modules/social/shared/today/api';
import { useAct } from '@/src/modules/social/shared/useSocial';

/** The wardrobe, opened from my own page. What is mine to wear is only asked for now. */
export function Outfit({ look, onWorn, onClose }: { look: Look; onWorn: () => void; onClose: () => void }) {
  const { data, isError, refetch } = useQuery(todayQuery);
  const { act, busy } = useAct();
  if (data) return <DressStage me={data.me} busy={busy} onClose={onClose} act={async (action) => { const worked = await act(action); if (worked) onWorn(); return worked; }} />;
  return (
    <Stage title="What are you wearing?" look={look} onClose={onClose}>
      <p className={stage.lead} role="status">{isError ? 'The wardrobe is stuck.' : 'Opening the wardrobe…'}</p>
      {isError && <div className={stage.row}><button type="button" className={stage.main} onClick={() => void refetch()}>Try again</button></div>}
    </Stage>
  );
}
