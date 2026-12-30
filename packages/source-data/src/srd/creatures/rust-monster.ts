import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import type { CreatureAuthored } from '@artificer-toolkit/shared'
import * as S from './shared.js'
export const rustMonster: CreatureAuthored = {
  id: S.CREATURE_IDS.RUST_MONSTER,
  label: 'Rust Monster',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.MONSTROSITY,
  size: S.SIZE_CODE.MEDIUM,
  alignmentId: '00000000-0000-0000-0001-000a00000000',
  abilityScores: {
    STRENGTH: 13,
    DEXTERITY: 12,
    CONSTITUTION: 13,
    INTELLIGENCE: 2,
    WISDOM: 13,
    CHARISMA: 6
  },
  naturalArmorBonus: 3,
  hitPoints: 27,
  details: [],
  proficiencies: [],
  damageVulnerabilities: [],
  damageResistances: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 5,
    die: 8,
    modifier: 5
  },
  speeds: [...S.walk(40)],
  senses: [S.darkvision(60)],
  passivePerception: 11,
  challengeRatingId: S.CR.CR_1_2,
  xp: 100,
  features: [
    {
      id: S.featureId(241, 1),
      label: 'Iron Scent',
      description:
        'Iron Scent. The rust monster can pinpoint, by scent, the location of ferrous metal within 30 feet of it.',
      order: 1
    },
    {
      id: S.featureId(241, 2),
      label: 'Antennae',
      description:
        "Antennae. The rust monster corrodes a nonmagical ferrous metal object it can see within 5 feet of it. If the object isn't being worn or carried, the touch destroys a 1-foot cube of it. If the object is being worn or carried by a creature, the creature can make a DC 11 Dexterity saving throw to avoid the rust monster's touch. If the object touched is either metal armor or a metal shield being worn or carried, its takes a permanent and cumulative -1 penalty to the AC it offers. Armor reduced to an AC of 10 or a shield that drops to a +0 bonus is destroyed. If the object touched is a held metal weapon, it rusts as described in the Rust Metal trait.",
      effects: [
        {
          id: S.actionId(241, 501),
          order: 1,
          invocation: {
            kind: 'ACTION',
            triggerCode: S.TRIGGER.SAVING_THROW,
            activation: { code: S.ACTIVATION_CODE.ACTION, amount: 1 },
            savingThrow: {
              id: S.actionId(241, 601),
              dcMethod: 'FIXED_DC',
              abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY,
              baseDc: 11
            },
            range: {
              id: S.actionId(241, 602),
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
              id: S.actionId(241, 700),
              order: 1,
              pathCode: S.PATH_CODE.ON_SAVE_FAIL,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(241, 700) + '__result',
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  outcomes: [
                    {
                      id: S.actionId(241, 701),
                      effectKind: S.EFFECT_KIND.DEGRADE_EQUIPMENT,
                      category: 'ARMOR' as const,
                      nonmagical: true,
                      materials: ['METAL' as const],
                      step: 1,
                      destroyWhen: { kind: 'ARMOR_CLASS_OFFERED_AT_MOST' as const, value: 10 }
                    },
                    {
                      id: S.actionId(241, 702),
                      effectKind: S.EFFECT_KIND.DEGRADE_EQUIPMENT,
                      category: 'SHIELD' as const,
                      nonmagical: true,
                      materials: ['METAL' as const],
                      step: 1,
                      destroyWhen: { kind: 'ARMOR_CLASS_OFFERED_AT_MOST' as const, value: 0 }
                    },
                    {
                      id: S.actionId(241, 703),
                      effectKind: S.EFFECT_KIND.DEGRADE_EQUIPMENT,
                      category: 'WEAPON' as const,
                      nonmagical: true,
                      materials: ['METAL' as const],
                      step: 1,
                      destroyWhen: { kind: 'PENALTY_REACHES' as const, value: 5 }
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
      id: S.featureId(241, 3),
      label: 'Bite',
      description:
        'Bite. Melee Weapon Attack: +3 to hit, reach 5 ft., one target. Hit: 5 (1d8 + 1) piercing damage.',
      effects: [
        {
          id: S.actionId(3591, 1),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(3591, 2),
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
              id: S.actionId(3591, 3),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(3591, 3) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(3591, 3),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('PIERCING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '1d8+1'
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
      id: S.featureId(241, 4),
      label: 'Rust Metal',
      description:
        'Rust Metal. Any nonmagical weapon made of metal that hits the rust monster corrodes. After dealing damage, the weapon takes a permanent and cumulative -1 penalty to damage rolls. If its penalty drops to -5, the weapon is destroyed. Nonmagical ammunition made of metal that hits the rust monster is destroyed after dealing damage.',
      order: 4
    }
  ]
}
