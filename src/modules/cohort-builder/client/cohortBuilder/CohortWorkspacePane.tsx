'use client';

import { useEffect, useState } from 'react';
import { Check, AlertCircle, Cpu, Loader2 } from 'lucide-react';
import { CohortMcpDialog } from './components/CohortMcpDialog';
import {
  useWorkspaceView,
  useDispatchAction,
  useInteractionState,
} from '@/src/client/interaction/hooks';
import {
  cohortWorkspaceSchema,
  type CohortWorkspace,
  type CohortAction,
  type CohortReleaseReceipt,
} from '@/src/modules/cohort-builder/shared/cohort-builder/contracts';
import {
  STEP_TO_STAGE_MAP,
  deriveCreationViewModel,
  deriveProcessingProgress,
  type ProcessingStep,
  type ProcessingProgress,
} from '@/src/modules/cohort-builder/shared/cohort-builder/creation-view';
import type { EntityRef } from 'interaction-builder/core';
import styles from './CohortBuilder.module.css';

import { UnderstandingStageView } from './stages/UnderstandingStageView';
import { ChunkingStageView } from './stages/ChunkingStageView';
import { AnalysisStageView } from './stages/AnalysisStageView';
import { AssemblyStageView } from './stages/AssemblyStageView';
import { CurriculumStageView } from './stages/CurriculumStageView';
import { ReadyStageView } from './stages/ReadyStageView';
import { IntakeStageView } from './stages/IntakeStageView';
import { RecommendationsStageView } from './stages/RecommendationsStageView';
import { StartingPointStageView } from './stages/StartingPointStageView';
import { MaterialStageView } from './stages/MaterialStageView';
import { DiscoveryStageView } from './stages/DiscoveryStageView';
import { CohortDraftProvider, useCohortDrafts } from './draft-context';
import {
  getActiveStage,
  getEffectiveStage,
  type BuilderStage,
} from './stage-selectors';

import { PublicationStageView } from './stages/PublicationStageView';
import { usePhone } from './mobile/phone';
import { QuestSteps, questStep } from './mobile/QuestHeader';

/** Plain-language step names (the shared view model already uses learner-facing labels). */
function stageDisplayLabel(stage: BuilderStage): string | undefined {
  return (Object.keys(STEP_TO_STAGE_MAP) as Array<keyof typeof STEP_TO_STAGE_MAP>).find(
    label => STEP_TO_STAGE_MAP[label] === stage
  );
}

export type Stage = BuilderStage;
export type { ProcessingStep, ProcessingProgress };
export { getActiveStage, getEffectiveStage };

export function getProcessingProgress(
  workspace: CohortWorkspace
): ProcessingProgress {
  return deriveProcessingProgress(workspace);
}

interface CohortWorkspacePaneProps {
  workspaceId?: string;
  ownerId?: string;
  onSelectLessonForChat: (attached: { entity: EntityRef; label: string }) => void;
  onNavigateToDestination?: (url: string) => void;
  /** Layout-only switch to the chat; never changes the cohort's journey. */
  onReturnToChat?: () => void;
  /** Opens the Ask Undone sheet without leaving the canvas. */
  onAskUndone?: () => void;
  /** Called after the server accepted a release so the host can refresh the snapshot. */
  onReleased?: (receipt: CohortReleaseReceipt) => void;
}


export function CohortWorkspacePane(props: CohortWorkspacePaneProps) {
  const interactionState = useInteractionState<CohortWorkspace>();
  const workspaceId =
    props.workspaceId ?? interactionState?.workspaceId ?? '';
  return (
    <CohortDraftProvider workspaceId={workspaceId} ownerId={props.ownerId}>
      <InnerCohortWorkspacePane {...props} />
    </CohortDraftProvider>
  );
}

