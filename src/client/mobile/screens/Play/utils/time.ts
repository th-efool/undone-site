/** 72 -> "1:12" */
export function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "02:40" -> 160. usePlayback only exposes the length of a moment as a clock string. */
export function clockToSeconds(value: string): number {
  return value.split(':').reduce((sum, part) => sum * 60 + (Number(part) || 0), 0);
}

/** 160 -> "2 min 40" */
export function spokenDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total} sec`;
  const rest = total % 60;
  return `${Math.floor(total / 60)} min${rest ? ` ${rest}` : ''}`;
}
