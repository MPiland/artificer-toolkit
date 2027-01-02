import type {
  TargetAbilityFloorAuthored,
  TargetRequirementAuthored,
  TargetingAuthored
} from '#authored'
import {
  TARGET_DISPOSITION_KIND_OPTIONS,
  TARGET_SELECTION_KIND_OPTIONS,
  TARGET_SELF_POLICY_OPTIONS
} from '#core'
import { buildNodeMap, type NodeMap } from '#utils'
import { createBreakpointScalingNodeMap } from '../../shared/maps/scaling.js'

const targeting = buildNodeMap<TargetingAuthored>()

type TargetCountAuthored = {
  amount: number
}

const targetCount = buildNodeMap<TargetCountAuthored>()

const TARGET_COUNT_NODE_MAP = targetCount.define('targetCount', ({ map, nodes }) => {
  const { number } = nodes

  map.set(
    'amount',
    number(['amount'], 'Amount', {
      order: 1,
      requiredIf: true
    })
  )
})

export const TARGET_COUNT_SCALING_NODE_MAP = createBreakpointScalingNodeMap(
  'targetCountScaling',
  'Target Count',
  TARGET_COUNT_NODE_MAP
)

type HitPointPoolAuthored = {
  diceConfig: string
}

const hitPointPool = buildNodeMap<HitPointPoolAuthored>()

const HIT_POINT_POOL_NODE_MAP = hitPointPool.define('hitPointPool', ({ map, nodes }) => {
  const { text } = nodes

  map.set(
    'diceConfig',
    text(['diceConfig'], 'Pool Dice', {
      constraints: { format: 'DICE' },
      order: 1,
      requiredIf: true
    })
  )
})

const HIT_POINT_POOL_SCALING_NODE_MAP = createBreakpointScalingNodeMap(
  'hitPointPoolScaling',
  'Hit Point Pool',
  HIT_POINT_POOL_NODE_MAP
)

type SizeLimitAuthored = {
  stepsAboveActor: number
}

const sizeLimit = buildNodeMap<SizeLimitAuthored>()

const SIZE_LIMIT_NODE_MAP = sizeLimit.define('sizeLimit', ({ map, nodes }) => {
  const { number } = nodes

  map.set(
    'stepsAboveActor',
    number(['stepsAboveActor'], 'Size Steps Above the User', {
      order: 1,
      requiredIf: true
    })
  )
})

const targetAbilityFloor = buildNodeMap<TargetAbilityFloorAuthored>()

const TARGET_ABILITY_FLOOR_NODE_MAP = targetAbilityFloor.define(
  'targetAbilityFloor',
  ({ map, nodes, data }) => {
    map
      .set(
        'ability',
        nodes.selectSingle(
          ['ability'],
          'Ability',
          {
            kind: 'DATA',
            relationship: data.table('abilities', { selectColumns: ['id', 'label', 'description'] })
          },
          { requiredIf: true }
        )
      )
      .set(
        'score',
        nodes.number(['score'], 'At or Below', { constraints: { minimum: 0 }, requiredIf: true })
      )
  }
)

const targetRequirement = buildNodeMap<TargetRequirementAuthored>()

const TARGET_REQUIREMENT_NODE_MAP: NodeMap<TargetRequirementAuthored> = targetRequirement.define(
  'targetRequirement',
  ({ map, nodes, cond, logic, data }) => {
    map.clearWhenHidden(['conditionIds', 'source', 'direction'])
    const { selectSingle, selectMulti } = nodes
    const local = cond.local()
    const { table } = data
    const holdsCondition = local.field(['kind']).eq('HAS_CONDITION')
    const needsConditions = logic.or([
      holdsCondition,
      local.field(['kind']).eq('LACKS_CONDITION'),
      local.field(['kind']).eq('NOT_IMMUNE_TO_CONDITION')
    ])
    const needsSight = local.field(['kind']).eq('SIGHT')

    map
      .set(
        'kind',
        selectSingle(
          ['kind'],
          'Requirement',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              {
                code: 'HAS_CONDITION',
                label: 'Target has a condition',
                description: 'The target holds one of the conditions, from the user or from anyone.'
              },
              {
                code: 'LACKS_CONDITION',
                label: 'Target lacks every condition',
                description:
                  'The target holds none of the conditions (a creature that is not deafened).'
              },
              {
                code: 'NOT_IMMUNE_TO_CONDITION',
                label: 'Target is not immune',
                description:
                  'The target is immune to none of the conditions (a creature that can be charmed).'
              },
              {
                code: 'SIGHT',
                label: 'One sees the other',
                description: 'The user sees the target, or the target sees the user.'
              },
              {
                code: 'AT_ZERO_HIT_POINTS',
                label: 'Target is at 0 hit points',
                description: 'The target has 0 hit points and is not dead.'
              }
            ]
          },
          { order: 1, requiredIf: true }
        )
      )
      .set(
        'conditionIds',
        selectMulti(
          ['conditionIds'],
          'Conditions',
          {
            kind: 'DATA',
            relationship: table('condition_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          { order: 2, showIf: needsConditions, requiredIf: needsConditions }
        )
      )
      .set(
        'source',
        selectSingle(
          ['source'],
          'Held From',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'ACTOR', label: 'The user' },
              { code: 'ANY', label: 'Anyone' }
            ]
          },
          { order: 3, showIf: holdsCondition, requiredIf: holdsCondition }
        )
      )
      .set(
        'direction',
        selectSingle(
          ['direction'],
          'Sight',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'ACTOR_SEES_TARGET', label: 'The user sees the target' },
              { code: 'TARGET_SEES_ACTOR', label: 'The target sees the user' }
            ]
          },
          { order: 4, showIf: needsSight, requiredIf: needsSight }
        )
      )
  }
)

