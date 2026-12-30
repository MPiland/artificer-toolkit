import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  DURATION_KIND,
  EFFECT_KIND,
  MANIFEST_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SHAPE_KIND,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { SRD_MAGIC_SCHOOLS, SRD_SYSTEM_ID, SRD_USER_ID } from '../vocabulary.js'
import { conditionTypeId, spellChildId } from './shared.js'
function schoolId(code: string): string {
  const entry = SRD_MAGIC_SCHOOLS.find((s) => s.code === code)
  if (!entry)
    throw new Error(`SRD magic school vocabulary entry for ${code} required for spell source data.`)
  return entry.id
}
export const grease: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.GREASE,
  label: 'Grease',
  description:
    '<p>Slick grease covers the ground in a 10-foot square centered on a point within range and turns it into difficult terrain for the duration. When the grease appears, each creature standing in its area must succeed on a Dexterity saving throw or fall prone. A creature that enters the area or ends its turn there must also succeed on a Dexterity saving throw or fall prone.</p>',
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 1,
  classIds: [CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription: 'a bit of pork rind or butter',
  magicSchoolId: schoolId('CONJURATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.GREASE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        // The save each creature standing in the grease makes when it appears; its own is on entry.
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: spellChildId(SPELL_IDS.GREASE, 0x230, 1),
          dcMethod: 'SOURCE_SAVE_DC' as const,
          abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY
        },
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.GREASE, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        shape: {
          id: spellChildId(SPELL_IDS.GREASE, 0x212, 1),
          shapeKind: SHAPE_KIND.CUBE,
          edgeLength: {
            amount: 10,
            unit: MEASUREMENT_UNIT_CODE.FEET
          }
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.GREASE, 0x213, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.GREASE, 0x213, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              duration: {
                id: spellChildId(SPELL_IDS.GREASE, 0x215, 1),
                durationKind: DURATION_KIND.MINUTE,
                amount: 1
              },
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.GREASE, 0x213, 1),
                  effectKind: EFFECT_KIND.MANIFEST,
                  manifestKind: MANIFEST_KIND.ZONE,
                  attachmentKind: 'PLACED_SPACE',
                  label: 'Grease',
                  shape: {
                    id: spellChildId(SPELL_IDS.GREASE, 0x220, 1),
                    shapeKind: SHAPE_KIND.CUBE,
                    edgeLength: { amount: 10, unit: MEASUREMENT_UNIT_CODE.FEET }
                  },
                  components: [
                    {
                      id: spellChildId(SPELL_IDS.GREASE, 0x221, 1),
                      order: 1,
                      label: 'Enter the grease',
                      interactionKinds: [
                        'ENTER_OR_PASS_THROUGH' as const,
                        'END_TURN_IN_SPACE' as const
                      ],
                      // The area is difficult terrain.
                      movementCostMultiplier: 2,
                      behaviors: [
                        {
                          id: spellChildId(SPELL_IDS.GREASE, 0x222, 1),
                          order: 1,
                          invocation: {
                            kind: 'PASSIVE' as const,
                            triggerCode: TRIGGER.SAVING_THROW,
                            savingThrow: {
                              id: spellChildId(SPELL_IDS.GREASE, 0x223, 1),
                              dcMethod: 'SOURCE_SAVE_DC' as const,
                              abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY
                            },
                            range: {
                              id: spellChildId(SPELL_IDS.GREASE, 0x224, 1),
                              rangeKind: RANGE_KIND.SELF
                            }
                          },
                          paths: [
                            {
                              id: spellChildId(SPELL_IDS.GREASE, 0x225, 1),
                              order: 1,
                              pathCode: PATH_CODE.ON_SAVE_FAIL,
                              groupType: PATH_GROUP_TYPE.SINGLE,
                              originKind: 'SOURCE' as const,
                              selectionKind: 'FIXED' as const,
                              results: [
                                {
                                  id: `${spellChildId(SPELL_IDS.GREASE, 0x225, 1)}__result`,
                                  order: 1,
                                  resultKind: 'SINGLE' as const,
                                  outcomes: [
                                    {
                                      id: spellChildId(SPELL_IDS.GREASE, 0x226, 1),
                                      effectKind: EFFECT_KIND.CONDITION,
                                      conditionId: conditionTypeId('PRONE')
                                    }
                                  ]
                                }
                              ]
                            }
                          ]
                        }
                      ]
                    }
                  ]
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.GREASE, 0x231, 1),
          order: 2,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: `${spellChildId(SPELL_IDS.GREASE, 0x231, 1)}__result`,
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.GREASE, 0x232, 1),
                  effectKind: EFFECT_KIND.CONDITION,
                  conditionId: conditionTypeId('PRONE')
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
