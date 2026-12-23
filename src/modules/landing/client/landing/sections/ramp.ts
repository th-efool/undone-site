const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 0 before `from`, 1 after `to`, and an easy way there in between. */
export const ramp = (x: number, from: number, to: number) => { const y = clamp((x - from) / (to - from)); return y * y * (3 - 2 * y); };
