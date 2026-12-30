import type { CreatureAuthored } from '@artificer-toolkit/shared'
import * as S from './shared.js'
export const scorpion: CreatureAuthored = {
  id: S.CREATURE_IDS.SCORPION,
  label: 'Scorpion',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.BEAST,
  creatureTypeId: S.CREATURE_TYPE.BEAST,
  size: S.SIZE_CODE.TINY,
  alignmentId: '00000000-0000-0000-0001-000a00000000',
  abilityScores: {
    STRENGTH: 2,
    DEXTERITY: 11,
    CONSTITUTION: 8,
    INTELLIGENCE: 1,
    WISDOM: 8,
    CHARISMA: 2
  },
  naturalArmorBonus: 1,
  hitPoints: 1,
  details: [],
  proficiencies: [],
  damageVulnerabilities: [],
  damageResistances: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 1,
    die: 4,
    modifier: -1
  },
  speeds: [...S.walk(10)],
  senses: [S.blindsight(10)],
  passivePerception: 9,
  challengeRatingId: S.CR.CR_0,
  xp: 10,
  features: [
    {
      id: S.featureId(246, 1),
      label: 'Sting',
      description:
        'Sting. Melee Weapon Attack: +2 to hit, reach 5 ft., one creature. Hit: 1 piercing damage, and the target must make a DC 9 Constitution saving throw, taking 4 (1d8) poison damage on a failed save, or half as much damage on a successful one.',
      effects: [
        {
          id: S.actionId(246, 1),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(246, 2),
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
              id: S.actionId(246, 3),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(246, 3) + '__result',
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  outcomes: [
                    {
                      id: S.actionId(246, 3),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('PIERCING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '1'
                    },
                    S.constitutionPoisonDamageSave({
                      id: S.actionId(246, 4),
                      savingThrowId: S.actionId(246, 901),
                      dc: 9,
                      failureDamageId: S.actionId(246, 902),
                      successDamageId: S.actionId(246, 903),
                      diceConfig: '1d8'
                    })
                  ]
                }
              ]
            }
          ]
        }
      ],
      order: 1
    }
  ]
}
