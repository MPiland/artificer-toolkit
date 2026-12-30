import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  TARGET_SELECTION_KIND,
  TARGET_DISPOSITION_KIND,
  SCALING,
  SCALING_SOURCE,
  SUBJECT,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { damageTypeId, schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const acidSplash: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.ACID_SPLASH,
  label: 'Acid Splash',
  description:
    "<p>You hurl a bubble of acid. Choose one creature within range, or choose two creatures within range that are within 5 feet of each other. A target must succeed on a Dexterity saving throw or take 1d6 acid damage. This spell's damage increases by 1d6 when you reach 5th level (2d6), 11th level (3d6), and 17th level (4d6).</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 0,
  classIds: [CLASS_IDS.SORCERER, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('CONJURATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.SAVING_THROW,
        savingThrow: {
          id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x214, 1),
          dcMethod: 'SOURCE_SAVE_DC',
          abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY
        },
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.CHOSEN_CREATURES,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY,
          maxTargets: 2
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_SAVE_FAIL,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x212, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('ACID'),
                  valueKind: 'DICE',
                  scalingKind: SCALING.PER_LEVEL,
                  scalingSource: SCALING_SOURCE.CHARACTER_LEVEL,
                  levels: [
                    {
                      id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x212, 2),
                      level: 1,
                      order: 1,
                      diceConfig: '1d6'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x212, 3),
                      level: 5,
                      order: 2,
                      diceConfig: '2d6'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x212, 4),
                      level: 11,
                      order: 3,
                      diceConfig: '3d6'
                    },
                    {
                      id: spellChildId(SPELL_IDS.ACID_SPLASH, 0x212, 5),
                      level: 17,
                      order: 4,
                      diceConfig: '4d6'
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
