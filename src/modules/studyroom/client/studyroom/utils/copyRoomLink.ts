/** A phone has its own way of handing a link on. */
export const hasShareSheet = () => typeof navigator !== 'undefined' && Boolean(navigator.share) && window.matchMedia?.('(pointer: coarse)').matches;

/** Hands over the link of the room, by the phone's share sheet or the clipboard, and says in plain words what happened. */
export async function copyRoomLink(
  roomSlug: string | undefined,
  cohortTitle: string | null | undefined,
  onNotify: (text: string) => void
): Promise<void> {
  const url = roomSlug ? `${window.location.origin}/studyroom/${roomSlug}` : window.location.href;
  try {
    if (hasShareSheet()) {
      await navigator.share({ title: 'Undone', text: 'Come and study with me.', url });
      return;
    }
    await navigator.clipboard.writeText(url);
    onNotify(
      cohortTitle
        ? `Room link copied. Enrolled members of ${cohortTitle} can join.`
        : 'Room link copied to clipboard.'
    );
  } catch (problem) {
    // They closed the share sheet again.
    if ((problem as Error)?.name === 'AbortError') return;
    onNotify('Copy the URL from your browser address bar to share.');
  }
}
