'use client';

import type { CohortWorkspace, CohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import { BuildingStageView } from './BuildingStageView';

interface AssemblyStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction) => Promise<boolean>;
}

/** The assembly stage renders the shared "Building your cohort" view. */
export function AssemblyStageView({ workspace, dispatchAction }: AssemblyStageViewProps) {
  return <BuildingStageView workspace={workspace} dispatchAction={dispatchAction} />;
}
