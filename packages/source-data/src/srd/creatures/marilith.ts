import type { CreatureAuthored } from '@artificer-toolkit/shared'
import { MANUAL_ADJUDICATION_REASON } from '@artificer-toolkit/shared/core'
import * as S from './shared.js'

export const marilith: CreatureAuthored = {
  id: S.CREATURE_IDS.MARILITH,
  label: 'Marilith',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.FIEND,
  size: S.SIZE_CODE.LARGE,
  alignmentId: '00000000-0000-0000-0001-000900000000',
  tags: ['demon'],
  abilityScores: {
    STRENGTH: 18,
    DEXTERITY: 20,
    CONSTITUTION: 20,
    INTELLIGENCE: 18,
    WISDOM: 16,
    CHARISMA: 20
  },
  naturalArmorBonus: 3,
  hitPoints: 189,
  details: [],
  hitDice: {
    count: 18,
    die: 10,
    modifier: 90
  },
  speeds: [...S.walk(40)],
  proficiencies: [
    S.grantedSaveProficiency(3284, 1, 'STRENGTH', 'CONSTITUTION', 'WISDOM', 'CHARISMA'),
    S.grantedLanguageProficiency(3284, 2, 'ABYSSAL')
  ],
  senses: [S.truesight(120)],
  passivePerception: 13,
  challengeRatingId: S.CR.CR_16,
  xp: 15000,
  features: [
    {
      id: S.featureId(192, 1),
      label: 'Magic Resistance',
      description:
        'Magic Resistance. The marilith has advantage on saving throws against spells and other magical effects.',
      grants: S.magicResistanceGrants(192, 501),
      order: 1
    },
    {
      id: S.featureId(192, 2),
      label: 'Magic Weapons',
      description: "Magic Weapons. The marilith's weapon attacks are magical.",
      grants: S.magicWeaponsGrants(192, 502),
      order: 2
    },
    {
      id: S.featureId(192, 3),
      label: 'Reactive',
      description: 'Reactive. The marilith can take one reaction on every turn in a combat.',
      effects: [
        S.manualAdjudicationEffect({
          id: S.actionId(192, 503),
          invocation: {
            kind: 'PASSIVE',
            triggerCode: S.TRIGGER.ACTIVATED,
            range: { id: S.actionId(192, 603), rangeKind: S.RANGE_KIND.SELF },
            targeting: { selectionKind: S.TARGET_SELECTION_KIND.SELF }
          },
          label: 'One reaction on every turn',
          reasonCode: 'GM_CHOICE',
          instructions: 'The marilith can take one reaction on every turn in a combat.'
        })
      ],
      order: 3
    },
    {
      id: S.featureId(192, 4),
      label: 'Telepathy',
      description: 'telepathy 120 ft.',
      order: 4
    },
    {
      id: S.featureId(192, 5),
      label: 'Multiattack',
      description:
        'Multiattack. The marilith makes seven attacks: six with its longswords and one with its tail.',
      attackSlots: {
        alternatives: [
          {
            slots: [
              { count: 6, fillers: [{ kind: 'FEATURE', featureId: S.featureId(192, 6) }] },
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(192, 7) }] }
            ]
          }
        ]
      },
      order: 5
    },
    {
      id: S.featureId(192, 6),
      label: 'Longsword',
      description:
        'Longsword. Melee Weapon Attack: +9 to hit, reach 5 ft., one target. Hit: 13 (2d8 + 4) slashing damage.',
      effects: [
        {
          id: S.actionId(192, 505),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            range: {
              id: S.actionId(192, 605),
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
              id: S.actionId(192, 805),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(192, 805) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(192, 950),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d8',
                      bonuses: [
                        {
                          id: S.actionId(192, 1000),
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
      order: 6
    },
    {
      id: S.featureId(192, 7),
      label: 'Tail',
      description:
        "Tail. Melee Weapon Attack: +9 to hit, reach 10 ft., one creature. Hit: 15 (2d10 + 4) bludgeoning damage. If the target is Medium or smaller, it is grappled (escape DC 19). Until this grapple ends, the target is restrained, the marilith can automatically hit the target with its tail, and the marilith can't make tail attacks against other targets.",
      effects: [
        {
          id: S.actionId(192, 506),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            range: {
              id: S.actionId(192, 606),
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
              id: S.actionId(192, 806),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(192, 806) + '__result',
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  outcomes: [
                    {
                      id: S.actionId(192, 960),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('BLUDGEONING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '2d10',
                      bonuses: [
                        {
                          id: S.actionId(192, 1010),
                          bonusKind: S.DAMAGE_BONUS_KIND.ABILITY_BONUS,
                          ability: S.ABILITY_CODE.STRENGTH,
                          order: 1
                        }
                      ]
                    },
                    S.grappledOutcome(192, {
                      localIndex: 1,
                      escapeDc: 19,
                      heldAtOnce: 1,
                      largestTarget: S.SIZE_CODE.MEDIUM,
                      untilEnds: ['RESTRAINED'],
                      restrictedActionEffectIds: [S.actionId(192, 506)]
                    }),
                    {
                      id: S.actionId(192, 968),
                      effectKind: S.EFFECT_KIND.MANUAL_ADJUDICATION,
                      label: 'Tail hits the grappled target',
                      reasonCode: MANUAL_ADJUDICATION_REASON.GM_CHOICE,
                      instructions:
                        'Until this grapple ends, the marilith automatically hits the grappled target with its tail: the GM treats the attack roll as a hit.'
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 7
    },
    {
      id: S.featureId(192, 8),
      label: 'Teleport',
      description:
        'Teleport. The marilith magically teleports, along with any equipment it is wearing or carrying, up to 120 feet to an unoccupied space it can see.',
      effects: [
        {
          id: S.actionId(192, 507),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.ACTIVATED,
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            range: {
              id: S.actionId(192, 607),
              rangeKind: S.RANGE_KIND.DISTANCE,
              amount: 120,
              unit: S.MEASUREMENT_UNIT_CODE.FEET
            },
            targeting: { selectionKind: S.TARGET_SELECTION_KIND.SELF }
          },
          paths: [
            {
              id: S.actionId(192, 707),
              order: 1,
              pathCode: S.PATH_CODE.ON_USE,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(192, 707) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(192, 707),
                      effectKind: S.EFFECT_KIND.TELEPORT,
                      targetKind: 'SELF',
                      destinationKind: 'VISIBLE'
                    }
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 8
    },
    {
      id: S.featureId(192, 9),
      label: 'Parry',
      description:
        'Parry. The marilith adds 5 to its AC against one melee attack that would hit it. To do so, the marilith must see the attacker and be wielding a melee weapon.',
      effects: [S.parryReaction(192, 101, 5)],
      order: 9
    },
    S.defensesFeature(S.CREATURE_IDS.MARILITH, 10, {
      damageDefenses: [
        S.damageDefense('RESISTANCE', ['COLD', 'FIRE', 'LIGHTNING']),
        S.damageDefense('RESISTANCE', ['BLUDGEONING', 'PIERCING', 'SLASHING'], ['MAGICAL']),
        S.damageDefense('IMMUNITY', ['POISON'])
      ],
      conditionImmunities: ['POISONED']
    })
  ]
}
