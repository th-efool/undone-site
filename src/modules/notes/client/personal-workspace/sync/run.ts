import type { SyncSummary } from '../../../shared/personal-workspace/contracts';
import type { LocalWorkspace } from '../local/facade';
import { SyncCoordinator } from './coordinator';
import { acquireSyncLeadership } from './leader';

/** Syncs a workspace with GitHub while a page is open. Only one tab does so by itself (S9). */
export function runWorkspaceSync(workspace: LocalWorkspace, onSummary?: (summary: SyncSummary) => void) {
  const coordinator = new SyncCoordinator(workspace.getRepository(), { autoSyncIntervalMs: 60000 });
  const stops: (() => void)[] = onSummary ? [coordinator.subscribe(onSummary)] : [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Follower commits reach the leader through the workspace channel as external changes.
  const release = acquireSyncLeadership(workspace.userId, () => {
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void coordinator.syncNow();
      }, 1500);
    };
    stops.push(workspace.getRepository().onSaveSuccess(soon), workspace.onExternalChange(soon));
    coordinator.startAutoSync();
    void coordinator.syncNow();
  });
  return {
    coordinator,
    /** A save still waiting for its turn. */
    waiting: () => timer !== null,
    stop: () => {
      release();
      stops.forEach((stop) => stop());
      if (timer) clearTimeout(timer);
      coordinator.dispose();
    },
  };
}
