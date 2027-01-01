import type { SyncSummary } from '../../../shared/personal-workspace/contracts';
import type { LocalWorkspace } from '../local/facade';
import { SyncCoordinator } from './coordinator';
import { SYNC_PACE } from '../../../shared/personal-workspace/cloudProviders';
import { acquireSyncLeadership } from './leader';
import { paced } from './paced';

/** Syncs a workspace with GitHub while a page is open. Only one tab does so by itself (S9). */
export function runWorkspaceSync(workspace: LocalWorkspace, onSummary?: (summary: SyncSummary) => void) {
  const pace = SYNC_PACE.github;
  const coordinator: SyncCoordinator = new SyncCoordinator(workspace.getRepository(), {
    autoSyncIntervalMs: pace.look,
    // An edit that waits for its turn is not hurried by a look around.
    onTrigger: () => void (round.waiting() || round.now()),
  });
  // Every round with edits is a commit, so they travel together.
  const round = paced({ ...pace, gap: () => coordinator.gap(pace.gap) }, async () => {
    await coordinator.syncNow();
    const left = coordinator.waitUntil - Date.now();
    if (left > 0) round.hold(left);
  });
  const stops: (() => void)[] = onSummary ? [coordinator.subscribe(onSummary)] : [];
  // Follower commits reach the leader through the workspace channel as external changes.
  const release = acquireSyncLeadership(workspace.userId, () => {
    const leaving = () => {
      if (document.visibilityState === 'hidden' && round.waiting()) void round.now();
    };
    document.addEventListener('visibilitychange', leaving);
    stops.push(
      workspace.getRepository().onSaveSuccess(round.changed),
      workspace.onExternalChange(round.changed),
      workspace.onNoteDeleted(round.changed),
      () => document.removeEventListener('visibilitychange', leaving),
    );
    coordinator.startAutoSync();
    void round.now();
  });
  return {
    coordinator,
    /** A save still waiting for its turn. */
    waiting: round.waiting,
    stop: () => {
      release();
      stops.forEach((stop) => stop());
      round.stop();
      coordinator.dispose();
    },
  };
}
