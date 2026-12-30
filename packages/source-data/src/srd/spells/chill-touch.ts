import {
  ACTIVATION_CODE,
  PATH_CODE,
  PATH_GROUP_TYPE,
  CASTING_TIME_UNIT_CODE,
  EFFECT_KIND,
  MEASUREMENT_UNIT_CODE,
  RANGE_KIND,
  SCALING,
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
export const chillTouch: SpellAuthored = {
  kind: SUBJECT.SPELL,
  id: SPELL_IDS.CHILL_TOUCH,
  label: 'Chill Touch',
  description:
    "<p>You create a ghostly, skeletal hand in the space of a creature within range. Make a ranged spell attack against the creature to assail it with the chill of the grave. On a hit, the target takes 1d8 necrotic damage, and it can't regain hit points until the start of your next turn. Until then, the hand clings to the target. If you hit an undead target, it also has disadvantage on attack rolls against you until the end of your next turn. This spell's damage increases by 1d8 when you reach 5th level (2d8), 11th level (3d8), and 17th level (4d8).</p>",
  castingTime: { unit: CASTING_TIME_UNIT_CODE.ROUND, amount: 1 },
  level: 0,
  classIds: [CLASS_IDS.SORCERER, CLASS_IDS.WARLOCK, CLASS_IDS.WIZARD],
  components: [SPELL_COMPONENT.VERBAL, SPELL_COMPONENT.SOMATIC],
  magicSchoolId: schoolId('NECROMANCY'),
  effects: [
    {
      id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x210, 1),
      order: 1,
      invocation: {
        kind: 'ACTION' as const,
        triggerCode: TRIGGER.RANGED_SPELL_ATTACK,
        activation: {
          code: ACTIVATION_CODE.ACTION,
          amount: 1
        },
        range: {
          id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x211, 1),
          rangeKind: RANGE_KIND.DISTANCE,
          amount: 120,
          unit: MEASUREMENT_UNIT_CODE.FEET
        },
        targeting: {
          selectionKind: TARGET_SELECTION_KIND.SINGLE_TARGET,
          dispositionKind: TARGET_DISPOSITION_KIND.ANY
        }
      },
      paths: [
        {
          id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 1),
          order: 1,
          pathCode: PATH_CODE.ON_HIT,
          groupType: PATH_GROUP_TYPE.SEQUENTIAL,
          originKind: 'SOURCE' as const,
          selectionKind: 'FIXED' as const,
          results: [
            {
              id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 1) + '__result',
              order: 1,
              resultKind: 'SEQUENCE' as const,
              outcomes: [
                {
                  id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 1),
                  effectKind: EFFECT_KIND.DAMAGE,
                  damageTypeId: damageTypeId('NECROTIC'),
                  valueKind: 'DICE',
                  scalingKind: SCALING.PER_LEVEL,
                  scalingSource: SCALING_SOURCE.CHARACTER_LEVEL,
                  levels: [
                    {
                      id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 2),
                      level: 1,
                      order: 1,
                      diceConfig: '1d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 3),
                      level: 5,
                      order: 2,
                      diceConfig: '2d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 4),
                      level: 11,
                      order: 3,
                      diceConfig: '3d8'
                    },
                    {
                      id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 5),
                      level: 17,
                      order: 4,
                      diceConfig: '4d8'
                    }
                  ]
                },
                {
                  id: spellChildId(SPELL_IDS.CHILL_TOUCH, 0x212, 6),
                  effectKind: EFFECT_KIND.MANUAL_ADJUDICATION,
                  label: 'No healing; undead disadvantage',
                  reasonCode: 'GM_CHOICE' as const,
                  instructions:
                    "The game applies only the damage. The target can't regain hit points until the start of the caster's next turn. An undead target also has disadvantage on attack rolls against the caster until the end of the caster's next turn."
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
