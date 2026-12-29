import type { CreatureAuthored } from '@artificer-toolkit/shared'
import { conditionTypeId } from '../equipment/shared.js'
import * as S from './shared.js'
export const wolf: CreatureAuthored = {
  id: S.CREATURE_IDS.WOLF,
  label: 'Wolf',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.BEAST,
  creatureTypeId: S.CREATURE_TYPE.BEAST,
  size: S.SIZE_CODE.MEDIUM,
  alignmentId: '00000000-0000-0000-0001-000a00000000',
  abilityScores: {
    STRENGTH: 12,
    DEXTERITY: 15,
    CONSTITUTION: 12,
    INTELLIGENCE: 3,
    WISDOM: 12,
    CHARISMA: 6
  },
  naturalArmorBonus: 1,
  hitPoints: 11,
  details: [],
  senses: [],
  damageVulnerabilities: [],
  damageResistances: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 2,
    die: 8,
    modifier: 2
  },
  speeds: [...S.walk(40)],
  proficiencies: [S.grantedSkillProficiency(296, 1, 'PERCEPTION', 'STEALTH')],
  passivePerception: 13,
  challengeRatingId: S.CR.CR_1_4,
  xp: 50,
  features: [
    {
      id: S.featureId(296, 1),
      label: 'Keen Hearing and Smell',
      description:
        'Keen Hearing and Smell. The wolf has advantage on Wisdom (Perception) checks that rely on hearing or smell.',
      order: 1
    },
    {
      id: S.featureId(296, 2),
      label: 'Pack Tactics',
      description:
        "Pack Tactics. The wolf has advantage on attack rolls against a creature if at least one of the wolf's allies is within 5 feet of the creature and the ally isn't incapacitated.",
      order: 2
    },
    {
      id: S.featureId(296, 3),
      label: 'Bite',
      description:
        'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 7 (2d4 + 2) piercing damage. If the target is a creature, it must succeed on a DC 11 Strength saving throw or be knocked prone.',
      effects: [
        S.weaponAttack({
          creatureIndex: 296,
          localIndex: 1,
          kind: 'MELEE',
          feet: 5,
          damageType: 'PIERCING',
          diceConfig: '2d4',
          ability: 'DEXTERITY',
          followUpSave: S.conditionSave({
            id: S.actionId(296, 7),
            savingThrowId: S.actionId(296, 8),
            ability: 'STRENGTH',
            dc: 11,
            conditionOutcomeId: S.actionId(296, 9),
            conditionId: conditionTypeId('PRONE'),
            repeatsAtTurnEnd: false
          })
        })
      ],
      order: 3
    }
  ]
}
