import { MANUAL_ADJUDICATION_REASON } from '@artificer-toolkit/shared/core'
import { conditionTypeId } from '../equipment/shared.js'
import { SRD_DND5E_CONCENTRATION_MAINTENANCE_DEFINITION_ID } from '../concentration.js'
import * as S from './shared.js'

/**
 * A creature trait that turns the creature invisible with no duration: it ends when the creature
 * attacks or casts a spell (its `END` lifecycle triggers) or when its Concentration ends (the maintained state).
 * An end the triggers cannot name (the creature uses one of its own actions) is a GM ruling.
 * Built only from core options.
 */
export function indefiniteInvisibilityEffect(input: {
  effectId: string
  rangeId: string
  pathId: string
  endTriggers: readonly {
    event: 'LIFECYCLE'
    timing: 'END'
    code: 'ON_ATTACK_ROLL' | 'ON_CAST_SPELL'
  }[]
  actionEndRuling?: { id: string; instructions: string }
}) {
  return {
    id: input.effectId,
    order: 1,
    invocation: {
      kind: 'ACTION' as const,
      triggerCode: S.TRIGGER.ACTIVATED,
      activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
      range: { id: input.rangeId, rangeKind: S.RANGE_KIND.SELF },
      targeting: { selectionKind: S.TARGET_SELECTION_KIND.SELF }
    },
    paths: [
      {
        id: input.pathId,
        order: 1,
        pathCode: S.PATH_CODE.ON_USE,
        groupType: input.actionEndRuling ? S.PATH_GROUP_TYPE.SEQUENTIAL : S.PATH_GROUP_TYPE.SINGLE,
        originKind: 'SOURCE' as const,
        selectionKind: 'FIXED' as const,
        results: [
          {
            id: input.pathId + '__result',
            order: 1,
            resultKind: input.actionEndRuling ? ('SEQUENCE' as const) : ('SINGLE' as const),
            maintenanceDefinitionId: SRD_DND5E_CONCENTRATION_MAINTENANCE_DEFINITION_ID,
            lifecycle: { endTriggers: [...input.endTriggers] },
            outcomes: [
              {
                id: input.pathId,
                effectKind: S.EFFECT_KIND.CONDITION,
                conditionId: conditionTypeId('INVISIBLE')
              },
              ...(input.actionEndRuling
                ? [
                    {
                      ...input.actionEndRuling,
                      label: 'Other ways the invisibility ends',
                      effectKind: S.EFFECT_KIND.MANUAL_ADJUDICATION,
                      reasonCode: MANUAL_ADJUDICATION_REASON.GM_CHOICE
                    }
                  ]
                : [])
            ]
          }
        ]
      }
    ]
  }
}
