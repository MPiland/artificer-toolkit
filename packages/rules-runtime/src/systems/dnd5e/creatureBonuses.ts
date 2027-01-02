import { outcomeBonusAmount } from '../../outcomeBonusAmount.js'
import { abilityModifier } from './abilityModifier.js'

/** What a Creature's bonus rows read: its ability scores and its proficiency bonus. */
export type CreatureBonusFacts = {
  abilityScores: unknown
  proficiencyBonus: unknown
}

const isNumeric = (value: unknown): value is number | null | undefined =>
  value === null || value === undefined || Number.isFinite(value)

/**
 * What a Creature's bonus rows add together, each rounded down; null for a row it cannot read
 * (`CREATURE_BONUS_KINDS`) or a fact it lacks.
 */
export function creatureBonusTotal(rows: unknown, facts: CreatureBonusFacts): number | null {
  if (!Array.isArray(rows)) return null
  const scores = new Map<string, unknown>(Object.entries(facts.abilityScores ?? {}))
  let total = 0
  for (const row of rows as readonly unknown[]) {
    if (!row || typeof row !== 'object') return null
    const { bonusKind, ability, min, max, multiplier } = row as Record<string, unknown>
    if (!isNumeric(min) || !isNumeric(max) || !isNumeric(multiplier)) return null
    const score = typeof ability === 'string' ? scores.get(ability) : undefined
    const value =
      bonusKind === 'ABILITY_BONUS' && typeof score === 'number'
        ? abilityModifier(score)
        : bonusKind === 'PROFICIENCY_BONUS' && typeof facts.proficiencyBonus === 'number'
          ? facts.proficiencyBonus
          : null
    if (value === null) return null
    total += Math.floor(outcomeBonusAmount(value, { min, max, multiplier }))
  }
  return Number.isSafeInteger(total) ? total : null
}
