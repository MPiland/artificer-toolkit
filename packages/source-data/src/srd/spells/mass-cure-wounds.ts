import {
  TARGET_DISPOSITION_KIND,
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SCALING,
  SCALING_SOURCE,
  SHAPE_KIND,
  SUBJECT,
  TRIGGER,
  SPELL_COMPONENT,
  type SpellAuthored
} from '@artificer-toolkit/shared'
import { CLASS_IDS, SPELL_IDS } from '../ids.js'
import { creatureTypeId, schoolId, spellChildId, SRD_SYSTEM_ID, SRD_USER_ID } from './shared.js'
export const massCureWounds: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.MASS_CURE_WOUNDS,
  label: 'Mass Cure Wounds',
  description:
    '<p>A wave of healing energy washes out from a point of your choice within range. Choose up to six creatures in a 30-foot-radius sphere centered on that point. Each target regains hit points equal to 3d8 + your spellcasting ability modifier. This spell has no effect on undead or constructs. At Higher Levels. When you cast this spell using a spell slot of 6th level or higher, the healing increases by 1d8 for each slot level above 5th.</p>',
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 5,
  classIds: [CLASS_IDS.BARD, CLASS_IDS.CLERIC, CLASS_IDS.DRUID],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('EVOCATION'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.ACTIVATED,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 60,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: 'CHOSEN_CREATURES',
          dispositionKind: TARGET_DISPOSITION_KIND.ANY,
          maxTargets: 6,
          excludedCreatureTypeIds: [creatureTypeId('UNDEAD'), creatureTypeId('CONSTRUCT')]
        },
        shape: {
          id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x212, 1),
          shapeKind: SHAPE_KIND.SPHERE,
          radius: {
            amount: 30,
            unit: MEASUREMENT_UNIT_CODE.FEET
          }
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 1),
          order: 1,
          pathCode: PATH_CODE.ON_USE,
          groupType: PATH_GROUP_TYPE.SINGLE,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 1) + '__result',
              order: 1,
              resultKind: 'SINGLE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 1),
                  effectKind: EFFECT_KIND.HEAL,
                  valueKind: 'DICE',
                  scalingKind: SCALING.PER_LEVEL,
                  scalingSource: SCALING_SOURCE.SPELL_CAST_LEVEL,
                  levels: [
                    {
                      id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 2),
                      level: 5,
                      order: 1,
                      diceConfig: '3d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 3),
                      level: 6,
                      order: 2,
                      diceConfig: '4d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 4),
                      level: 7,
                      order: 3,
                      diceConfig: '5d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 5),
                      level: 8,
                      order: 4,
                      diceConfig: '6d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x213, 6),
                      level: 9,
                      order: 5,
                      diceConfig: '7d8'
                    }
                  ],
                  bonuses: [
                    {
                      id: spellChildId(SPELL_IDS.MASS_CURE_WOUNDS, 0x214, 1),
                      bonusKind: 'ABILITY_BONUS',
                      ability: 'SPELLCASTING',
                      order: 1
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
