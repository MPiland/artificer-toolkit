import { outcomeBonusAmount } from '../../outcomeBonusAmount.js'
import type { SavingThrowDcBonus, SavingThrowDcFacts } from '../../savingThrowCapability.js'

/**
 * The DC of an authored saving throw: the owner's spell save DC, a fixed DC, or `baseDc` plus its bonuses.
 * Null when the owner lacks something the DC reads.
 */
export function resolveSavingThrowDc(
  savingThrow: {
    dcMethod: string
    baseDc?: number | null
    bonuses?: readonly SavingThrowDcBonus[]
  },
  facts: SavingThrowDcFacts
): number | null {
  if (savingThrow.dcMethod === 'SOURCE_SAVE_DC') return facts.spellSaveDc
  let dc = savingThrow.baseDc ?? null
  if (dc === null || savingThrow.dcMethod === 'FIXED_DC') return dc
  for (const bonus of savingThrow.bonuses ?? []) {
    const value =
      bonus.bonusKind === 'PROFICIENCY_BONUS'
        ? facts.proficiencyBonus
        : facts.abilityModifier(bonus.ability)
    if (value === null) return null
    dc += Math.floor(outcomeBonusAmount(value, bonus))
  }
  return dc
}
