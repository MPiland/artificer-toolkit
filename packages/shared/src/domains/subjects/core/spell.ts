import type { CoreMeta } from '#core'
import { valuesOf } from '#utils'

export const SPELL_ATTRIBUTE = {
  CONCENTRATION: 'CONCENTRATION',
  RITUAL: 'RITUAL',
  ADDS_TO_WEAPON_ATTACK: 'ADDS_TO_WEAPON_ATTACK'
} as const

export type SpellAttribute = keyof typeof SPELL_ATTRIBUTE

export type SpellAttributeOption = CoreMeta<SpellAttribute>

export const SPELL_ATTRIBUTE_REGISTRY: Record<SpellAttribute, SpellAttributeOption> = {
  CONCENTRATION: {
    code: SPELL_ATTRIBUTE.CONCENTRATION,
    label: 'Concentration',
    description:
      'The spell requires concentration to maintain the spell which ends if the caster is incapacitated or dies.'
  },

  RITUAL: {
    code: SPELL_ATTRIBUTE.RITUAL,
    label: 'Ritual',
    description:
      'The spell requires a ritual to cast which requires the character to remain casting for a longer time.'
  },

  ADDS_TO_WEAPON_ATTACK: {
    code: SPELL_ATTRIBUTE.ADDS_TO_WEAPON_ATTACK,
    label: 'Adds to Weapon Attack',
    description: 'The spell adds to the weapon attack.'
  }
} as const

export const SPELL_ATTRIBUTE_OPTIONS = valuesOf(
  SPELL_ATTRIBUTE_REGISTRY
) as readonly SpellAttributeOption[]

export const SPELL_COMPONENT = {
  VERBAL: 'VERBAL',
  SOMATIC: 'SOMATIC',
  MATERIAL: 'MATERIAL'
} as const

export type SpellComponent = keyof typeof SPELL_COMPONENT

export type SpellComponentOption = CoreMeta<SpellComponent>

export const SPELL_COMPONENT_REGISTRY: Record<SpellComponent, SpellComponentOption> = {
  VERBAL: {
    code: SPELL_COMPONENT.VERBAL,
    label: 'Verbal',
    description: 'The spell requires spoken words as part of casting.'
  },
  SOMATIC: {
    code: SPELL_COMPONENT.SOMATIC,
    label: 'Somatic',
    description: 'The spell requires gestures or hand movements to cast.'
  },
  MATERIAL: {
    code: SPELL_COMPONENT.MATERIAL,
    label: 'Material',
    description: 'The spell requires one or more physical materials to cast.'
  }
} as const

export const SPELL_COMPONENT_OPTIONS = valuesOf(
  SPELL_COMPONENT_REGISTRY
) as readonly SpellComponentOption[]

/** A casting time as SRD 5.1 prints it: one action, bonus action or reaction, or minutes or hours. */
export const CASTING_TIME_UNIT_CODE = {
  ACTION: 'ACTION',
  BONUS_ACTION: 'BONUS_ACTION',
  REACTION: 'REACTION',
  MINUTE: 'MINUTE',
  HOUR: 'HOUR'
} as const

export type CastingTimeUnitCode = keyof typeof CASTING_TIME_UNIT_CODE

/** `noun` is the unit as a printed casting time names it: "1 action", "10 minutes". */
export type CastingTimeUnitOption = CoreMeta<CastingTimeUnitCode> & { noun: string }

export const CASTING_TIME_UNIT_REGISTRY: Record<CastingTimeUnitCode, CastingTimeUnitOption> = {
  [CASTING_TIME_UNIT_CODE.ACTION]: {
    code: CASTING_TIME_UNIT_CODE.ACTION,
    label: 'Action',
    noun: 'action',
    description: 'Cast with the action of a turn.'
  },
  [CASTING_TIME_UNIT_CODE.BONUS_ACTION]: {
    code: CASTING_TIME_UNIT_CODE.BONUS_ACTION,
    label: 'Bonus Action',
    noun: 'bonus action',
    description: 'Cast with the bonus action of a turn.'
  },
  [CASTING_TIME_UNIT_CODE.REACTION]: {
    code: CASTING_TIME_UNIT_CODE.REACTION,
    label: 'Reaction',
    noun: 'reaction',
    description: 'Cast in response to something, on any turn.'
  },
  [CASTING_TIME_UNIT_CODE.MINUTE]: {
    code: CASTING_TIME_UNIT_CODE.MINUTE,
    label: 'Minutes',
    noun: 'minute',
    description: 'Cast over a number of minutes.'
  },
  [CASTING_TIME_UNIT_CODE.HOUR]: {
    code: CASTING_TIME_UNIT_CODE.HOUR,
    label: 'Hours',
    noun: 'hour',
    description: 'Cast over a number of hours.'
  }
}

export const CASTING_TIME_UNIT_OPTIONS = valuesOf(
  CASTING_TIME_UNIT_REGISTRY
) as readonly CastingTimeUnitOption[]

/**
 * A casting time as a spell's line prints it: "1 action", "1 reaction", "10 minutes". Only minutes
 * and hours state an amount; an action, bonus action or reaction is always one.
 */
export function formatCastingTime(castingTime: {
  unit: CastingTimeUnitCode
  amount?: number
}): string {
  const amount = castingTime.amount ?? 1
  const { noun } = CASTING_TIME_UNIT_REGISTRY[castingTime.unit]
  return `${amount} ${noun}${amount === 1 ? '' : 's'}`
}

/**
 * Whether casting takes minutes or hours. The caster begins such a spell with an action, so it has
 * no casting time of one action for the rules that ask (D243).
 */
export function isLongCastingTime(unit: CastingTimeUnitCode): unit is 'MINUTE' | 'HOUR' {
  return unit === CASTING_TIME_UNIT_CODE.MINUTE || unit === CASTING_TIME_UNIT_CODE.HOUR
}

// FOR FUTURE USE WHEN NEEDING RUNTIME CHECKING

export const CONCENTRATION_TYPE_CODE = {
  NONE: 'NONE',
  AFTER_CASTING: 'AFTER_CASTING',
  DURING_CASTING: 'DURING_CASTING'
} as const

export type ConcentrationTypeCode = keyof typeof CONCENTRATION_TYPE_CODE

export type ConcentrationTypeOption = CoreMeta<ConcentrationTypeCode>

export const CONCENTRATION_TYPE_REGISTRY: Record<ConcentrationTypeCode, ConcentrationTypeOption> = {
  [CONCENTRATION_TYPE_CODE.NONE]: {
    code: CONCENTRATION_TYPE_CODE.NONE,
    label: 'No Concentration',
    description: 'No concentration required.'
  },
  [CONCENTRATION_TYPE_CODE.DURING_CASTING]: {
    code: CONCENTRATION_TYPE_CODE.DURING_CASTING,
    label: 'During Casting',
    description: 'Concentration required while casting.'
  },
  [CONCENTRATION_TYPE_CODE.AFTER_CASTING]: {
    code: CONCENTRATION_TYPE_CODE.AFTER_CASTING,
    label: 'After Casting',
    description: 'Concentration required to sustain effects.'
  }
} as const

export const CONCENTRATION_TYPE_OPTIONS = valuesOf(
  CONCENTRATION_TYPE_REGISTRY
) as readonly ConcentrationTypeOption[]
