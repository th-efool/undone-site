'use client';

import type { CohortWorkspace, CohortAction } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import type { EntityRef } from 'interaction-builder/core';
import { SourcesView } from './SourcesView';

export interface DiscoveryStageViewProps {
  workspace: CohortWorkspace;
  dispatchAction: (action: CohortAction, expected?: EntityRef[]) => Promise<boolean>;
}

/**
 * "Start with a goal" (discovery and goal_setup): the shared Sources view with
 * "Find for me" open and already searching the saved goal. The search query is
 * local; it never rewrites the saved goal while the user types.
 */
export function DiscoveryStageView({ workspace, dispatchAction }: DiscoveryStageViewProps) {
  return <SourcesView workspace={workspace} dispatchAction={dispatchAction} mode="find" />;
}
