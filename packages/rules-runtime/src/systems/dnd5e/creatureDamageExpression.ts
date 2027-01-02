import { creatureBonusTotal, type CreatureBonusFacts } from './creatureBonuses.js'

/**
 * Resolves the bounded Creature-only `XdY + bonuses` source form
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
  const bonuses = creatureBonusTotal(
    input.outcome.bonuses ?? [],
    creatureBonusFacts(input.sourceDerivedFacts)
  )
  if (typeof weaponDamageBonus !== 'number' || bonuses === null) return null
  const modifier = weaponDamageBonus + bonuses
  if (!Number.isSafeInteger(modifier)) return null
  return modifier === 0 ? dice : `${dice}${modifier > 0 ? '+' : ''}${modifier}`
}

/**
 * A Creature's unscaled heal as its stat block resolves it: its dice plus its bonus rows, or the fixed
 * amount its bonus rows add to. Null for any other heal, which needs no resolved expression.
 */
export function resolveCreatureHealExpression(
  outcome: Record<string, unknown>,
  sourceDerivedFacts: Record<string, unknown>
): string | null {
  const value: unknown = Array.isArray(outcome.values) ? outcome.values[0] : undefined
  const rows = outcome.bonuses ?? []
  const bonuses = creatureBonusTotal(rows, creatureBonusFacts(sourceDerivedFacts))
  if (outcome.scalingKind !== 'NONE' || !value || typeof value !== 'object' || bonuses === null)
    return null
  const { dice, amount } = value as Record<string, unknown>
  if (typeof dice === 'string')
    return bonuses === 0 ? dice : `${dice}${bonuses > 0 ? '+' : ''}${bonuses}`
  return typeof amount === 'number' && Array.isArray(rows) && rows.length > 0
    ? String(Math.max(0, amount + bonuses))
    : null
}

const creatureBonusFacts = ({
  statBlock,
  proficiencyBonus
}: Record<string, unknown>): CreatureBonusFacts => ({
  abilityScores: (statBlock as { abilityScores?: unknown } | null | undefined)?.abilityScores,
  proficiencyBonus
})
