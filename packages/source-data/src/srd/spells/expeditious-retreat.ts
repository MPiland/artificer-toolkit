import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DURATION_KIND,
  EFFECT_KIND,
  RANGE_KIND,
  SPELL_ATTRIBUTE,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { SRD_BASIC_ACTION_IDS } from '../basicActions.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const expeditiousRetreat: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.EXPEDITIOUS_RETREAT,
  label: 'Expeditious Retreat',
  description:
    '<p>This spell allows you to move at an incredible pace. When you cast this spell, and then as a bonus action on each of your turns until the spell ends, you can take the Dash action.</p>',
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 1,
  classIds: [CLASS_IDS.SORCERER, CLASS_IDS.WARLOCK, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('TRANSMUTATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.EXPEDITIOUS_RETREAT, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.BONUS_ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.EXPEDITIOUS_RETREAT, 0x211, 1),
          rangeKind: RANGE_KIND.SELF
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.SELF
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.EXPEDITIOUS_RETREAT, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.EXPEDITIOUS_RETREAT, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.EXPEDITIOUS_RETREAT, 0x213, 1),
                durationKind: DURATION_KIND.MINUTE,
                amount: 10
              },
              // You can take the Dash action as a bonus action on each of your turns until it ends.
              lifecycle: {
                grantedActions: [
                  {
                    activation: ACTIVATION_CODE.BONUS_ACTION,
                    actionDefinitionIds: [SRD_BASIC_ACTION_IDS.DASH]
                  }
                ]
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.EXPEDITIOUS_RETREAT, 0x212, 1),
                  effectKind: EFFECT_KIND.APPLY_GRANT,
                  grants: {}
                }
              ]
            }
          ]
        }
      ]
    }
  ],
  userId: SRD_USER_ID,
  systemId: SRD_SYSTEM_ID
}
