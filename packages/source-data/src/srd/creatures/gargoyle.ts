import type { CreatureAuthored } from '@artificer-toolkit/shared'
import * as S from './shared.js'

export const gargoyle: CreatureAuthored = {
  id: S.CREATURE_IDS.GARGOYLE,
  label: 'Gargoyle',
  userId: S.SRD_USER_ID,
  systemId: S.SRD_SYSTEM_ID,
  category: S.CREATURE_CATEGORY_CODE.MONSTER,
  creatureTypeId: S.CREATURE_TYPE.ELEMENTAL,
  size: S.SIZE_CODE.MEDIUM,
  alignmentId: '00000000-0000-0000-0001-000900000000',
  abilityScores: {
    STRENGTH: 15,
    DEXTERITY: 11,
    CONSTITUTION: 16,
    INTELLIGENCE: 6,
    WISDOM: 11,
    CHARISMA: 7
  },
  naturalArmorBonus: 5,
  hitPoints: 52,
  details: [],
  hitDice: {
    count: 7,
    die: 8,
    modifier: 21
  },
  speeds: [...S.walk(30), ...S.fly(60)],
  proficiencies: [S.grantedLanguageProficiency(108, 1, 'TERRAN')],
  senses: [S.darkvision(60)],
  passivePerception: 10,
  challengeRatingId: S.CR.CR_2,
  xp: 450,
  features: [
    {
      id: S.featureId(108, 1),
      label: 'False Appearance',
      description:
        'False Appearance. While the gargoyle remains motionless, it is indistinguishable from an inanimate statue.',
      order: 1
    },
    {
      id: S.featureId(108, 2),
      label: 'Multiattack',
      description:
        'Multiattack. The gargoyle makes two attacks: one with its bite and one with its claws.',
      attackSlots: {
        alternatives: [
          {
            slots: [
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(108, 3) }] },
              { count: 1, fillers: [{ kind: 'FEATURE', featureId: S.featureId(108, 4) }] }
            ]
          }
        ]
      },
      order: 2
    },
    {
      id: S.featureId(108, 3),
      label: 'Bite',
      description:
        'Bite. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) piercing damage.',
      effects: [
        S.weaponAttack({
          creatureIndex: 108,
          localIndex: 1,
          kind: 'MELEE',
          feet: 5,
          damageType: 'PIERCING',
          diceConfig: '1d6',
          ability: 'STRENGTH'
        })
      ],
      order: 3
    },
    {
      id: S.featureId(108, 4),
      label: 'Claws',
      description:
        'Claws. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.',
      effects: [
        S.weaponAttack({
          creatureIndex: 108,
          localIndex: 11,
          kind: 'MELEE',
          feet: 5,
          damageType: 'SLASHING',
          diceConfig: '1d6',
          ability: 'STRENGTH'
        })
      ],
      order: 4
    },
    S.defensesFeature(S.CREATURE_IDS.GARGOYLE, 5, {
      damageDefenses: [
        S.damageDefense(
          'RESISTANCE',
          ['BLUDGEONING', 'PIERCING', 'SLASHING'],
          ['MAGICAL', 'ADAMANTINE']
        ),
        S.damageDefense('IMMUNITY', ['POISON'])
      ],
      conditionImmunities: ['EXHAUSTION', 'PETRIFIED', 'POISONED']
    })
  ]
}
