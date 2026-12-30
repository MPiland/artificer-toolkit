import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import { DURATION_KIND, type CreatureAuthored } from '@artificer-toolkit/shared'
import * as S from './shared.js'

export const youngCopperDragon: CreatureAuthored = {
  id: S.CREATURE_IDS.YOUNG_COPPER_DRAGON,
  label: 'Young Copper Dragon',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.DRAGON,
  size: S.SIZE_CODE.LARGE,
  alignmentId: '00000000-0000-0000-0001-000300000000',
  abilityScores: {
    STRENGTH: 19,
    DEXTERITY: 12,
    CONSTITUTION: 17,
    INTELLIGENCE: 16,
    WISDOM: 13,
    CHARISMA: 15
  },
  naturalArmorBonus: 6,
  hitPoints: 119,
  details: [],
  damageVulnerabilities: [],
  damageResistances: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 14,
    die: 10,
    modifier: 42
  },
  speeds: [...S.walk(40), ...S.climb(40), ...S.fly(80)],
  proficiencies: [
    S.grantedLanguageProficiency(4834, 4, 'COMMON', 'DRACONIC'),
    S.grantedSkillExpertise(4834, 3, 'PERCEPTION'),
    S.grantedSaveProficiency(4834, 2, 'DEXTERITY', 'CONSTITUTION', 'WISDOM', 'CHARISMA'),
    S.grantedSkillProficiency(4834, 1, 'DECEPTION', 'STEALTH')
  ],
  damageImmunities: ['acid'],
  senses: [S.blindsight(30), S.darkvision(120)],
  passivePerception: 17,
  challengeRatingId: S.CR.CR_7,
  xp: 2900,
  features: [
    {
      id: S.featureId(305, 2),
      ruleDefinitionIds: [S.DND5E_RECHARGE_5_LIFECYCLE_DEFINITION_ID],
      attributes: [S.FEATURE_ATTRIBUTE.LIMITED_USE],
      charges: S.rechargeFeatureCharge(S.featureId(305, 2)),
      label: 'Breath Weapons (Recharge 5-6)',
      description:
        "The dragon uses one of the following breath weapons. Acid Breath. The dragon exhales acid in an 40-foot line that is 5 feet wide. Each creature in that line must make a DC 14 Dexterity saving throw, taking 40 (9d8) acid damage on a failed save, or half as much damage on a successful one. Slowing Breath. The dragon exhales gas in a 30-foot cone. Each creature in that area must succeed on a DC 14 Constitution saving throw. On a failed save, the creature can't use reactions, its speed is halved, and it can't make more than one attack on its turn. In addition, the creature can use either an action or a bonus action on its turn, but not both. These effects last for 1 minute. The creature can repeat the saving throw at the end of each of its turns, ending the effect on itself with a successful save.",
      effects: [
        {
          id: S.actionId(305, 200),
          order: 1,
          invocation: {
            kind: 'ACTION',
            resourceUse: { chargeId: S.rechargeFeatureCharge(S.featureId(305, 2)).id, cost: 1 },
            triggerCode: S.TRIGGER.SAVING_THROW,
            savingThrow: {
              id: S.actionId(305, 201),
              dcMethod: 'FIXED_DC',
              abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY,
              baseDc: 14
            },
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            ...S.selfLine(S.actionId(305, 202), S.actionId(305, 239), 40, 5)
          },
          paths: [
            {
              id: S.actionId(305, 203),
              order: 1,
              pathCode: S.PATH_CODE.ON_SAVE_FAIL,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE',
              selectionKind: 'FIXED',
              results: [
                {
                  id: S.actionId(305, 204),
                  order: 1,
                  resultKind: 'SINGLE',
                  outcomes: [
                    {
                      id: S.actionId(305, 205),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('ACID'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '9d8'
                    }
                  ]
                }
              ]
            },
            {
              id: S.actionId(305, 206),
              order: 2,
              pathCode: S.PATH_CODE.ON_SAVE_SUCCESS,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE',
              selectionKind: 'FIXED',
              results: [
                {
                  id: S.actionId(305, 207),
                  order: 1,
                  resultKind: 'SINGLE',
                  outcomes: [
                    {
                      id: S.actionId(305, 208),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('ACID'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '9d8',
                      multiplier: 0.5
                    }
                  ]
                }
              ]
            }
          ]
        },
        {
          id: S.actionId(305, 230),
          order: 2,
          invocation: {
            kind: 'ACTION',
            resourceUse: { chargeId: S.rechargeFeatureCharge(S.featureId(305, 2)).id, cost: 1 },
            triggerCode: S.TRIGGER.SAVING_THROW,
            savingThrow: {
              id: S.actionId(305, 231),
              dcMethod: 'FIXED_DC',
              abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.CONSTITUTION,
              baseDc: 14
            },
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            ...S.selfCone(S.actionId(305, 232), S.actionId(305, 240), 30)
          },
          paths: [
            {
              id: S.actionId(305, 233),
              order: 1,
              pathCode: S.PATH_CODE.ON_SAVE_FAIL,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE',
              selectionKind: 'FIXED',
              results: [
                {
                  id: S.actionId(305, 900),
                  order: 1,
                  resultKind: 'SEQUENCE',
                  duration: {
                    id: S.actionId(305, 235),
                    durationKind: DURATION_KIND.MINUTE,
                    amount: 1
                  },
                  outcomes: [
                    {
                      id: S.actionId(305, 901),
                      effectKind: S.EFFECT_KIND.APPLY_GRANT,
                      grants: {
                        modifiers: [
                          {
                            id: S.actionId(305, 902),
                            grantKind: 'MODIFIER_GRANT',
                            valueDomainCode: 'REACTION_COUNT',
                            domain: {},
                            modifierKind: 'SET_VALUE',
                            scope: 'GLOBAL',
                            selectionKind: 'GRANTED',
                            payload: { amount: 0 },
                            order: 1
                          },
                          {
                            id: S.actionId(305, 903),
                            grantKind: 'MODIFIER_GRANT',
                            valueDomainCode: 'SPEED',
                            domain: {},
                            modifierKind: 'MULTIPLY',
                            scope: 'GLOBAL',
                            selectionKind: 'GRANTED',
                            payload: { numerator: 1, denominator: 2 },
                            order: 2
                          },
                          {
                            id: S.actionId(305, 904),
                            grantKind: 'MODIFIER_GRANT',
                            valueDomainCode: 'ATTACKS_PER_ATTACK_ACTION',
                            domain: {},
                            modifierKind: 'CAP_VALUE',
                            scope: 'GLOBAL',
                            selectionKind: 'GRANTED',
                            payload: { amount: 1 },
                            order: 3
                          },
                          {
                            id: S.actionId(305, 905),
                            grantKind: 'MODIFIER_GRANT',
                            valueDomainCode: 'ACTION_BONUS_ACTION_EXCLUSIVITY',
                            domain: {},
                            modifierKind: 'ENABLE',
                            scope: 'GLOBAL',
                            selectionKind: 'GRANTED',
                            order: 4
                          }
                        ]
                      }
                    },
                    {
                      id: S.actionId(305, 236),
                      effectKind: S.EFFECT_KIND.FOLLOW_UP_SAVE,
                      timing: 'TARGET_TURN_END',
                      savingThrow: {
                        id: S.actionId(305, 237),
                        dcMethod: 'FIXED_DC',
                        abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.CONSTITUTION,
                        baseDc: 14
                      },
                      attempts: { kind: 'ONCE', repeatOnFailure: true },
                      onSuccess: { kind: 'END' },
                      onFailure: { kind: 'CONTINUE' }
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
      id: S.featureId(305, 3),
      label: 'Multiattack',
      description:
        'Multiattack. The dragon makes three attacks: one with its bite and two with its claws.',
      attackSlots: {
        alternatives: [
          {
            slots: [
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(305, 4) }] },
              { count: 2, fillers: [{ kind: 'FEATURE', featureId: S.featureId(305, 5) }] }
            ]
          }
        ]
      },
      order: 3
    },
    {
      id: S.featureId(305, 4),
      label: 'Bite',
      description:
        'Bite. Melee Weapon Attack: +7 to hit, reach 10 ft., one target. Hit: 15 (2d10 + 4) piercing damage.',
      effects: [
        {
          id: S.actionId(305, 211),
          order: 1,
          invocation: {
            kind: 'ACTION',
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            range: {
              id: S.actionId(305, 212),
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
              id: S.actionId(305, 213),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE',
              selectionKind: 'FIXED',
              results: [
                {
                  id: S.actionId(305, 214),
                  order: 1,
                  resultKind: 'SINGLE',
                  outcomes: [
                    {
                      id: S.actionId(305, 215),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('PIERCING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d10+4'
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
      id: S.featureId(305, 5),
      label: 'Claw',
      description:
        'Claw. Melee Weapon Attack: +7 to hit, reach 5 ft., one target. Hit: 11 (2d6 + 4) slashing damage.',
      effects: [
        {
          id: S.actionId(305, 216),
          order: 1,
          invocation: {
            kind: 'ACTION',
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            range: {
              id: S.actionId(305, 217),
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
              id: S.actionId(305, 218),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE',
              selectionKind: 'FIXED',
              results: [
                {
                  id: S.actionId(305, 219),
                  order: 1,
                  resultKind: 'SINGLE',
                  outcomes: [
                    {
                      id: S.actionId(305, 220),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d6+4'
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
