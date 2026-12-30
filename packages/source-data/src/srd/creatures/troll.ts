import type { CreatureAuthored } from '@artificer-toolkit/shared'
import * as S from './shared.js'
export const troll: CreatureAuthored = {
  id: S.CREATURE_IDS.TROLL,
  label: 'Troll',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.GIANT,
  size: S.SIZE_CODE.LARGE,
  alignmentId: '00000000-0000-0000-0001-000900000000',
  abilityScores: {
    STRENGTH: 18,
    DEXTERITY: 13,
    CONSTITUTION: 20,
    INTELLIGENCE: 7,
    WISDOM: 9,
    CHARISMA: 7
  },
  naturalArmorBonus: 4,
  hitPoints: 84,
  details: [],
  damageVulnerabilities: [],
  damageResistances: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 8,
    die: 10,
    modifier: 40
  },
  speeds: [...S.walk(30)],
  proficiencies: [
    S.grantedSkillProficiency(274, 1, 'PERCEPTION'),
    S.grantedLanguageProficiency(274, 2, 'GIANT')
  ],
  senses: [S.darkvision(60)],
  passivePerception: 12,
  challengeRatingId: S.CR.CR_5,
  xp: 1800,
  features: [
    {
      id: S.featureId(274, 1),
      label: 'Keen Smell',
      description:
        'Keen Smell. The troll has advantage on Wisdom (Perception) checks that rely on smell.',
      order: 1
    },
    {
      id: S.featureId(274, 2),
      label: 'Regeneration',
      description:
        "Regeneration. The troll regains 10 hit points at the start of its turn. If the troll takes acid or fire damage, this trait doesn't function at the start of the troll's next turn. The troll dies only if it starts its turn with 0 hit points and doesn't regenerate.",
      effects: [
        {
          id: S.actionId(274, 200),
          order: 1,
          invocation: {
            kind: 'PASSIVE',
            triggerCode: S.TRIGGER.START_OF_TURN,
            range: { id: S.actionId(274, 201), rangeKind: S.RANGE_KIND.SELF },
            targeting: { selectionKind: S.TARGET_SELECTION_KIND.SELF }
          },
          paths: [
            {
              id: S.actionId(274, 202),
              order: 1,
              pathCode: S.PATH_CODE.PASSIVE,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE',
              selectionKind: 'FIXED',
              results: [
                {
                  id: S.actionId(274, 203),
                  order: 1,
                  resultKind: 'SINGLE',
                  suppressedByDamageTypeIds: [S.damageTypeId('ACID'), S.damageTypeId('FIRE')],
                  outcomes: [
                    {
                      id: S.actionId(274, 204),
                      effectKind: S.EFFECT_KIND.HEAL,
                      valueKind: 'FIXED',
                      scalingKind: S.SCALING.NONE,
                      amount: 10
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 2
    },
    {
      id: S.featureId(274, 3),
      label: 'Multiattack',
      description:
        'Multiattack. The troll makes three attacks: one with its bite and two with its claws.',
      attackSlots: {
        alternatives: [
          {
            slots: [
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(274, 4) }] },
              { count: 2, fillers: [{ kind: 'FEATURE', featureId: S.featureId(274, 5) }] }
            ]
          }
        ]
      },
      order: 3
    },
    {
      id: S.featureId(274, 4),
      label: 'Bite',
      description:
        'Bite. Melee Weapon Attack: +7 to hit, reach 5 ft., one target. Hit: 7 (1d6 + 4) piercing damage.',
      effects: [
        {
          id: S.actionId(274, 4),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(274, 5),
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
              id: S.actionId(274, 6),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(274, 6) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(274, 6),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('PIERCING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '1d6',
                      bonuses: [
                        {
                          id: S.actionId(274, 7),
                          bonusKind: S.DAMAGE_BONUS_KIND.ABILITY_BONUS,
                          ability: S.ABILITY_CODE.STRENGTH,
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
      order: 4
    },
    {
      id: S.featureId(274, 5),
      label: 'Claw',
      description:
        'Claw. Melee Weapon Attack: +7 to hit, reach 5 ft., one target. Hit: 11 (2d6 + 4) slashing damage.',
      effects: [
        {
          id: S.actionId(274, 8),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(274, 9),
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
              id: S.actionId(274, 10),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(274, 10) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(274, 10),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d6',
                      bonuses: [
                        {
                          id: S.actionId(274, 11),
                          bonusKind: S.DAMAGE_BONUS_KIND.ABILITY_BONUS,
                          ability: S.ABILITY_CODE.STRENGTH,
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
      order: 5
    }
  ]
}
