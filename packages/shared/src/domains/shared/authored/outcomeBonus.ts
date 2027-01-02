import type { OUTCOME_BONUS_PLACES, OutcomeBonusKind, OutcomeBonusPlace } from '#core'

type OutcomeBonusSource = {
  ABILITY_BONUS: { ability: string }
  PROFICIENCY_BONUS: object
  SKILL_BONUS: { skillId: string }
  CLASS_LEVEL: { classId: string }
}

/**
 * One row that adds to an amount: what it reads, times its multiplier, held between its minimum and
 * maximum. `Place` limits it to the kinds read there (`OUTCOME_BONUS_PLACES`).
 */
export type OutcomeBonusAuthored<Place extends OutcomeBonusPlace = OutcomeBonusPlace> = {
  [Kind in OutcomeBonusKind]: {
    id: string
    bonusKind: Kind
    min?: number
    max?: number
    multiplier?: number
    order: number
  } & OutcomeBonusSource[Kind]
}[(typeof OUTCOME_BONUS_PLACES)[Place][number]]
