import { DURATION_KIND, type CreatureAuthored } from '@artificer-toolkit/shared'
import { conditionTypeId } from '../equipment/shared.js'
import * as S from './shared.js'
export const ghast: CreatureAuthored = {
  id: S.CREATURE_IDS.GHAST,
  label: 'Ghast',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.UNDEAD,
  size: S.SIZE_CODE.MEDIUM,
  alignmentId: '00000000-0000-0000-0001-000900000000',
  abilityScores: {
    STRENGTH: 16,
    DEXTERITY: 17,
    CONSTITUTION: 10,
    INTELLIGENCE: 11,
    WISDOM: 10,
    CHARISMA: 8
  },
  naturalArmorBonus: 0,
  hitPoints: 36,
  details: [],
  hitDice: {
    count: 8,
    die: 8,
    modifier: 0
  },
  speeds: [...S.walk(30)],
  proficiencies: [S.grantedLanguageProficiency(110, 1, 'COMMON')],
  senses: [S.darkvision(60)],
  passivePerception: 10,
  challengeRatingId: S.CR.CR_2,
  xp: 450,
  features: [
    {
      id: S.featureId(110, 1),
      label: 'Stench',
      description:
        "Stench. Any creature that starts its turn within 5 feet of the ghast must succeed on a DC 10 Constitution saving throw or be poisoned until the start of its next turn. On a successful saving throw, the creature is immune to the ghast's Stench for 24 hours.",
      order: 1
    },
    {
      id: S.featureId(110, 2),
      label: 'Turning Defiance',
      description:
        'Turning Defiance. The ghast and any ghouls within 30 feet of it have advantage on saving throws against effects that turn undead.',
      order: 2
    },
    {
      id: S.featureId(110, 3),
      label: 'Bite',
      description:
        'Melee Weapon Attack: +3 to hit, reach 5 ft., one creature. Hit: 12 (2d8 + 3) piercing damage.',
      effects: [
        {
          id: S.actionId(110, 1),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(110, 2),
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
              id: S.actionId(110, 3),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(110, 3) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(110, 3),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('PIERCING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d8',
                      bonuses: [
                        {
                          id: S.actionId(110, 4),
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
      id: S.featureId(110, 4),
      label: 'Claws',
      description:
        'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 10 (2d6 + 3) slashing damage. If the target is a creature other than an undead, it must succeed on a DC 10 Constitution saving throw or be paralyzed for 1 minute. The target can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.',
      effects: [
        {
          id: S.actionId(110, 5),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(110, 6),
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
              id: S.actionId(110, 7),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(110, 903),
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  duration: {
                    id: S.actionId(110, 904),
                    durationKind: DURATION_KIND.MINUTE,
                    amount: 1
                  },
                  outcomes: [
                    {
                      id: S.actionId(110, 7),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d6',
                      bonuses: [
                        {
                          id: S.actionId(110, 8),
                          bonusKind: S.DAMAGE_BONUS_KIND.ABILITY_BONUS,
                          ability: S.ABILITY_CODE.STRENGTH,
                          order: 1
                        }
                      ]
                    },
                    S.conditionSave({
                      id: S.actionId(110, 9),
                      savingThrowId: S.actionId(110, 901),
                      ability: 'CONSTITUTION',
                      dc: 10,
                      conditionOutcomeId: S.actionId(110, 902),
                      conditionId: conditionTypeId('PARALYZED'),
                      repeatsAtTurnEnd: true
                    })
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 4
    },
    S.defensesFeature(S.CREATURE_IDS.GHAST, 5, {
      damageDefenses: [
        S.damageDefense('RESISTANCE', ['NECROTIC']),
        S.damageDefense('IMMUNITY', ['POISON'])
      ],
      conditionImmunities: ['CHARMED', 'EXHAUSTION', 'POISONED']
    })
  ]
}
