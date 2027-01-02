import {
  DAMAGE_VALUE_KIND,
  EFFECT_KIND,
  PATH_CODE,
  PATH_GROUP_TYPE,
  PATH_USAGE,
  RANGE_KIND,
  SCALING,
  TARGET_DISPOSITION_KIND,
  TARGET_SELECTION_KIND,
  TRIGGER,
  type EffectAuthored
} from '@artificer-toolkit/shared'
import { actionId } from './shared.js'

/**
 * The printed creature Sneak Attack ("once per turn ... when it hits a target with a weapon
 * attack"): a once-per-turn `ON_HIT` rider of the weapon's damage type, gated as the Rogue's is
 * (advantage, or an able enemy of the target within 5 feet and no disadvantage) but without its
 * finesse check. One passive Effect per weapon trigger; the two share the Feature's one use. Each
 * takes the IDs `actionId(creatureIndex, localIndex + 0..11)`, the ranged one from `+ 16`.
 */
export function sneakAttackEffects(
  creatureIndex: number,
  localIndex: number,
  diceConfig: string
): EffectAuthored[] {
  return [TRIGGER.MELEE_WEAPON_ATTACK, TRIGGER.RANGED_WEAPON_ATTACK].map((triggerCode, variant) => {
    const id = (offset: number) => actionId(creatureIndex, localIndex + variant * 16 + offset)
    const roll = (rollMode: string, negated?: true) => ({
      kind: 'PREDICATE' as const,
      constraint: 'INCLUDE' as const,
      predicateCode: 'ATTACK_ROLL_MODE' as const,
      rollMode,
      ...(negated && { negated })
    })
    const gates = [
      [roll('ADVANTAGE')],
      [
        {
          kind: 'PREDICATE' as const,
          constraint: 'INCLUDE' as const,
          predicateCode: 'ENEMY_NEAR_TARGET' as const,
          distance: { amount: 5, unit: 'FEET' as const }
        },
        roll('DISADVANTAGE', true)
      ]
    ]
    return {
      id: id(0),
      order: variant + 1,
      invocation: {
        kind: 'PASSIVE' as const,
        triggerCode,
        range: { id: id(1), rangeKind: RANGE_KIND.SPECIAL },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.SINGLE_TARGET,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: id(2),
          order: 1,
          pathCode: PATH_CODE.ON_HIT,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          usage: PATH_USAGE.ONCE_PER_TURN,
          restrictions: {
            id: id(4),
            groups: gates.map((conditions, index) => ({
              id: id(5 + index),
              order: index,
              contexts: [
                {
                  id: id(7 + index),
                  order: 0,
                  subject: 'EQUIPMENT' as const,
                  authoringModeKind: 'ALL' as const,
                  conditions: conditions.map((condition, order) => ({
                    ...condition,
                    id: id(9 + index + order),
                    order
                  }))
                }
              ]
            }))
          },
          results: [
            {
              id: `${id(2)}__result`,
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: id(3),
                  effectKind: EFFECT_KIND.DAMAGE,
                  usesTriggeringWeaponDamageType: true,
                  valueKind: DAMAGE_VALUE_KIND.DICE,
                  scalingKind: SCALING.NONE,
                  diceConfig
                }
              ]
            }
          ]
        }
      ]
    }
  })
}
