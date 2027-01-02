import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import {
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SCALING,
  SCALING_AMOUNT_KIND,
  SCALING_SOURCE,
  SUBJECT,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { damageTypeId, schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const hellishRebuke: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.HELLISH_REBUKE,
  label: 'Hellish Rebuke',
  description:
    '<p>You point your finger, and the creature that damaged you is momentarily surrounded by hellish flames. The creature must make a Dexterity saving throw. It takes 2d10 fire damage on a failed save, or half as much damage on a successful one. At Higher Levels. When you cast this spell using a spell slot of 2nd level or higher, the damage increases by 1d10 for each slot level above 1st.</p>',
  castingTime: {
    unit: CASTING_TIME_UNIT_CODE.REACTION,
    reactionText:
      'which you take in response to being damaged by a creature within 60 feet of you that you can see'
  },
  level: 1,
  classIds: [CLASS_IDS.WARLOCK],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('EVOCATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.SAVING_THROW,
        reactionTrigger: {
          kind: 'DAMAGED_BY_CREATURE' as const,
          requiresSight: true,
          damagerWithin: { amount: 60, unit: 'FEET' as const }
        },
        savingThrow: {
          id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x214, 1),
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY
        },
        range: {
          id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.SINGLE_TARGET,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('FIRE'),
                  valueKind: 'DICE',
                  scalingKind: SCALING.PER_LEVEL,
                  scalingSource: SCALING_SOURCE.SPELL_CAST_LEVEL,
                  levels: [
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 2),
                      level: 1,
                      order: 1,
                      diceConfig: '2d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 3),
                      level: 2,
                      order: 2,
                      diceConfig: '3d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 4),
                      level: 3,
                      order: 3,
                      diceConfig: '4d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 5),
                      level: 4,
                      order: 4,
                      diceConfig: '5d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 6),
                      level: 5,
                      order: 5,
                      diceConfig: '6d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 7),
                      level: 6,
                      order: 6,
                      diceConfig: '7d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 8),
                      level: 7,
                      order: 7,
                      diceConfig: '8d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 9),
                      level: 8,
                      order: 8,
                      diceConfig: '9d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x212, 10),
                      level: 9,
                      order: 9,
                      diceConfig: '10d10'
                    }
                  ]
                }
              ]
            }
          ]
        },
        {
          id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 1),
          order: 2,
          pathCode: PATH_CODE.ON_SAVE_SUCCESS,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('FIRE'),
                  amountKind: SCALING_AMOUNT_KIND.HALF,
                  valueKind: 'DICE',
                  scalingKind: SCALING.PER_LEVEL,
                  scalingSource: SCALING_SOURCE.SPELL_CAST_LEVEL,
                  levels: [
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 2),
                      level: 1,
                      order: 1,
                      diceConfig: '2d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 3),
                      level: 2,
                      order: 2,
                      diceConfig: '3d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 4),
                      level: 3,
                      order: 3,
                      diceConfig: '4d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 5),
                      level: 4,
                      order: 4,
                      diceConfig: '5d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 6),
                      level: 5,
                      order: 5,
                      diceConfig: '6d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 7),
                      level: 6,
                      order: 6,
                      diceConfig: '7d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 8),
                      level: 7,
                      order: 7,
                      diceConfig: '8d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 9),
                      level: 8,
                      order: 8,
                      diceConfig: '9d10'
                    },
                    {
                      id: spellChildId(SPELL_IDS.HELLISH_REBUKE, 0x216, 10),
                      level: 9,
                      order: 9,
                      diceConfig: '10d10'
                    }
                  ]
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
