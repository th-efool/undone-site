/**
 * One sync writer per user per browser (S9).
 *
 * Every /notes tab used to run its own 20-second sync loop, so N tabs meant N times the
 * GitHub traffic and racing publishes. The tab that holds the Web Lock
 * `notes-sync:<userId>` is the leader and runs automatic sync; the lock passes to another
 * tab automatically when the leader closes. Followers keep working locally: their commits
 * reach the leader through the workspace BroadcastChannel.
 *
 * Browsers without the Web Locks API fall back to every tab acting as leader (the previous
 * behaviour); the server's non-force ref update still rejects conflicting publishes.
 */
export function acquireSyncLeadership(userId: string, onLeader: () => void, job = 'notes-sync'): () => void {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks?.request) {
    onLeader();
    return () => undefined;
  }

  const abort = new AbortController();
  let releaseLock: (() => void) | null = null;
  let disposed = false;

  locks
    .request(`${job}:${userId}`, { mode: 'exclusive', signal: abort.signal }, () => {
      if (disposed) return undefined;
      onLeader();
      // Hold the lock until this tab is disposed or closed.
      return new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
    })
    .catch((error: unknown) => {
      if ((error as { name?: string })?.name !== 'AbortError') {
        console.warn('[sync-leader] Could not request the sync lock; syncing from this tab.', error);
        if (!disposed) onLeader();
      }
    });

  return () => {
    disposed = true;
    abort.abort();
    releaseLock?.();
  };
}
