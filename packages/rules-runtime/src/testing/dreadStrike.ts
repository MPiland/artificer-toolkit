import type { EquipmentAuthored } from '@artificer-toolkit/shared/authored'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { club } from '@artificer-toolkit/source-data/srd/equipment/club.js'
import { meleeWeaponAbilityModifiers } from '@artificer-toolkit/source-data/srd/equipment/shared.js'
import { SRD_DAMAGE_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { SRD, srdByLabel } from './dnd5eSrdCharacter.js'
import { srdCondition, testUuid } from './dnd5eSrdEncounter.js'

/** What a Dread Strike grant gives the creature it hits. */
const GRANTED_MODIFIERS = {
  /** It can't take reactions (Shocking Grasp). */
  NO_REACTIONS: {
    valueDomainCode: 'REACTION_COUNT' as const,
    domain: {},
    modifierKind: 'SET_VALUE' as const,
    payload: { amount: 0 }
  },
  /** Melee attacks against it have Advantage (Guiding Bolt). */
  ATTACKED_WITH_ADVANTAGE: {
    valueDomainCode: 'ATTACKS_AGAINST' as const,
    domain: { attackDomain: 'MELEE' as const, requiresHolderSeesAttacker: false },
    modifierKind: 'ROLL_INFLUENCE' as const,
    payload: { influence: 'ADVANTAGE' as const }
  }
}

/** One result block of a Dread Strike's hit that outlasts the hit: the conditions and grants it leaves, and for how long. */
export type DreadStrikeBlock = {
  /** SRD condition labels ("Frightened"). */
  conditions?: readonly string[]
  /** One APPLY_GRANT outcome each. */
  grants?: readonly (keyof typeof GRANTED_MODIFIERS)[]
  duration: { durationKind: 'ROUND' | 'MINUTE'; amount: number }
  /** Whose turns count the duration, and at which boundary; the holder's end of turn when omitted. */
  turnAnchor?: { actor: 'TARGET' | 'SOURCE'; boundary: 'START_OF_TURN' | 'END_OF_TURN' }
  /** The attack result the block applies on; a hit when omitted. */
  pathCode?: 'ON_HIT' | 'ON_CRIT' | 'ON_MISS'
}

/** A hit that frightens for 1 minute. */
export const FRIGHTENED_FOR_A_MINUTE: DreadStrikeBlock = {
  conditions: ['Frightened'],
  duration: { durationKind: 'MINUTE', amount: 1 }
}

const DREAD_STRIKE_EFFECT_ID = testUuid(0xd510)

function lastingBlock(block: DreadStrikeBlock, index: number) {
  const seed = 0xd600 + index * 0x20
  const { conditions = [], grants = [] } = block
  return {
    id: testUuid(seed),
    order: index + 2,
    resultKind: 'SEQUENCE' as const,
    duration: { id: testUuid(seed + 1), ...block.duration },
    ...(block.turnAnchor && { lifecycle: { turnAnchor: block.turnAnchor } }),
    outcomes: [
      ...conditions.map((label, conditionIndex) => ({
        id: testUuid(seed + 2 + conditionIndex),
        effectKind: 'CONDITION' as const,
        conditionId: srdCondition(label)
      })),
      ...grants.map((grant, grantIndex) => ({
        id: testUuid(seed + 0x10 + grantIndex * 2),
        effectKind: 'APPLY_GRANT' as const,
        grants: {
          modifiers: [
            {
              id: testUuid(seed + 0x11 + grantIndex * 2),
              grantKind: 'MODIFIER_GRANT' as const,
              ...GRANTED_MODIFIERS[grant],
              scope: 'GLOBAL' as const,
              selectionKind: 'GRANTED' as const,
              order: 1
            }
          ]
        }
      }))
    ]
  }
}

/**
 * A homebrew melee attack written from core options alone: a hit deals 2 psychic damage, and each of
 * `blocks` is a further result block of its attack result that outlasts it. Blocks of one attack
 * result share its one path, after the damage.
 */
function dreadStrikePaths(blocks: readonly DreadStrikeBlock[]) {
  const psychic = SRD_DAMAGE_TYPES.find((type) => type.code === 'PSYCHIC')
  if (!psychic) throw new Error('The SRD psychic damage type is missing.')
  const damage = {
    id: testUuid(0xd520),
    order: 1,
    resultKind: 'SINGLE' as const,
    outcomes: [
      {
        id: testUuid(0xd521),
        effectKind: 'DAMAGE' as const,
        damageTypeId: psychic.id,
        valueKind: 'FIXED' as const,
        scalingKind: 'NONE' as const,
        amount: 2
      }
    ]
  }
  const lasting = blocks.map((block, index) => ({
    pathCode: block.pathCode ?? 'ON_HIT',
    result: lastingBlock(block, index)
  }))
  return (['ON_HIT', 'ON_CRIT', 'ON_MISS'] as const).flatMap((pathCode, index) => {
    const results = [
      ...(pathCode === 'ON_HIT' ? [damage] : []),
      ...lasting.flatMap((block) => (block.pathCode === pathCode ? [block.result] : []))
    ]
    return results.length === 0
      ? []
      : [
          {
            id: testUuid(0xd530 + index),
            order: index + 1,
            pathCode,
            groupType: 'SEQUENTIAL' as const,
            originKind: 'SOURCE' as const,
            selectionKind: 'FIXED' as const,
            results
          }
        ]
  })
}

/** The Dread Strike as a homebrew simple melee weapon a Character wields: a Strength attack at 5 ft. */
export function dreadMace(blocks: readonly DreadStrikeBlock[]): EquipmentAuthored {
  const id = testUuid(0xd500)
  return {
    ...club,
    id,
    label: 'Dread Mace',
    modifiers: meleeWeaponAbilityModifiers(id),
    effects: [
      {
        id: DREAD_STRIKE_EFFECT_ID,
        order: 1,
        grip: 'ONE_HANDED',
        invocation: {
          kind: 'ACTION',
          triggerCode: 'MELEE_WEAPON_ATTACK',
          activation: { code: 'ACTION', amount: 1 },
          range: { id: testUuid(0xd511), rangeKind: 'DISTANCE', amount: 5, unit: 'FEET' },
          targeting: { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }
        },
        paths: dreadStrikePaths(blocks)
      }
    ]
  }
}

/** The Dread Strike as the Bite of a homebrew Wolf: a melee attack at +4, with the rest of the SRD stat block. */
export function dreadWolf(blocks: readonly DreadStrikeBlock[]): CreatureAuthored {
  const wolf = srdByLabel(SRD.creatures, 'Wolf')
  return {
    ...wolf,
    features: wolf.features?.map((feature) =>
      feature.label !== 'Bite'
        ? feature
        : {
            ...feature,
            rollDefinitions: [
              {
                id: testUuid(0xd512),
                label: 'Bite attack',
                kind: 'ATTACK',
                expression: { count: 1, die: 20, modifier: 4 },
                rollMode: 'NORMAL',
                chargeCost: null,
                order: 1
              }
            ],
            effects: [
              {
                id: DREAD_STRIKE_EFFECT_ID,
                order: 1,
                invocation: {
                  kind: 'ACTION',
                  triggerCode: 'MELEE_WEAPON_ATTACK',
                  activation: { code: 'ACTION', amount: 1 },
                  range: { id: testUuid(0xd511), rangeKind: 'DISTANCE', amount: 5, unit: 'FEET' },
                  targeting: { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }
                },
                paths: dreadStrikePaths(blocks)
              }
            ]
          }
    )
  }
}
