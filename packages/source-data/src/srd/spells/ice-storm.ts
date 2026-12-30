import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SCALING,
  SCALING_AMOUNT_KIND,
  SCALING_SOURCE,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  SHAPE_KIND,
  SUBJECT,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { damageTypeId, schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const iceStorm: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.ICE_STORM,
  label: 'Ice Storm',
  description:
    "<p>A hail of rock-hard ice pounds to the ground in a 20-foot-radius, 40-foot-high cylinder centered on a point within range. Each creature in the cylinder must make a Dexterity saving throw. A creature takes 2d8 bludgeoning damage and 4d6 cold damage on a failed save, or half as much damage on a successful one. Hailstones turn the storm's area of effect into difficult terrain until the end of your next turn. At Higher Levels. When you cast this spell using a spell slot of 5th level or higher, the bludgeoning damage increases by 1d8 for each slot level above 4th.</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 4,
  classIds: [CLASS_IDS.DRUID, CLASS_IDS.SORCERER, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC, SPELL_COMPONENT.MATERIAL],
  materialDescription: 'a pinch of dust and a few drops of water',
  magicSchoolId: schoolId('EVOCATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.ICE_STORM, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: spellChildId(SPELL_IDS.ICE_STORM, 0x214, 1),
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY
        },
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.ICE_STORM, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 300,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.AREA_CONTENTS,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        },
        shape: {
          id: spellChildId(SPELL_IDS.ICE_STORM, 0x212, 1),
          shapeKind: SHAPE_KIND.CYLINDER,
          radius: {
            amount: 20,
            unit: MEASUREMENT_UNIT_CODE.FEET
          },
          height: {
            amount: 40,
            unit: MEASUREMENT_UNIT_CODE.FEET
          }
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 1),
          order: 1,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('BLUDGEONING'),
                  valueKind: 'DICE',
                  scalingKind: SCALING.PER_LEVEL,
                  scalingSource: SCALING_SOURCE.SPELL_CAST_LEVEL,
                  levels: [
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 2),
                      level: 4,
                      order: 1,
                      diceConfig: '2d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 3),
                      level: 5,
                      order: 2,
                      diceConfig: '3d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 4),
                      level: 6,
                      order: 3,
                      diceConfig: '4d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 5),
                      level: 7,
                      order: 4,
                      diceConfig: '5d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 6),
                      level: 8,
                      order: 5,
                      diceConfig: '6d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x213, 7),
                      level: 9,
                      order: 6,
                      diceConfig: '7d8'
                    }
                  ]
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.ICE_STORM, 0x216, 1),
          order: 2,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.ICE_STORM, 0x216, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.ICE_STORM, 0x216, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('COLD'),
                  valueKind: 'DICE',
                  scalingKind: SCALING.NONE,
                  diceConfig: '4d6'
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 1),
          order: 3,
          pathCode: PATH_CODE.ON_SAVE_SUCCESS,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('BLUDGEONING'),
                  amountKind: SCALING_AMOUNT_KIND.HALF,
                  valueKind: 'DICE',
                  scalingKind: SCALING.PER_LEVEL,
                  scalingSource: SCALING_SOURCE.SPELL_CAST_LEVEL,
                  levels: [
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 3),
                      level: 4,
                      order: 1,
                      diceConfig: '2d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 4),
                      level: 5,
                      order: 2,
                      diceConfig: '3d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 5),
                      level: 6,
                      order: 3,
                      diceConfig: '4d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 6),
                      level: 7,
                      order: 4,
                      diceConfig: '5d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 7),
                      level: 8,
                      order: 5,
                      diceConfig: '6d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 8),
                      level: 9,
                      order: 6,
                      diceConfig: '7d8'
                    }
                  ]
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 2),
          order: 4,
          pathCode: PATH_CODE.ON_SAVE_SUCCESS,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 2) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.ICE_STORM, 0x215, 2),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('COLD'),
                  amountKind: SCALING_AMOUNT_KIND.HALF,
                  valueKind: 'DICE',
                  scalingKind: SCALING.NONE,
                  diceConfig: '4d6'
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
