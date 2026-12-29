import type { CreatureAuthored } from '@artificer-toolkit/shared'
import { conditionTypeId } from '../equipment/shared.js'
import * as S from './shared.js'
export const worg: CreatureAuthored = {
  id: S.CREATURE_IDS.WORG,
  label: 'Worg',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.MONSTROSITY,
  size: S.SIZE_CODE.LARGE,
  alignmentId: '00000000-0000-0000-0001-000800000000',
  abilityScores: {
    STRENGTH: 16,
    DEXTERITY: 13,
    CONSTITUTION: 13,
    INTELLIGENCE: 7,
    WISDOM: 11,
    CHARISMA: 8
  },
  naturalArmorBonus: 2,
  hitPoints: 26,
  details: [],
  damageVulnerabilities: [],
  damageResistances: [],
  damageImmunities: [],
  qualifiedDamageDefenses: [],
  conditionImmunities: [],
  hitDice: {
    count: 4,
    die: 10,
    modifier: 4
  },
  speeds: [...S.walk(50)],
  proficiencies: [
    S.grantedSkillExpertise(297, 3, 'PERCEPTION'),
    S.grantedLanguageProficiency(297, 2, 'GOBLIN', 'WORG')
  ],
  senses: [S.darkvision(60)],
  passivePerception: 14,
  challengeRatingId: S.CR.CR_1_2,
  xp: 100,
  features: [
    {
      id: S.featureId(297, 1),
      label: 'Keen Hearing and Smell',
      description:
        'Keen Hearing and Smell. The worg has advantage on Wisdom (Perception) checks that rely on hearing or smell.',
      order: 1
    },
    {
      id: S.featureId(297, 2),
      label: 'Bite',
      description:
        'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 10 (2d6 + 3) piercing damage. If the target is a creature, it must succeed on a DC 13 Strength saving throw or be knocked prone.',
      effects: [
        S.weaponAttack({
          creatureIndex: 297,
          localIndex: 1,
          kind: 'MELEE',
          feet: 5,
          damageType: 'PIERCING',
          diceConfig: '2d6',
          ability: 'STRENGTH',
          followUpSave: S.conditionSave({
            id: S.actionId(297, 7),
            savingThrowId: S.actionId(297, 8),
            ability: 'STRENGTH',
            dc: 13,
            conditionOutcomeId: S.actionId(297, 9),
            conditionId: conditionTypeId('PRONE'),
            repeatsAtTurnEnd: false
          })
        })
      ],
      order: 2
    }
  ]
}
