import type { CreatureAuthored } from '@artificer-toolkit/shared'
import * as S from './shared.js'
export const grick: CreatureAuthored = {
  id: S.CREATURE_IDS.GRICK,
  label: 'Grick',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.MONSTROSITY,
  size: S.SIZE_CODE.MEDIUM,
  alignmentId: '00000000-0000-0000-0001-000500000000',
  abilityScores: {
    STRENGTH: 14,
    DEXTERITY: 14,
    CONSTITUTION: 11,
    INTELLIGENCE: 3,
    WISDOM: 14,
    CHARISMA: 5
  },
  naturalArmorBonus: 2,
  hitPoints: 27,
  details: [],
  proficiencies: [],
  damageVulnerabilities: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 6,
    die: 8,
    modifier: 0
  },
  speeds: [...S.walk(30), ...S.climb(30)],
  damageResistances: ['bludgeoning, piercing, and slashing from nonmagical attacks'],
  senses: [S.darkvision(60)],
  passivePerception: 12,
  challengeRatingId: S.CR.CR_2,
  xp: 450,
  features: [
    {
      id: S.featureId(152, 1),
      label: 'Stone Camouflage',
      description:
        'Stone Camouflage. The grick has advantage on Dexterity (Stealth) checks made to hide in rocky terrain.',
      order: 1
    },
    {
      id: S.featureId(152, 2),
      label: 'Multiattack',
      description:
        'Multiattack. The grick makes one attack with its tentacles. If that attack hits, the grick can make one beak attack against the same target.',
      attackSlots: {
        alternatives: [
          {
            slots: [
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(152, 3) }] },
              {
                count: 1,
                fillers: [{ kind: 'FEATURE', featureId: S.featureId(152, 4) }],
                optional: true,
                condition: { kind: 'EARLIER_SLOTS_HIT_SAME_TARGET' }
              }
            ]
          }
        ]
      },
      order: 2
    },
    {
      id: S.featureId(152, 3),
      label: 'Tentacles',
      description:
        'Tentacles. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 9 (2d6 + 2) slashing damage.',
      effects: [
        {
          id: S.actionId(152, 4),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(152, 5),
              rangeKind: S.RANGE_KIND.DISTANCE,
              amount: 5,
              unit: S.MEASUREMENT_UNIT_CODE.FEET
            },
            targeting: {
              selectionKind: S.TARGET_SELECTION_KIND.SINGLE_TARGET,
              dispositionKind: S.TARGET_DISPOSITION_KIND.ANY
            }
          },
          paths: [
            {
              id: S.actionId(152, 6),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(152, 6) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(152, 6),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d6+2'
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 3
    },
    {
      id: S.featureId(152, 4),
      label: 'Beak',
      description:
        'Beak. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) piercing damage.',
      effects: [
        {
          id: S.actionId(152, 7),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(152, 8),
              rangeKind: S.RANGE_KIND.DISTANCE,
              amount: 5,
              unit: S.MEASUREMENT_UNIT_CODE.FEET
            },
            targeting: {
              selectionKind: S.TARGET_SELECTION_KIND.SINGLE_TARGET,
              dispositionKind: S.TARGET_DISPOSITION_KIND.ANY
            }
          },
          paths: [
            {
              id: S.actionId(152, 9),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(152, 9) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(152, 9),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('PIERCING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '1d6+2'
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 4
    }
  ]
}
