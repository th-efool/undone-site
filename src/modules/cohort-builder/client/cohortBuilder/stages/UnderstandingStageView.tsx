'use client';

import type { CohortWorkspace, CohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { BuildingStageView } from './BuildingStageView';

interface UnderstandingStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
}

/** The understanding stage renders the shared "Building your cohort" view. */
export function UnderstandingStageView({ workspace, dispatchAction }: UnderstandingStageViewProps) {
  return <BuildingStageView workspace={workspace} dispatchAction={dispatchAction} />;
}
