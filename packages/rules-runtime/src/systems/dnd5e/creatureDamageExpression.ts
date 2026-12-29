import { abilityModifier } from './abilityModifier.js'

/**
 * Resolves the bounded Creature-only `XdY + ability modifier` source form
 * from immutable stat-block facts.  This happens while facts are bound under
 * the Encounter lock; the authored outcome still owns every die, bonus, and
 * bound, plus the `damageBonus` its bound loadout weapon adds (ATTACK-6.3).
 * Character callers continue to supply their already-resolved expressions
 * through their policy output.
 */
export function resolveCreatureDamageExpression(input: {
  outcome: Record<string, unknown>
  sourceDerivedFacts: Record<string, unknown>
  /** The source's locked hit points; they select authored half-hit-point dice (a swarm's). */
  sourceHitPoints: { current: number; maximum: number } | null
}): string | null {
  const values = input.outcome.values
  if (!Array.isArray(values) || values.length !== 1) return null
  const [value] = values
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { dice: fullDice, halfHitPointsDice } = value as Record<string, unknown>
  if (typeof fullDice !== 'string') return null
  let dice = fullDice
  if (typeof halfHitPointsDice === 'string') {
    // "If the swarm has half of its hit points or fewer" reads the source's current hit points.
    if (!input.sourceHitPoints) return null
    if (2 * input.sourceHitPoints.current <= input.sourceHitPoints.maximum) dice = halfHitPointsDice
  }
  const weaponDamageBonus = input.outcome.damageBonus ?? 0
  const bonuses = input.outcome.bonuses ?? []
  if (typeof weaponDamageBonus !== 'number' || !Array.isArray(bonuses)) return null
  const abilityScores = (input.sourceDerivedFacts.statBlock as { abilityScores?: unknown } | null)
    ?.abilityScores
  const scoresRead =
    abilityScores && typeof abilityScores === 'object' && !Array.isArray(abilityScores)
  if (bonuses.length > 0 && !scoresRead) return null
  let modifier = weaponDamageBonus
  for (const bonus of bonuses) {
    if (!bonus || typeof bonus !== 'object' || Array.isArray(bonus)) return null
    const row = bonus as Record<string, unknown>
    if (row.bonusKind !== 'ABILITY_BONUS' || typeof row.ability !== 'string') return null
    const score = (abilityScores as Record<string, unknown>)[row.ability]
    if (typeof score !== 'number' || !Number.isSafeInteger(score)) return null
    const multiplier = row.multiplier === null || row.multiplier === undefined ? 1 : row.multiplier
    if (typeof multiplier !== 'number' || !Number.isSafeInteger(multiplier)) return null
    let resolved = abilityModifier(score) * multiplier
    if (row.min !== null && row.min !== undefined) {
      if (typeof row.min !== 'number' || !Number.isSafeInteger(row.min)) return null
      resolved = Math.max(resolved, row.min)
    }
    if (row.max !== null && row.max !== undefined) {
      if (typeof row.max !== 'number' || !Number.isSafeInteger(row.max)) return null
      resolved = Math.min(resolved, row.max)
    }
    modifier += resolved
  }
  if (!Number.isSafeInteger(modifier)) return null
  return modifier === 0 ? dice : `${dice}${modifier > 0 ? '+' : ''}${modifier}`
}
