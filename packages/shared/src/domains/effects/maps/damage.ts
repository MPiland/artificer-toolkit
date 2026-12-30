import {
  type DamageAuthored,
  type DamageDicePayload,
  type DamageFixedPayload,
  type OutcomeAuthored
} from '#authored'
import { buildNodeMap, type NodeMap } from '#utils'
import { type AllUnionFields } from 'type-fest'

// Helper type to extract element type from array property
type ArrayElementAt<T, K extends keyof T> = NonNullable<T[K]> extends (infer U)[] ? U : never

type DamageArrayElement = ArrayElementAt<
  AllUnionFields<DamageDicePayload | DamageFixedPayload>,
  'levels'
>

type DamageUnioned = AllUnionFields<DamageAuthored>

type OutcomeNode = AllUnionFields<OutcomeAuthored>
type OutcomeBreakpointNode = NonNullable<OutcomeNode['breakpoints']>[number]
type OutcomeBreakpointValueNode = AllUnionFields<OutcomeBreakpointNode['value']>

const outcomeBreakpoint = buildNodeMap<OutcomeBreakpointNode>()
const outcomeBreakpointValue = buildNodeMap<OutcomeBreakpointValueNode>()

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

const OUTCOME_BREAKPOINT_VALUE_NODE_MAP: NodeMap<OutcomeBreakpointValueNode> =
  outcomeBreakpointValue.define('outcomeBreakpointValue', ({ map, nodes, cond }) => {
    const { number, text } = nodes
    const outcome = cond.ancestor<OutcomeNode>(2)

    map
      .set(
        'amount',
        number(['amount'], 'Amount', {
          constraints: { minimum: 0 },
          requiredIf: true,
          showIf: outcome.field(['valueKind']).eq('FIXED')
        })
      )
      .set(
        'diceConfig',
        text(['diceConfig'], 'Dice', {
          constraints: { format: 'DICE' },
          requiredIf: true,
          showIf: outcome.field(['valueKind']).eq('DICE')
        })
      )
  })

export const OUTCOME_BREAKPOINT_NODE_MAP: NodeMap<OutcomeBreakpointNode> = outcomeBreakpoint.define(
  'outcomeBreakpoint',
  ({ map, nodes }) => {
    const { number, groupObject } = nodes

    map.set('level', number(['level'], 'Level', { requiredIf: true })).set(
      'value',
      groupObject(['value'], 'Value', () => OUTCOME_BREAKPOINT_VALUE_NODE_MAP, {
        presentation: 'inline',
        requiredIf: true
      })
    )
  },
  { collection: { keyLabelFrom: 'scalingSource' } }
)
