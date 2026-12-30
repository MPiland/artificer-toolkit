import {
  ACTIVATION_CODE,
  AUTHORING_SELECTION_KIND,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DURATION_KIND,
  EFFECT_KIND,
  GRANT_KIND,
  MEASUREMENT_UNIT_CODE,
  MODIFIER_KIND,
  MODIFIER_SCOPE_KIND,
  RANGE_KIND,
  SPELL_ATTRIBUTE,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  VALUE_DOMAIN_CODE,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { SRD_STEALTH_SKILL_ID } from '../vocabulary.js'
import { schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const passWithoutTrace: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.PASS_WITHOUT_TRACE,
  label: 'Pass without Trace',
  description:
    "<p>A veil of shadows and silence radiates from you, masking you and your companions from detection. For the duration, each creature you choose within 30 feet of you (including you) has a +10 bonus to Dexterity (Stealth) checks and can't be tracked except by magical means. A creature that receives this bonus leaves behind no tracks or other traces of its passage.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 2,
  classIds: [CLASS_IDS.DRUID, CLASS_IDS.RANGER],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription: 'ashes from a burned leaf of mistletoe and a sprig of spruce',
  magicSchoolId: schoolId('ABJURATION'),
  attributes: [SPELL_ATTRIBUTE.CONCENTRATION],
  effects: [
    {
      id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 30,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.CHOSEN_CREATURES,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x213, 1),
                durationKind: DURATION_KIND.HOUR,
                amount: 1
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x212, 1),
                  effectKind: EFFECT_KIND.APPLY_GRANT,
                  grants: {
                    modifiers: [
                      {
                        id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x214, 1),
                        grantKind: GRANT_KIND.MODIFIER_GRANT,
                        valueDomainCode: VALUE_DOMAIN_CODE.SKILL_MODIFIER,
                        domain: { skillId: SRD_STEALTH_SKILL_ID },
                        modifierKind: MODIFIER_KIND.BONUS,
                        scope: MODIFIER_SCOPE_KIND.GLOBAL,
                        selectionKind: AUTHORING_SELECTION_KIND.GRANTED,
                        payload: { valueKind: 'FIXED', amount: 10 },
                        order: 1
                      }
                    ]
                  }
                },
                {
                  id: spellChildId(SPELL_IDS.PASS_WITHOUT_TRACE, 0x215, 1),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: 'Pass without Trace',
                  reasonCode: 'GM_CHOICE' as const,
                  instructions:
                    "can't be tracked except by magical means. A creature that receives this bonus leaves behind no tracks or other traces of its passage."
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
