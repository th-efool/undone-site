'use client';

import type { CohortWorkspace, CohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { BuildingStageView } from './BuildingStageView';

interface AnalysisStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
}

/** The analysis stage renders the shared "Building your cohort" view. */
export function AnalysisStageView({ workspace, dispatchAction }: AnalysisStageViewProps) {
  return <BuildingStageView workspace={workspace} dispatchAction={dispatchAction} />;
}
