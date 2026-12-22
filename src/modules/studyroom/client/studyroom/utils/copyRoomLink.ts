/** Copies the canonical room link and reports the outcome in plain words. */
export async function copyRoomLink(
  roomSlug: string | undefined,
  cohortTitle: string | null | undefined,
  onNotify: (text: string) => void
): Promise<void> {
  try {
    await navigator.clipboard.writeText(
      roomSlug ? `${window.location.origin}/studyroom/${roomSlug}` : window.location.href
    );
    onNotify(
      cohortTitle
        ? `Room link copied. Enrolled members of ${cohortTitle} can join.`
        : 'Room link copied to clipboard.'
    );
  } catch {
    onNotify('Copy the URL from your browser address bar to share.');
  }
}