export const TARGETING_NODE_MAP: NodeMap<TargetingAuthored> = targeting.define(
  'targeting',
  ({ map, nodes, cond, logic, data }) => {
    map.clearWhenHidden([
      'dispositionKind',
      'self',
      'heldBySource',
      'targetRequirements',
      'maxTargets',
      'maxTargetsScaling',
      'hitPointPool',
      'hitPointPoolScaling',
      'hitPointPoolIgnoredConditionIds',
      'allowedCreatureTypeIds',
      'excludedCreatureTypeIds',
      'excludesAbilityAtOrBelow',
      'allowRepeatedTargets'
    ])
    const { selectSingle, selectMulti, number, groupObject, groupArray } = nodes
    const { not } = logic
    const local = cond.local()
    const { table } = data

    map
      .set(
        'selectionKind',
        selectSingle(
          ['selectionKind'],
          'Target Selection',
          {
            kind: 'INLINE_OPTIONS',
            options: TARGET_SELECTION_KIND_OPTIONS
          },
          {
            order: 1,
            requiredIf: true
          }
        )
      )
      .set(
        'dispositionKind',
        selectSingle(
          ['dispositionKind'],
          'Target Eligibility',
          {
            kind: 'INLINE_OPTIONS',
            options: TARGET_DISPOSITION_KIND_OPTIONS
          },
          {
            order: 2,
            showIf: not(local.field(['selectionKind']).eq('SELF'))
          }
        )
      )
      .set(
        'self',
        selectSingle(
          ['self'],
          'Naming the User',
          {
            kind: 'INLINE_OPTIONS',
            options: TARGET_SELF_POLICY_OPTIONS
          },
          {
            order: 10,
            showIf: local.field(['selectionKind']).eq('SINGLE_TARGET')
          }
        )
      )
      .set(
        'sizeLimit',
        groupObject(['sizeLimit'], 'Size Limit', () => SIZE_LIMIT_NODE_MAP, {
          presentation: 'inline',
          order: 11,
          showIf: local.field(['selectionKind']).eq('SINGLE_TARGET')
        })
      )
      .set(
        'heldBySource',
        nodes.toggle(['heldBySource'], 'Only Creatures Held by the User', {
          order: 12,
          showIf: local.field(['selectionKind']).eq('SINGLE_TARGET')
        })
      )
      .set(
        'targetRequirements',
        groupArray(
          ['targetRequirements'],
          'Target Requirements',
          () => TARGET_REQUIREMENT_NODE_MAP,
          {
            presentation: 'inline',
            order: 13,
            showIf: local.field(['selectionKind']).eq('SINGLE_TARGET')
          }
        )
      )
      .set(
        'maxTargets',
        number(['maxTargets'], 'Maximum Targets', {
          order: 3,
          showIf: local.field(['selectionKind']).eq('CHOSEN_CREATURES')
        })
      )
      .set(
        'maxTargetsScaling',
        groupObject(
          ['maxTargetsScaling'],
          'Maximum Targets Scaling',
          () => TARGET_COUNT_SCALING_NODE_MAP,
          {
            presentation: 'inline',
            order: 4,
            showIf: local.field(['selectionKind']).eq('CHOSEN_CREATURES')
          }
        )
      )
      .set(
        'hitPointPool',
        groupObject(['hitPointPool'], 'Hit Point Pool', () => HIT_POINT_POOL_NODE_MAP, {
          presentation: 'inline',
          order: 5,
          showIf: local.field(['selectionKind']).eq('AREA_CONTENTS')
        })
      )
      .set(
        'hitPointPoolScaling',
        groupObject(
          ['hitPointPoolScaling'],
          'Hit Point Pool Scaling',
          () => HIT_POINT_POOL_SCALING_NODE_MAP,
          {
            presentation: 'inline',
            order: 6,
            showIf: local.field(['selectionKind']).eq('AREA_CONTENTS')
          }
        )
      )
      .set(
        'hitPointPoolIgnoredConditionIds',
        selectMulti(
          ['hitPointPoolIgnoredConditionIds'],
          'Conditions the Pool Ignores',
          {
            kind: 'DATA',
            relationship: table('condition_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            order: 12,
            showIf: local.field(['selectionKind']).eq('AREA_CONTENTS')
          }
        )
      )
      .set(
        'allowedCreatureTypeIds',
        selectMulti(
          ['allowedCreatureTypeIds'],
          'Allowed Creature Types',
          {
            kind: 'DATA',
            relationship: table('creature_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            order: 8,
            showIf: not(local.field(['selectionKind']).eq('SELF'))
          }
        )
      )
      .set(
        'excludedCreatureTypeIds',
        selectMulti(
          ['excludedCreatureTypeIds'],
          'Excluded Creature Types',
          {
            kind: 'DATA',
            relationship: table('creature_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            order: 9,
            showIf: not(local.field(['selectionKind']).eq('SELF'))
          }
        )
      )
      .set(
        'excludesAbilityAtOrBelow',
        groupObject(
          ['excludesAbilityAtOrBelow'],
          'Excludes Ability Score',
          () => TARGET_ABILITY_FLOOR_NODE_MAP,
          {
            description:
              'Creatures with this score or less are not affected. Choosing one gives a warning.',
            presentation: 'inline',
            order: 9,
            showIf: logic.or([
              local.field(['selectionKind']).eq('SINGLE_TARGET'),
              local.field(['selectionKind']).eq('CHOSEN_CREATURES')
            ])
          }
        )
      )
      .set(
        'allowRepeatedTargets',
        nodes.toggle(['allowRepeatedTargets'], 'Allow Repeated Targets', {
          order: 7,
          showIf: local.field(['selectionKind']).eq('CHOSEN_CREATURES')
        })
      )
  }
)
