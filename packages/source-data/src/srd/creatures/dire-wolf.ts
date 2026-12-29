import type { CreatureAuthored } from '@artificer-toolkit/shared'
import { conditionTypeId } from '../equipment/shared.js'
import * as S from './shared.js'
export const direWolf: CreatureAuthored = {
  id: S.CREATURE_IDS.DIRE_WOLF,
  label: 'Dire Wolf',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.BEAST,
  creatureTypeId: S.CREATURE_TYPE.BEAST,
  size: S.SIZE_CODE.LARGE,
  alignmentId: '00000000-0000-0000-0001-000a00000000',
  abilityScores: {
    STRENGTH: 17,
    DEXTERITY: 15,
    CONSTITUTION: 15,
    INTELLIGENCE: 3,
    WISDOM: 12,
    CHARISMA: 7
  },
  naturalArmorBonus: 2,
  hitPoints: 37,
  details: [],
  senses: [],
  damageVulnerabilities: [],
  damageResistances: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 5,
    die: 10,
    modifier: 10
  },
  speeds: [...S.walk(50)],
  proficiencies: [S.grantedSkillProficiency(81, 1, 'PERCEPTION', 'STEALTH')],
  passivePerception: 13,
  challengeRatingId: S.CR.CR_1,
  xp: 200,
  features: [
    {
      id: S.featureId(81, 1),
      label: 'Keen Hearing and Smell',
      description:
        'Keen Hearing and Smell. The wolf has advantage on Wisdom (Perception) checks that rely on hearing or smell.',
      order: 1
    },
    {
      id: S.featureId(81, 2),
      label: 'Pack Tactics',
      description:
        "Pack Tactics. The wolf has advantage on an attack roll against a creature if at least one of the wolf's allies is within 5 feet of the creature and the ally isn't incapacitated.",
      order: 2
    },
    {
      id: S.featureId(81, 3),
      label: 'Bite',
      description:
        'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 10 (2d6 + 3) piercing damage. If the target is a creature, it must succeed on a DC 13 Strength saving throw or be knocked prone.',
      effects: [
        S.weaponAttack({
          creatureIndex: 81,
          localIndex: 1,
          kind: 'MELEE',
          feet: 5,
          damageType: 'PIERCING',
          diceConfig: '2d6',
          ability: 'STRENGTH',
          followUpSave: S.conditionSave({
            id: S.actionId(81, 7),
            savingThrowId: S.actionId(81, 8),
            ability: 'STRENGTH',
            dc: 13,
            conditionOutcomeId: S.actionId(81, 9),
            conditionId: conditionTypeId('PRONE'),
            repeatsAtTurnEnd: false
          })
        })
      ],
      order: 3
    }
  ]
}
