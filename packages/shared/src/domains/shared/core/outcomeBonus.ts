import type { CoreMeta } from '#core'

export const OUTCOME_BONUS_KIND = {
  ABILITY_BONUS: 'ABILITY_BONUS',
  PROFICIENCY_BONUS: 'PROFICIENCY_BONUS',
  SKILL_BONUS: 'SKILL_BONUS',
  CLASS_LEVEL: 'CLASS_LEVEL'
} as const

export type OutcomeBonusKind = keyof typeof OUTCOME_BONUS_KIND

export const OUTCOME_BONUS_REGISTRY: Record<OutcomeBonusKind, CoreMeta<OutcomeBonusKind>> = {
  ABILITY_BONUS: {
    code: 'ABILITY_BONUS',
    label: 'Ability Modifier',
    description: 'Adds an ability modifier.'
  },
  PROFICIENCY_BONUS: {
    code: 'PROFICIENCY_BONUS',
    label: 'Proficiency Bonus',
    description: 'Adds the proficiency bonus.'
  },
  SKILL_BONUS: {
    code: 'SKILL_BONUS',
    label: 'Skill Bonus',
    description: 'Adds the total bonus of a skill.'
  },
  CLASS_LEVEL: {
    code: 'CLASS_LEVEL',
    label: 'Class Level',
    description: 'Adds the level in a class.'
  }
}

/**
 * The places an amount takes bonus rows, and the kinds the reader of each knows. The contracts accept,
 * and the authoring maps offer, exactly these. To add a kind to a place, teach its reader first.
 */
export const OUTCOME_BONUS_PLACES = {
  DAMAGE: ['ABILITY_BONUS', 'PROFICIENCY_BONUS', 'SKILL_BONUS'],
  HEALING: ['ABILITY_BONUS', 'PROFICIENCY_BONUS', 'CLASS_LEVEL'],
  DAMAGE_REDUCTION: ['ABILITY_BONUS', 'PROFICIENCY_BONUS', 'CLASS_LEVEL'],
  CHARGES: ['ABILITY_BONUS', 'PROFICIENCY_BONUS', 'SKILL_BONUS'],
  SAVE_DC: ['ABILITY_BONUS', 'PROFICIENCY_BONUS']
} as const satisfies Record<string, readonly OutcomeBonusKind[]>

/**
 * The kinds a Creature's readers know, in every place: it holds ability scores and a proficiency bonus,
 * and no class levels. Its form offers, and its contract accepts, only these.
 */
export const CREATURE_BONUS_KINDS: readonly OutcomeBonusKind[] = [
  'ABILITY_BONUS',
  'PROFICIENCY_BONUS'
]

export type OutcomeBonusPlace = keyof typeof OUTCOME_BONUS_PLACES

export const OUTCOME_BONUS_PLACE_CODES = Object.keys(OUTCOME_BONUS_PLACES) as OutcomeBonusPlace[]

export const outcomeBonusMapId = (place: OutcomeBonusPlace) => `outcomeBonus.${place}` as const
