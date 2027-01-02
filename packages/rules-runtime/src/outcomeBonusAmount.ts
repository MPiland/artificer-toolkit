/** What one bonus row adds: the value it reads times its multiplier, between its minimum and maximum. */
export function outcomeBonusAmount(
  value: number,
  bonus: { min?: number | null; max?: number | null; multiplier?: number | null }
): number {
  const scaled = value * (bonus.multiplier ?? 1)
  return Math.min(Math.max(scaled, bonus.min ?? -Infinity), bonus.max ?? Infinity)
}
