'use client';

import type { CohortAction, CohortWorkspace } from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import type { EntityRef } from 'interaction-builder/core';
import { SourcesView } from './SourcesView';

// Source card helpers moved to ./SourceList; re-exported for existing imports.
export {
  extractYoutubeVideoId,
  groupSourcesForDisplay,
  SourceItemRow,
  SourceGroupCard,
  type DisplaySourceGroup,
  type SourceItemRowProps,
  type SourceGroupCardProps,
} from './SourceList';

export interface MaterialStageViewProps {
  workspace: CohortWorkspace;
  workspaceId?: string;
  revision?: number;
  ownerId?: string;
  dispatchAction: (action: CohortAction, expected?: EntityRef[]) => Promise<boolean>;
}

/** "I already have material": the shared Sources view, led by the paste box. */
export function MaterialStageView({ workspace, dispatchAction }: MaterialStageViewProps) {
  return <SourcesView workspace={workspace} dispatchAction={dispatchAction} mode="have_material" />;
}
