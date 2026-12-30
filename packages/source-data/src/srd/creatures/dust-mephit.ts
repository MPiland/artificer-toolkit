import { SRD_ABILITY_DEFINITION_IDS as SRD_EFFECT_ABILITY_DEFINITION_IDS } from '../vocabulary.js'
import { DURATION_KIND, type CreatureAuthored } from '@artificer-toolkit/shared'
import { conditionTypeId } from '../equipment/shared.js'
import * as S from './shared.js'
export const dustMephit: CreatureAuthored = {
  id: S.CREATURE_IDS.DUST_MEPHIT,
  label: 'Dust Mephit',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.ELEMENTAL,
  size: S.SIZE_CODE.SMALL,
  alignmentId: '00000000-0000-0000-0001-000800000000',
  abilityScores: {
    STRENGTH: 5,
    DEXTERITY: 14,
    CONSTITUTION: 10,
    INTELLIGENCE: 9,
    WISDOM: 11,
    CHARISMA: 10
  },
  naturalArmorBonus: 0,
  hitPoints: 17,
  details: [],
  damageResistances: [],
  qualifiedDamageDefenses: [],
  hitDice: {
    count: 5,
    die: 6,
    modifier: 0
  },
  speeds: [...S.walk(30), ...S.fly(30)],
  proficiencies: [
    S.grantedSkillProficiency(92, 1, 'PERCEPTION', 'STEALTH'),
    S.grantedLanguageProficiency(92, 2, 'AURAN', 'TERRAN')
  ],
  damageVulnerabilities: ['fire'],
  damageImmunities: ['poison'],
  conditionImmunities: ['poisoned'],
  senses: [S.darkvision(60)],
  passivePerception: 12,
  challengeRatingId: S.CR.CR_1_2,
  xp: 100,
  features: [
    {
      id: S.featureId(92, 1),
      label: 'Death Burst',
      description:
        'Death Burst. When the mephit dies, it explodes in a burst of dust. Each creature within 5 feet of it must then succeed on a DC 10 Constitution saving throw or be blinded for 1 minute. A blinded creature can repeat the saving throw on each of its turns, ending the effect on itself on a success.',
      order: 1
    },
    {
      id: S.featureId(92, 2),
      label: 'Innate Spellcasting (1/Day)',
      description:
        'Innate Spellcasting (1/Day). The mephit can innately cast sleep, requiring no material components. Its innate spellcasting ability is Charisma.',
      grants: {
        spells: [
          {
            id: S.actionId(92, 1301),
            grantKind: S.GRANT_KIND.SPELL_GRANT,
            selectionKind: S.AUTHORING_SELECTION_KIND.GRANTED,
            scalingKind: S.SCALING.NONE,
            authoringModeKind: S.AUTHORING_MODE_KIND.SELECTED,
            spellIds: [S.SPELL_IDS.SLEEP],
            attributes: [S.SPELL_GRANT_ATTRIBUTE.KNOWN, S.SPELL_GRANT_ATTRIBUTE.LIMITED_USE],
            castingAbility: S.ABILITY_CODE.CHARISMA,
            charges: {
              id: S.actionId(92, 1302),
              limitKind: 'FIXED_AMOUNT',
              scalingKind: S.SCALING.NONE,
              resetKind: S.CHARGE_RESET_KIND.LONG_REST,
              amount: 1
            },
            order: 1
          }
        ]
      },
      order: 2
    },
    {
      id: S.featureId(92, 3),
      label: 'Claws',
      description:
        'Claws. Melee Weapon Attack: +4 to hit, reach 5 ft., one creature. Hit: 4 (1d4 + 2) slashing damage.',
      effects: [
        {
          id: S.actionId(92, 1),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            triggerCode: S.TRIGGER.MELEE_WEAPON_ATTACK,
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            range: {
              id: S.actionId(92, 2),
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
              id: S.actionId(92, 3),
              order: 1,
              pathCode: S.PATH_CODE.ON_HIT,
              groupType: S.PATH_GROUP_TYPE.SINGLE,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(92, 3) + '__result',
                  order: 1,
                  resultKind: 'SINGLE' as const,
                  outcomes: [
                    {
                      id: S.actionId(92, 3),
                      effectKind: S.EFFECT_KIND.DAMAGE,
                      damageTypeId: S.damageTypeId('SLASHING'),
                      valueKind: S.DAMAGE_VALUE_KIND.DICE,
                      scalingKind: S.SCALING.NONE,
                      diceConfig: '1d4+2'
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
      id: S.featureId(92, 4),
      ruleDefinitionIds: [S.DND5E_RECHARGE_6_LIFECYCLE_DEFINITION_ID],
      attributes: [S.FEATURE_ATTRIBUTE.LIMITED_USE],
      charges: S.rechargeFeatureCharge(S.featureId(92, 4)),
      label: 'Blinding Breath (Recharge 6)',
      description:
        'Blinding Breath (Recharge 6). The mephit exhales a 15-foot cone of blinding dust. Each creature in that area must succeed on a DC 10 Dexterity saving throw or be blinded for 1 minute. A creature can repeat the saving throw at the end of each of its turns, ending the effect on itself on a success.',
      effects: [
        {
          id: S.actionId(92, 4),
          order: 1,
          invocation: {
            kind: 'ACTION' as const,
            resourceUse: { chargeId: S.rechargeFeatureCharge(S.featureId(92, 4)).id, cost: 1 },
            triggerCode: S.TRIGGER.SAVING_THROW,
            savingThrow: {
              id: S.actionId(92, 7),
              dcMethod: 'FIXED_DC',
              abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY,
              baseDc: 10
            },
            activation: {
              code: S.ACTIVATION_CODE.ACTION,
              amount: 1
            },
            ...S.selfCone(S.actionId(92, 5), S.actionId(92, 1303), 15)
          },
          paths: [
            {
              id: S.actionId(92, 6),
              order: 1,
              pathCode: S.PATH_CODE.ON_SAVE_FAIL,
              groupType: S.PATH_GROUP_TYPE.SEQUENTIAL,
              originKind: 'SOURCE' as const,
              selectionKind: 'FIXED' as const,
              results: [
                {
                  id: S.actionId(92, 9),
                  order: 1,
                  resultKind: 'SEQUENCE' as const,
                  duration: {
                    id: S.actionId(92, 8),
                    durationKind: DURATION_KIND.MINUTE,
                    amount: 1
                  },
                  outcomes: [
                    {
                      id: S.actionId(92, 6),
                      effectKind: S.EFFECT_KIND.CONDITION,
                      conditionId: conditionTypeId('BLINDED')
                    },
                    {
                      id: S.actionId(92, 10),
                      effectKind: S.EFFECT_KIND.FOLLOW_UP_SAVE,
                      timing: 'TARGET_TURN_END' as const,
                      savingThrow: {
                        id: S.actionId(92, 11),
                        dcMethod: 'FIXED_DC' as const,
                        abilityDefinitionId: SRD_EFFECT_ABILITY_DEFINITION_IDS.DEXTERITY,
                        baseDc: 10
                      },
                      attempts: { kind: 'ONCE' as const, repeatOnFailure: true },
                      onSuccess: { kind: 'END' as const },
                      onFailure: { kind: 'CONTINUE' as const }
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
