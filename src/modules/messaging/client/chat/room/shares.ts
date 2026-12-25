/** Whole percentages that add up to a hundred: what is left over goes to those who lost most by rounding down. With several answers each stands for itself. */
export function shares(votes: number[], voters: number, many: boolean): number[] {
  if (!voters) return votes.map(() => 0);
  if (many) return votes.map((count) => Math.round((count / voters) * 100));
  const exact = votes.map((count) => (count / voters) * 100);
  const whole = exact.map(Math.floor);
  const left = 100 - whole.reduce((sum, one) => sum + one, 0);
  const next = exact.map((one, index) => ({ index, lost: one - whole[index] })).filter(({ lost }) => lost > 0).sort((a, b) => b.lost - a.lost).slice(0, Math.max(0, left));
  for (const { index } of next) whole[index] += 1;
  return whole;
}
