import { type DamageAuthored, type DamageDicePayload, type DamageFixedPayload } from '#authored'
import { buildNodeMap } from '#utils'
import { type AllUnionFields } from 'type-fest'

// Helper type to extract element type from array property
type ArrayElementAt<T, K extends keyof T> = NonNullable<T[K]> extends (infer U)[] ? U : never

type DamageArrayElement = ArrayElementAt<
  AllUnionFields<DamageDicePayload | DamageFixedPayload>,
  'levels'
>

type DamageUnioned = AllUnionFields<DamageAuthored>

const damageLevelScalingEntry = buildNodeMap<DamageArrayElement>()

export const DAMAGE_LEVEL_SCALING_ENTRY_NODE_MAP = damageLevelScalingEntry.define(
  'damageLevelScalingEntry',
  ({ map, nodes, cond }) => {
    map.clearWhenHidden(['diceConfig', 'amount'])
    const { number, text } = nodes
    const parent = cond.parent<DamageUnioned>()

    map
      .set(
        'level',
        number(['level'], 'Level', {
          order: 1,
          requiredIf: true
        })
      )
      .set(
        'diceConfig',
        text(['diceConfig'], 'Damage Dice', {
          constraints: { format: 'DICE' },
          order: 2,
          requiredIf: true,
          showIf: parent.field(['valueKind']).eq('DICE')
        })
      )
      .set(
        'amount',
        number(['amount'], 'Damage Amount', {
          order: 2,
          constraints: { minimum: 0 },
          requiredIf: true,
          showIf: parent.field(['valueKind']).eq('FIXED')
        })
      )
  },
  { collection: { keyLabelFrom: 'scalingSource' } }
)
