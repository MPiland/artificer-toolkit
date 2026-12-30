import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import type { CreatureAuthored } from '@artificer-toolkit/shared'
import * as S from './shared.js'
export const ankheg: CreatureAuthored = {
  id: S.CREATURE_IDS.ANKHEG,
  label: 'Ankheg',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.MONSTROSITY,
  size: S.SIZE_CODE.LARGE,
  alignmentId: '00000000-0000-0000-0001-000a00000000',
  abilityScores: {
    STRENGTH: 17,
    DEXTERITY: 11,
    CONSTITUTION: 13,
    INTELLIGENCE: 1,
    WISDOM: 13,
    CHARISMA: 6
  },
  naturalArmorBonus: 4,
  hitPoints: 39,
  details: [],
  proficiencies: [],
  damageVulnerabilities: [],
  damageResistances: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 6,
    die: 10,
    modifier: 6
  },
  speeds: [...S.walk(30), ...S.burrow(10)],
  senses: [S.darkvision(60), S.tremorsense(60)],
  passivePerception: 11,
  challengeRatingId: S.CR.CR_2,
  xp: 450,
  features: [
    {
      id: S.featureId(26, 1),
      label: 'Bite',
      description:
        'Bite. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 10 (2d6 + 3) slashing damage plus 3 (1d6) acid damage. If the target is a Large or smaller creature, it is grappled (escape DC 13). Until this grapple ends, the ankheg can bite only the grappled creature and has advantage on attack rolls to do so.',
      effects: [
        {
          id: S.actionId(26, 1),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(26, 2),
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
              id: S.actionId(26, 3),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(26, 3) + '__result',
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  outcomes: [
                    {
                      id: S.actionId(26, 3),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d6',
                      bonuses: [
                        {
                          id: S.actionId(26, 4),
                          bonusKind: S.DAMAGE_BONUS_KIND.ABILITY_BONUS,
                          ability: S.ABILITY_CODE.STRENGTH,
                          order: 1
                        }
                      ]
                    }
                  ]
                }
              ]
            },
            {
              id: S.actionId(26, 5),
              order: 2,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(26, 5) + '__result',
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  outcomes: [
                    {
                      id: S.actionId(26, 5),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('ACID'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '1d6'
                    }
                  ]
                }
              ]
            },
            {
              id: S.actionId(26, 6),
              order: 3,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(26, 6) + '__result',
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  outcomes: [
                    S.grappledOutcome(26, {
                      localIndex: 1,
                      escapeDc: 13,
                      heldAtOnce: 1,
                      largestTarget: S.SIZE_CODE.LARGE
                    })
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 1
    },
    {
      id: S.featureId(26, 2),
      ruleDefinitionIds: [S.DND5E_RECHARGE_6_LIFECYCLE_DEFINITION_ID],
      label: 'Acid Spray (Recharge 6)',
      description:
        'Acid Spray (Recharge 6). The ankheg spits acid in a line that is 30 feet long and 5 feet wide, provided that it has no creature grappled. Each creature in that line must make a DC 13 Dexterity saving throw, taking 10 (3d6) acid damage on a failed save, or half as much damage on a successful one.',
      attributes: [S.FEATURE_ATTRIBUTE.LIMITED_USE],
      charges: {
        id: S.actionId(26, 7),
        limitKind: 'FIXED_AMOUNT',
        scalingKind: S.SCALING.NONE,
        resetKind: S.CHARGE_RESET_KIND.MANUAL,
        amount: 1
      },
      effects: [
        {
          id: S.actionId(26, 8),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            resourceUse: { chargeId: S.actionId(26, 7), cost: 1 },
            triggerCode: S.TRIGGER.SAVING_THROW,
            savingThrow: {
              id: S.actionId(26, 12),
              dcMethod: 'FIXED_DC',
              abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY,
              baseDc: 13
            },
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            ...S.selfLine(S.actionId(26, 9), S.actionId(26, 0xf01), 30, 5)
          },
          paths: [
            {
              id: S.actionId(26, 10),
              order: 1,
              pathCode: S.PATH_CODE.ON_SAVE_FAIL,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(26, 10) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(26, 10),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('ACID'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '3d6'
                    }
                  ]
                }
              ]
            },
            {
              id: S.actionId(26, 11),
              order: 2,
              pathCode: S.PATH_CODE.ON_SAVE_SUCCESS,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(26, 11) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(26, 11),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('ACID'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '3d6',
                      multiplier: 0.5
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 2
    }
  ]
}
