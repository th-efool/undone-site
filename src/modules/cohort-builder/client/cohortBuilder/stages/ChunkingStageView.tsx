'use client';

import type { CohortWorkspace, CohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { BuildingStageView } from './BuildingStageView';

interface ChunkingStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
}

/** The chunking stage renders the shared "Building your cohort" view. */
export function ChunkingStageView({ workspace, dispatchAction }: ChunkingStageViewProps) {
  return <BuildingStageView workspace={workspace} dispatchAction={dispatchAction} />;
}
