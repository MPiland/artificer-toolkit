import type {
  FailedByRowAuthored,
  FollowUpSaveBandAuthored,
  FollowUpSaveBranchAuthored,
  FollowUpSaveFailureAuthored,
  OutcomeAuthored
} from '#authored'
import {
  EFFECT_KIND,
  FOLLOW_UP_SAVE_BRANCH_KIND_OPTIONS,
  FOLLOW_UP_SAVE_FAILED_BY_OPTIONS,
  PATH_RESULT_KIND_OPTIONS
} from '#core'
import {
  buildNodeMap,
  SYSTEM_FIELD_AUTHORING,
  type BuildNodeMap,
  type ConditionIfExpr,
  type NodeMap,
  type NormalizeForAccess
} from '#utils'
import { EFFECT_FIELD_SECTIONS } from './effectFieldSections.js'
import { FAILED_BY_FIELD, FAILED_BY_ROW_LIST } from './failedByTierRow.js'
import { inlineOptions } from './inlineOptions.js'
import { PATH_LIFECYCLE_END_TRIGGER_NODE_MAP } from './lifecycleEndTrigger.js'
import { PathSections } from './outcomeFieldSections.js'
import type { OutcomeNodeMapApi } from './path.js'
import { PATH_CLEARED_NODES } from './pathClearedNodes.js'
import { RESULT_BLOCK_GATE_NODE_MAP } from './resultBlockGate.js'

type BranchNode = NormalizeForAccess<FollowUpSaveBranchAuthored>
type FailureNode = NormalizeForAccess<FollowUpSaveFailureAuthored>
type RowNode = NormalizeForAccess<FailedByRowAuthored & FollowUpSaveBandAuthored>
type Outcomes = () => NodeMap<NormalizeForAccess<OutcomeAuthored>>
type BandApi = Pick<
  Parameters<Parameters<BuildNodeMap<BranchNode>['define']>[1]>[0],
  'map' | 'nodes'
>

const followUpSaveBranch = buildNodeMap<BranchNode>()
const followUpSaveFailure = buildNodeMap<FailureNode>()
const followUpSaveFailedByRow = buildNodeMap<RowNode>()

/** Whether the outcome `up` levels out is a save made once, at once: the one that reads its margin. */
function isOneImmediateSave(up: number): ConditionIfExpr {
  const is = (
    path: readonly [string] | readonly [string, string],
    value: string | boolean
  ): ConditionIfExpr => ({ kind: 'PREDICATE', from: 'ANCESTOR', up, path, op: '=', value })
  return {
    kind: 'AND',
    expressions: [
      is(['effectKind'], EFFECT_KIND.FOLLOW_UP_SAVE),
      is(['timing'], 'IMMEDIATE'),
      is(['attempts', 'kind'], 'ONCE'),
      { kind: 'NOT', expression: is(['attempts', 'repeatOnFailure'], true) }
    ]
  }
}

/** What a branch or a Failed By row does when it resolves outcomes. */
function registerBandFields(
  { map, nodes }: BandApi,
  outcomes: Outcomes,
  shown: { showIf?: ConditionIfExpr }
) {
  const { selectSingle, toggle, groupArray, groupObject } = nodes
  map
    .set('endCurrent', toggle(['endCurrent'], 'End Current Result', shown))
    .set(
      'resultKind',
      selectSingle(['resultKind'], 'Outcome Type', inlineOptions(PATH_RESULT_KIND_OPTIONS), {
        requiredIf: true,
        ...shown
      })
    )
    .set(
      'gate',
      groupObject(['gate'], 'Gate', () => RESULT_BLOCK_GATE_NODE_MAP, {
        presentation: 'inline',
        ...shown
      })
    )
    .set(
      'outcomes',
      groupArray(['outcomes'], 'Outcomes', outcomes, { presentation: 'summary', ...shown })
    )
}

