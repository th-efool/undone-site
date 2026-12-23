const UNITS: [number, string][] = [[86_400_000, 'day'], [3_600_000, 'hour'], [60_000, 'minute']];

/** "3 hours ago", rounded down; the first minute is "just now". */
export function ago(at: string, now = Date.now()): string {
  const past = now - new Date(at).getTime();
  for (const [size, name] of UNITS) {
    const count = Math.floor(past / size);
    if (count >= 1) return name === 'day' && count === 1 ? 'yesterday' : `${count} ${name}${count === 1 ? '' : 's'} ago`;
  }
  return 'just now';
}

/** "12 minutes in". */
export function since(at: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(at).getTime()) / 60_000);
  return minutes < 1 ? 'just started' : minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'} in` : `${Math.floor(minutes / 60)} hour${minutes < 120 ? '' : 's'} in`;
}
