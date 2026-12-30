import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import type { CreatureAuthored } from '@artificer-toolkit/shared'
import { conditionTypeId } from '../equipment/shared.js'
import * as S from './shared.js'
export const dragonTurtle: CreatureAuthored = {
  id: S.CREATURE_IDS.DRAGON_TURTLE,
  label: 'Dragon Turtle',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.DRAGON,
  size: S.SIZE_CODE.GARGANTUAN,
  alignmentId: '00000000-0000-0000-0001-000500000000',
  abilityScores: {
    STRENGTH: 25,
    DEXTERITY: 10,
    CONSTITUTION: 20,
    INTELLIGENCE: 10,
    WISDOM: 12,
    CHARISMA: 12
  },
  naturalArmorBonus: 10,
  hitPoints: 341,
  details: [],
  damageVulnerabilities: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 22,
    die: 20,
    modifier: 110
  },
  speeds: [...S.walk(20), ...S.swim(40)],
  proficiencies: [
    S.grantedSaveProficiency(85, 1, 'DEXTERITY', 'CONSTITUTION', 'WISDOM'),
    S.grantedLanguageProficiency(85, 2, 'AQUAN', 'DRACONIC')
  ],
  damageResistances: ['fire'],
  senses: [S.darkvision(120)],
  passivePerception: 11,
  challengeRatingId: S.CR.CR_17,
  xp: 18000,
  features: [
    {
      id: S.featureId(85, 1),
      label: 'Amphibious',
      description: 'Amphibious. The dragon turtle can breathe air and water.',
      order: 1
    },
    {
      id: S.featureId(85, 2),
      label: 'Multiattack',
      description:
        'The dragon turtle makes three attacks: one with its bite and two with its claws. It can make one tail attack in place of its two claw attacks.',
      attackSlots: {
        alternatives: [
          {
            slots: [
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(85, 3) }] },
              { count: 2, fillers: [{ kind: 'FEATURE', featureId: S.featureId(85, 4) }] }
            ]
          },
          {
            slots: [
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(85, 3) }] },
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(85, 5) }] }
            ]
          }
        ]
      },
      order: 2
    },
    {
      id: S.featureId(85, 3),
      label: 'Bite',
      description:
        'Melee Weapon Attack: +13 to hit, reach 15 ft., one target. Hit: 26 (3d12 + 7) piercing damage.',
      effects: [
        {
          id: S.actionId(85, 4),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(85, 5),
              rangeKind: S.RANGE_KIND.DISTANCE,
              amount: 15,
              unit: S.MEASUREMENT_UNIT_CODE.FEET
            },
            targeting: {
              selectionKind: S.TARGET_SELECTION_KIND.SINGLE_TARGET,
              dispositionKind: S.TARGET_DISPOSITION_KIND.ANY
            }
          },
          paths: [
            {
              id: S.actionId(85, 6),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(85, 6) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(85, 6),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('PIERCING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '3d12',
                      bonuses: [
                        {
                          id: S.actionId(85, 7),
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
      order: 3
    },
    {
      id: S.featureId(85, 4),
      label: 'Claw',
      description:
        'Melee Weapon Attack: +13 to hit, reach 10 ft., one target. Hit: 16 (2d8 + 7) slashing damage.',
      effects: [
        {
          id: S.actionId(85, 8),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(85, 9),
              rangeKind: S.RANGE_KIND.DISTANCE,
              amount: 10,
              unit: S.MEASUREMENT_UNIT_CODE.FEET
            },
            targeting: {
              selectionKind: S.TARGET_SELECTION_KIND.SINGLE_TARGET,
              dispositionKind: S.TARGET_DISPOSITION_KIND.ANY
            }
          },
          paths: [
            {
              id: S.actionId(85, 10),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(85, 10) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(85, 10),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d8',
                      bonuses: [
                        {
                          id: S.actionId(85, 11),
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
      id: S.featureId(85, 5),
      label: 'Tail',
      description:
        'Melee Weapon Attack: +13 to hit, reach 15 ft., one target. Hit: 26 (3d12 + 7) bludgeoning damage. If the target is a creature, it must succeed on a DC 20 Strength saving throw or be pushed up to 10 feet away from the dragon turtle and knocked prone.',
      effects: [
        {
          id: S.actionId(85, 12),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(85, 13),
              rangeKind: S.RANGE_KIND.DISTANCE,
              amount: 15,
              unit: S.MEASUREMENT_UNIT_CODE.FEET
            },
            targeting: {
              selectionKind: S.TARGET_SELECTION_KIND.SINGLE_TARGET,
              dispositionKind: S.TARGET_DISPOSITION_KIND.ANY
            }
          },
          paths: [
            {
              id: S.actionId(85, 14),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(85, 905),
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  outcomes: [
                    {
                      id: S.actionId(85, 14),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('BLUDGEONING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '3d12',
                      bonuses: [
                        {
                          id: S.actionId(85, 15),
                          bonusKind: S.DAMAGE_BONUS_KIND.ABILITY_BONUS,
                          ability: S.ABILITY_CODE.STRENGTH,
                          order: 1
                        }
                      ]
                    },
                    {
                      id: S.actionId(85, 16),
                      effectKind: S.EFFECT_KIND.FOLLOW_UP_SAVE,
                      timing: S.FOLLOW_UP_SAVE_TIMING.IMMEDIATE,
                      savingThrow: {
                        id: S.actionId(85, 901),
                        dcMethod: 'FIXED_DC',
                        abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.STRENGTH,
                        baseDc: 20
                      },
                      attempts: { kind: 'ONCE' },
                      onSuccess: { kind: 'END' },
                      onFailure: {
                        kind: 'OUTCOMES',
                        endCurrent: false,
                        resultKind: 'SEQUENCE',
                        outcomes: [
                          {
                            id: S.actionId(85, 902),
                            effectKind: S.EFFECT_KIND.FORCED_MOVEMENT,
                            direction: 'AWAY_FROM_SOURCE',
                            actionEconomy: 'NONE',
                            distanceMode: 'EXACT',
                            amount: 10,
                            unit: 'FEET'
                          },
                          {
                            id: S.actionId(85, 903),
                            effectKind: S.EFFECT_KIND.CONDITION,
                            conditionId: conditionTypeId('PRONE')
                          }
                        ]
                      }
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 5
    },
    {
      id: S.featureId(85, 6),
      ruleDefinitionIds: [S.DND5E_RECHARGE_5_LIFECYCLE_DEFINITION_ID],
      attributes: [S.FEATURE_ATTRIBUTE.LIMITED_USE],
      charges: S.rechargeFeatureCharge(S.featureId(85, 6)),
      label: 'Steam Breath (Recharge 5-6)',
      description:
        "The dragon turtle exhales scalding steam in a 60-foot cone. Each creature in that area must make a DC 18 Constitution saving throw, taking 52 (15d6) fire damage on a failed save, or half as much damage on a successful one. Being underwater doesn't grant resistance against this damage.",
      effects: [
        {
          id: S.actionId(85, 17),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            resourceUse: { chargeId: S.rechargeFeatureCharge(S.featureId(85, 6)).id, cost: 1 },
            triggerCode: S.TRIGGER.SAVING_THROW,
            savingThrow: {
              id: S.actionId(85, 18),
              dcMethod: 'FIXED_DC',
              abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.CONSTITUTION,
              baseDc: 18
            },
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            ...S.selfCone(S.actionId(85, 19), S.actionId(85, 904), 60)
          },
          paths: [
            {
              id: S.actionId(85, 20),
              order: 1,
              pathCode: S.PATH_CODE.ON_SAVE_FAIL,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(85, 20) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(85, 20),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('FIRE'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '15d6'
                    }
                  ]
                }
              ]
            },
            {
              id: S.actionId(85, 21),
              order: 2,
              pathCode: S.PATH_CODE.ON_SAVE_SUCCESS,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(85, 21) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(85, 21),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('FIRE'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '15d6',
                      multiplier: 0.5
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 6
    }
  ]
}