function InnerCohortWorkspacePane({
  workspaceId: propWorkspaceId,
  ownerId: propOwnerId,
  onSelectLessonForChat,
  onNavigateToDestination,
  onReturnToChat,
  onAskUndone,
  onReleased,
}: CohortWorkspacePaneProps) {
  const phone = usePhone();
  const drafts = useCohortDrafts();
  const interactionState = useInteractionState<CohortWorkspace>();
  const workspaceId =
    propWorkspaceId ?? interactionState?.workspaceId ?? '';
  const rawWorkspace = useWorkspaceView<CohortWorkspace>();
  const parsed = rawWorkspace
    ? cohortWorkspaceSchema.safeParse(rawWorkspace)
    : null;
  const workspace = parsed?.success
    ? parsed.data
    : (rawWorkspace as CohortWorkspace | null);
  const dispatchAction = useDispatchAction<CohortAction>();

  const [inspectedStage, setInspectedStage] = useState<Stage | null>(null);
  const [mcpDialogOpen, setMcpDialogOpen] = useState(false);

  const viewModel = workspace ? deriveCreationViewModel(workspace, inspectedStage, drafts) : null;
  const violations = viewModel && !viewModel.invariants.valid ? viewModel.invariants.violations.join(', ') : '';

  useEffect(() => {
    // Technical details stay in the console; the learner sees a plain recovery message.
    if (violations) console.warn('[cohort-builder] workspace invariants violated:', violations);
  }, [violations]);

  if (!workspace || !viewModel) {
    return (
      <div className={styles.rightPane}>
        <div className={styles.statePanel} role="status" aria-live="polite">
          <Loader2 size={22} className={styles.spin} aria-hidden="true" />
          <h2>Loading your cohort…</h2>
          <p>This usually takes a second.</p>
        </div>
      </div>
    );
  }

  const {
    progress,
    effectiveInspectedStage,
    effectiveStage,
    hideStepper,
  } = viewModel;
  const isPublished = workspace.journey?.step === 'published';

  return (
    <main
      className={styles.rightPane}
      aria-label="Cohort builder"
    >
      {phone && <QuestSteps current={questStep(viewModel.activeStage)} />}
      {!viewModel.invariants.valid && (
        <div
          data-testid="workspace-invariant-banner"
          className={styles.invariantBanner}
          role="alert"
        >
          <div className={styles.invariantBannerContent}>
            <AlertCircle size={16} aria-hidden="true" />
            <span>
              Something got out of sync while building your cohort. Your sources are safe. Open them to rebuild.
            </span>
          </div>
          {!isPublished && (
            <button
              type="button"
              className={styles.resetStageBtn}
              onClick={() => void dispatchAction({ type: 'open_materials' })}
            >
              Open sources
            </button>
          )}
        </div>
      )}
      {!hideStepper && (
        <div className={styles.stepperNav}>
          <ol
            className={styles.creationSteps}
            aria-label="Creation journey progress"
          >
            {progress.steps.map((step, index) => {
              const stepStage = STEP_TO_STAGE_MAP[step.label];
              const isInspected = effectiveInspectedStage === stepStage;
              const isCurrent = effectiveInspectedStage
                ? isInspected
                : step.isCurrent;
              const isAccessible =
                step.isComplete || step.isCurrent || step.isFailed;
              const label = step.label;
              const status = step.isComplete
                ? 'done'
                : step.isFailed
                  ? 'needs attention'
                  : isAccessible
                    ? 'in progress'
                    : 'locked';
              const hint = !isAccessible
                ? `${label} unlocks when the earlier steps finish.`
                : isInspected
                  ? `Showing ${label}. Select again to go back to the current step.`
                  : `Show ${label}`;
              return (
                <li
                  key={step.label}
                  aria-current={isCurrent ? 'step' : undefined}
                  data-complete={step.isComplete}
                  data-failed={step.isFailed || undefined}
                  data-inspected={isInspected || undefined}
                  data-disabled={!isAccessible || undefined}
                >
                  <button
                    type="button"
                    className={styles.stepButton}
                    aria-disabled={!isAccessible || undefined}
                    title={hint}
                    aria-label={`${label}, ${status}`}
                    onClick={() => {
                      if (!isAccessible) return;
                      setInspectedStage(current =>
                        current === stepStage ? null : stepStage
                      );
                    }}
                  >
                    <span aria-hidden="true">
                      {step.isComplete ? (
                        <Check size={13} />
                      ) : step.isFailed ? (
                        <AlertCircle size={13} />
                      ) : (
                        index + 1
                      )}
                    </span>
                    {label}
                  </button>
                </li>
              );
            })}
          </ol>
          <button
            type="button"
            className={styles.resetStageBtn}
            onClick={() => setMcpDialogOpen(true)}
            title="Edit cohort metrics, descriptions, and settings with your local AI (MCP)"
          >
            <Cpu size={13} aria-hidden="true" /> AI / MCP
          </button>
        </div>
      )}
      <CohortMcpDialog
        open={mcpDialogOpen}
        workspaceId={workspaceId}
        revision={interactionState?.revision}
        onClose={() => setMcpDialogOpen(false)}
      />

      {!hideStepper && inspectedStage && (
        <div
          data-testid="stage-inspection-banner"
          className={styles.inspectingBanner}
          role="status"
        >
          <span>
            You’re looking back at <strong>{stageDisplayLabel(inspectedStage) ?? 'an earlier step'}</strong>. Nothing is rebuilt.
          </span>
          <button
            type="button"
            className={styles.resetStageBtn}
            onClick={() => setInspectedStage(null)}
          >
            Back to current step
          </button>
        </div>
      )}

      {/* Stage Specific Views */}
      {effectiveStage === 'recommendations' && (
        <RecommendationsStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'starting_point' && (
        <StartingPointStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'material_input' && (
        <MaterialStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'discovery' && (
        <DiscoveryStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'goal_setup' && (
        <DiscoveryStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'intake' && (
        <IntakeStageView
          workspace={workspace}
          needsRebuild={progress.needsRebuild}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'understanding' && (
        <UnderstandingStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'chunking' && (
        <ChunkingStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'analysis' && (
        <AnalysisStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'assembly' && (
        <AssemblyStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
        />
      )}
      {effectiveStage === 'ready' && (
        <ReadyStageView workspace={workspace} dispatchAction={dispatchAction} onAskUndone={onAskUndone} />
      )}
      {(effectiveStage === 'curriculum' || effectiveStage === 'review') && (
        <CurriculumStageView
          workspace={workspace}
          workspaceId={workspaceId}
          revision={interactionState?.revision}
          needsRebuild={progress.needsRebuild}
          dispatchAction={dispatchAction}
          onSelectLessonForChat={onSelectLessonForChat}
          onNavigateToDestination={onNavigateToDestination}
          onReturnToChat={onReturnToChat}
          onReleased={onReleased}
          onOpenMcp={() => setMcpDialogOpen(true)}
        />
      )}
      {effectiveStage === 'published' && (
        <PublicationStageView
          workspace={workspace}
          dispatchAction={dispatchAction}
          onNavigateToDestination={onNavigateToDestination}
        />
      )}
    </main>
  );
}
