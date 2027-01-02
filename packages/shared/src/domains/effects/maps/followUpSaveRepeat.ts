import type {
  FollowUpSaveRepeatAttemptGateAuthored,
  FollowUpSaveRepeatPerceptionAuthored,
  FollowUpSaveRepeatRollInfluenceAuthored,
  FollowUpSaveRepeatTriggerAuthored
} from '#authored'
import { buildNodeMap } from '#utils'

const followUpSaveRepeatRollInfluence = buildNodeMap<FollowUpSaveRepeatRollInfluenceAuthored>()
const followUpSaveRepeatAttemptGate = buildNodeMap<FollowUpSaveRepeatAttemptGateAuthored>()
const followUpSaveRepeatPerception = buildNodeMap<FollowUpSaveRepeatPerceptionAuthored>()
const followUpSaveRepeatTrigger = buildNodeMap<FollowUpSaveRepeatTriggerAuthored>()

const FOLLOW_UP_SAVE_REPEAT_PERCEPTION_NODE_MAP = followUpSaveRepeatPerception.define(
  'followUpSaveRepeatPerception',
  ({ map, nodes }) => {
    const { selectSingle } = nodes
    map
      .set(
        'kind',
        selectSingle(
          ['kind'],
          'Condition',
          {
            kind: 'INLINE_OPTIONS',
            options: [{ code: 'PERCEPTION', label: 'Perception' }]
          },
          { requiredIf: true }
        )
      )
      .set(
        'observer',
        selectSingle(
          ['observer'],
          'Observer',
          {
            kind: 'INLINE_OPTIONS',
            options: [{ code: 'TARGET', label: 'Target' }]
          },
          { requiredIf: true }
        )
      )
      .set(
        'subject',
        selectSingle(
          ['subject'],
          'Subject',
          {
            kind: 'INLINE_OPTIONS',
            options: [{ code: 'SOURCE', label: 'Source' }]
          },
          { requiredIf: true }
        )
      )
      .set(
        'requirement',
        selectSingle(
          ['requirement'],
          'Requirement',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'DETECT', label: 'Detect' },
              { code: 'LOCATE', label: 'Locate' },
              { code: 'PRECISE', label: 'Precisely Locate' },
              { code: 'SEE', label: 'See' }
            ]
          },
          { requiredIf: true }
        )
      )
  }
)

export const FOLLOW_UP_SAVE_REPEAT_ROLL_INFLUENCE_NODE_MAP = followUpSaveRepeatRollInfluence.define(
  'followUpSaveRepeatRollInfluence',
  ({ map, nodes, data }) => {
    const { selectSingle, groupObject } = nodes
    const { table } = data
    map
      .set(
        'influence',
        selectSingle(
          ['influence'],
          'Advantage or Disadvantage',
          {
            kind: 'DATA',
            relationship: table('roll_influences', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          { requiredIf: true }
        )
      )
      .set(
        'when',
        groupObject(['when'], 'When', () => FOLLOW_UP_SAVE_REPEAT_PERCEPTION_NODE_MAP, {
          presentation: 'inline',
          requiredIf: true
        })
      )
  }
)

export const FOLLOW_UP_SAVE_REPEAT_TRIGGER_NODE_MAP = followUpSaveRepeatTrigger.define(
  'followUpSaveRepeatTrigger',
  ({ map, nodes, data }) => {
    const { selectSingle, selectMulti } = nodes
    const { table } = data
    map
      .set(
        'kind',
        selectSingle(
          ['kind'],
          'Repeats When',
          {
            kind: 'INLINE_OPTIONS',
            options: [{ code: 'DAMAGE_TAKEN', label: 'The holder takes damage' }]
          },
          { requiredIf: true }
        )
      )
      .set(
        'by',
        selectSingle(
          ['by'],
          'Damage From',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'ANYONE', label: 'Anyone' },
              { code: 'SOURCE_SIDE', label: 'The effect source or its allies' }
            ]
          },
          { requiredIf: true }
        )
      )
      .set(
        'damageTypeIds',
        selectMulti(['damageTypeIds'], 'Damage Types (any when empty)', {
          kind: 'DATA',
          relationship: table('damage_types', { selectColumns: ['id', 'label', 'description'] })
        })
      )
      .set(
        'rollInfluence',
        selectSingle(['rollInfluence'], 'Advantage or Disadvantage', {
          kind: 'DATA',
          relationship: table('roll_influences', { selectColumns: ['id', 'label', 'description'] })
        })
      )
  }
)

export const FOLLOW_UP_SAVE_REPEAT_ATTEMPT_GATE_NODE_MAP = followUpSaveRepeatAttemptGate.define(
  'followUpSaveRepeatAttemptGate',
  ({ map, nodes }) => {
    const { selectSingle, groupObject } = nodes
    map
      .set(
        'allow',
        selectSingle(
          ['allow'],
          'Attempt',
          {
            kind: 'INLINE_OPTIONS',
            options: [
              { code: 'WHEN_MET', label: 'Only When Met' },
              { code: 'WHEN_UNMET', label: 'Only When Unmet' }
            ]
          },
          { requiredIf: true }
        )
      )
      .set(
        'when',
        groupObject(['when'], 'When', () => FOLLOW_UP_SAVE_REPEAT_PERCEPTION_NODE_MAP, {
          presentation: 'inline',
          requiredIf: true
        })
      )
  }
)
