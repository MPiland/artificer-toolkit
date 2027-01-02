import { assertNever } from '#utils'

import type { ChargeAuthored, OwnedChargeAuthored } from '#authored'
import { SCALING, type OwnedChargeLimitKind, type ChargeResetKind } from '#core'
import { compileOutcomeBonus, type CompiledOutcomeBonus } from './outcomeBonus.js'

export type CompiledChargeLimitPayloadByKind = {
  ABILITY_MODIFIER: {
    ability: string
    multiplier?: number
    min?: number
    max?: number
  }
  CHARACTER_LEVEL: {
    multiplier?: number
    min?: number
    max?: number
  }
  CLASS_LEVEL: {
    classId: string
    multiplier?: number
    min?: number
    max?: number
  }
  PARENT_CLASS_LEVEL: {
    multiplier?: number
    min?: number
    max?: number
  }
  SPELL_CAST_LEVEL: {
    multiplier?: number
    min?: number
    max?: number
  }
  FIXED_AMOUNT: {
    amount: number
  }
}

export type CompiledCharge<L extends OwnedChargeLimitKind = OwnedChargeLimitKind> =
  | ({
      id: string
      resetKind: ChargeResetKind
      rechargeMinimumRoll?: number
      limitKind: Exclude<L, 'FIXED_AMOUNT'>
      bonuses?: CompiledOutcomeBonus[]
      scalingKind: typeof SCALING.NONE
    } & CompiledChargeLimitPayloadByKind[Exclude<L, 'FIXED_AMOUNT'>])
  | {
      id: string
      resetKind: ChargeResetKind
      rechargeMinimumRoll?: number
      limitKind: 'FIXED_AMOUNT'
      bonuses?: CompiledOutcomeBonus[]
      scalingKind: typeof SCALING.NONE
      amount: number
    }
  | {
      id: string
      resetKind: ChargeResetKind
      rechargeMinimumRoll?: number
      limitKind: 'FIXED_AMOUNT'
      bonuses?: CompiledOutcomeBonus[]
      scalingKind: typeof SCALING.PER_LEVEL
      levels: {
        id: string
        level: number
        amount: number
      }[]
    }

export type CompiledSourceCharge = {
  id: string
  limitKind: 'SOURCE_CHARGES'
  scalingKind: typeof SCALING.NONE
  cost: number
}

export type CompiledChargeUse = CompiledCharge | CompiledSourceCharge

export function compileCharge(authored: OwnedChargeAuthored): CompiledCharge {
  const bonuses =
    authored.bonuses && authored.bonuses.length
      ? authored.bonuses.map(compileOutcomeBonus)
      : undefined

  const base = {
    id: authored.id,
    resetKind: authored.resetKind,
    ...(authored.rechargeMinimumRoll === undefined
      ? {}
      : { rechargeMinimumRoll: authored.rechargeMinimumRoll }),
    bonuses
  }

  switch (authored.limitKind) {
    case 'ABILITY_MODIFIER':
      return {
        ...base,
        limitKind: authored.limitKind,
        scalingKind: SCALING.NONE,
        ability: authored.ability,
        multiplier: authored.multiplier,
        min: authored.min,
        max: authored.max
      }

    case 'CHARACTER_LEVEL':
    case 'PARENT_CLASS_LEVEL':
    case 'SPELL_CAST_LEVEL':
      return {
        ...base,
        limitKind: authored.limitKind,
        scalingKind: SCALING.NONE,
        multiplier: authored.multiplier,
        min: authored.min,
        max: authored.max
      }

    case 'CLASS_LEVEL':
      return {
        ...base,
        limitKind: authored.limitKind,
        scalingKind: SCALING.NONE,
        classId: authored.classId,
        multiplier: authored.multiplier,
        min: authored.min,
        max: authored.max
      }

    case 'FIXED_AMOUNT':
      switch (authored.scalingKind) {
        case SCALING.NONE:
          return {
            ...base,
            limitKind: 'FIXED_AMOUNT',
            scalingKind: SCALING.NONE,
            amount: authored.amount
          }

        case SCALING.PER_LEVEL:
          return {
            ...base,
            limitKind: 'FIXED_AMOUNT',
            scalingKind: SCALING.PER_LEVEL,
            levels: authored.levels.map((entry) => ({
              id: entry.id,
              level: entry.level,
              amount: entry.amount
            }))
          }

        default:
          return assertNever(authored)
      }

    default:
      return assertNever(authored)
  }
}

export function compileChargeUse(authored: ChargeAuthored<true>): CompiledChargeUse {
  if (authored.limitKind === 'SOURCE_CHARGES') {
    return {
      id: authored.id,
      limitKind: authored.limitKind,
      scalingKind: SCALING.NONE,
      cost: authored.cost
    }
  }

  return compileCharge(authored)
}