export const followUpSaveBranchNodeMap = (outcomes: Outcomes): NodeMap<BranchNode> =>
  followUpSaveBranch.define('followUpSaveBranch', ({ map, nodes, cond }) => {
    PathSections.followUpSaveBranch(map)
    map.clearWhenHidden(PATH_CLEARED_NODES.followUpSaveBranch).set(
      'kind',
      nodes.selectSingle(['kind'], 'Result', inlineOptions(FOLLOW_UP_SAVE_BRANCH_KIND_OPTIONS), {
        requiredIf: true
      })
    )
    registerBandFields({ map, nodes }, outcomes, {
      showIf: cond.local().field(['kind']).eq('OUTCOMES')
    })
  })

const followUpSaveFailedByRowNodeMap = (outcomes: Outcomes): NodeMap<RowNode> =>
  followUpSaveFailedByRow.define('followUpSaveFailedByRow', ({ map, nodes }) => {
    PathSections.followUpSaveBranch(map)
    const { text, number } = nodes
    map
      .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
      .set('order', number(['order'], 'Order', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true }))
      .set('failedBy', number(['failedBy'], FAILED_BY_FIELD.label, FAILED_BY_FIELD.meta))
    registerBandFields({ map, nodes } as unknown as BandApi, outcomes, {})
  })

/** A failure is a branch that may also pick its result by how much an immediate save failed by. */
export const followUpSaveFailureNodeMap = (outcomes: Outcomes): NodeMap<FailureNode> => {
  const rows = followUpSaveFailedByRowNodeMap(outcomes)
  return followUpSaveFailure.define('followUpSaveFailure', ({ map, nodes, cond }) => {
    PathSections.followUpSaveBranch(map)
    const kind = cond.local().field(['kind'])
    map
      .clearWhenHidden([...PATH_CLEARED_NODES.followUpSaveBranch, 'results'])
      .set(
        'kind',
        nodes.selectSingle(
          ['kind'],
          'Result',
          {
            kind: 'INLINE_GROUPS',
            optionGroups: [
              {
                showIf: { kind: 'AND', expressions: [] },
                options: FOLLOW_UP_SAVE_BRANCH_KIND_OPTIONS
              },
              { showIf: isOneImmediateSave(1), options: FOLLOW_UP_SAVE_FAILED_BY_OPTIONS }
            ]
          },
          { requiredIf: true }
        )
      )
      .set(
        'results',
        nodes.groupArray(['results'], FAILED_BY_ROW_LIST.label, () => rows, {
          ...FAILED_BY_ROW_LIST.meta,
          showIf: kind.eq('FAILED_BY_TIERS')
        })
      )
    registerBandFields({ map, nodes } as unknown as BandApi, outcomes, {
      showIf: kind.eq('OUTCOMES')
    })
  })
}

/**
 * The events that end a condition of a failed save and leave the ones beside it. Shown only where
 * the condition times itself: with a duration of its own, in the failure (or a Failed By row, one
 * level deeper) of a save made once, at once.
 */
export function registerConditionEndTriggers({
  map,
  nodes,
  cond,
  logic
}: Pick<OutcomeNodeMapApi, 'map' | 'nodes' | 'cond' | 'logic'>) {
  const local = cond.local()
  map
    .set(
      'endTriggers',
      nodes.groupArray(['endTriggers'], 'End On', () => PATH_LIFECYCLE_END_TRIGGER_NODE_MAP, {
        description:
          'Ends this condition early and leaves the others, such as waking a creature that stays poisoned.',
        presentation: 'inline',
        showIf: logic.and([
          local.field(['effectKind']).eq(EFFECT_KIND.CONDITION),
          local.holds(['duration']),
          logic.or([isOneImmediateSave(2), isOneImmediateSave(3)])
        ]),
        hiddenBehavior: 'CLEAR'
      })
    )
    .inSection(EFFECT_FIELD_SECTIONS.ending, ['endTriggers'])
}
