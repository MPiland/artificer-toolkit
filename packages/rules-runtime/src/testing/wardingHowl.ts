import type { EffectAuthored } from '@artificer-toolkit/shared/authored'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { SRD_DAMAGE_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { SRD, srdByLabel } from './dnd5eSrdCharacter.js'
import { srdCondition, testUuid } from './dnd5eSrdEncounter.js'

/** One result block of a Warding Howl: what it applies on use, and for how long. */
export type WardingHowlBlock = {
  /** SRD condition labels ("Invisible"). */
  conditions?: readonly string[]
  /** One APPLY_GRANT outcome each: Resistance to the damage type of that SRD code ("FIRE"). */
  resistances?: readonly string[]
  /** Hit points the block restores: at once, or with `healsEachTurn` at that boundary of each of the target's turns. */
  heal?: number
  healsEachTurn?: 'START_OF_TURN' | 'END_OF_TURN'
  /** How long the block's conditions and grants last; they stay until removed when omitted. */
  duration?: { durationKind: 'ROUND' | 'MINUTE'; amount: number }
  /** Whose turns count the duration, and at which boundary; the holder's end of turn when omitted. */
  turnAnchor?: { actor: 'TARGET' | 'SOURCE'; boundary: 'START_OF_TURN' | 'END_OF_TURN' }
  /** How the block groups its outcomes; one result when omitted. */
  resultKind?: 'SINGLE' | 'SEQUENCE'
}

export const WARDING_HOWL_LABEL = 'Warding Howl'

function damageTypeId(code: string) {
  const type = SRD_DAMAGE_TYPES.find((candidate) => candidate.code === code)
  if (!type) throw new Error(`The SRD ${code} damage type is missing.`)
  return type.id
}

function howlBlock(block: WardingHowlBlock, index: number) {
  const seed = 0xe600 + index * 0x20
  const { conditions = [], resistances = [] } = block
  return {
    id: testUuid(seed),
    order: index + 1,
    resultKind: block.resultKind ?? ('SINGLE' as const),
    ...(block.duration && { duration: { id: testUuid(seed + 1), ...block.duration } }),
    ...((block.turnAnchor || block.healsEachTurn) && {
      lifecycle: {
        ...(block.turnAnchor && { turnAnchor: block.turnAnchor }),
        ...(block.healsEachTurn && { recurringKind: block.healsEachTurn })
      }
    }),
    outcomes: [
      ...(block.heal === undefined
        ? []
        : [
            {
              id: testUuid(seed + 2),
              effectKind: 'HEAL' as const,
              valueKind: 'FIXED' as const,
              scalingKind: 'NONE' as const,
              amount: block.heal
            }
          ]),
      ...conditions.map((label, conditionIndex) => ({
        id: testUuid(seed + 3 + conditionIndex),
        effectKind: 'CONDITION' as const,
        conditionId: srdCondition(label)
      })),
      ...resistances.map((code, grantIndex) => ({
        id: testUuid(seed + 0x10 + grantIndex * 2),
        effectKind: 'APPLY_GRANT' as const,
        grants: {
          modifiers: [
            {
              id: testUuid(seed + 0x11 + grantIndex * 2),
              grantKind: 'MODIFIER_GRANT' as const,
              valueDomainCode: 'DAMAGE_RESISTANCE' as const,
              domain: {},
              modifierKind: 'ADD_OPTION' as const,
              scope: 'GLOBAL' as const,
              selectionKind: 'GRANTED' as const,
              payload: { damageTypeIds: [damageTypeId(code)] },
              order: 1
            }
          ]
        }
      }))
    ]
  }
}

/**
 * A homebrew ability written from core options alone: an action that rolls no attack and asks for no
 * save, and applies each of `blocks` on use to its user (`SELF`) or to one creature within 30 feet
 * (`ANOTHER`).
 */
export function wardingHowlEffect(
  blocks: readonly WardingHowlBlock[],
  target: 'SELF' | 'ANOTHER'
): EffectAuthored {
  return {
    id: testUuid(0xe510),
    order: 1,
    invocation: {
      kind: 'ACTION',
      triggerCode: 'ACTIVATED',
      activation: { code: 'ACTION', amount: 1 },
      ...(target === 'SELF'
        ? {
            range: { id: testUuid(0xe511), rangeKind: 'SELF' },
            targeting: { selectionKind: 'SELF' }
          }
        : {
            range: { id: testUuid(0xe511), rangeKind: 'DISTANCE', amount: 30, unit: 'FEET' },
            targeting: { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }
          })
    },
    paths: [
      {
        id: testUuid(0xe512),
        order: 1,
        pathCode: 'ON_USE',
        groupType: 'SINGLE',
        originKind: 'SOURCE',
        selectionKind: 'FIXED',
        results: blocks.map(howlBlock)
      }
    ]
  }
}

/** The Warding Howl as a feature of a homebrew Wolf, with the rest of the SRD stat block. */
export function howlingWolf(
  blocks: readonly WardingHowlBlock[],
  target: 'SELF' | 'ANOTHER'
): CreatureAuthored {
  const wolf = srdByLabel(SRD.creatures, 'Wolf')
  return {
    ...wolf,
    features: [
      ...(wolf.features ?? []),
      {
        id: testUuid(0xe500),
        label: WARDING_HOWL_LABEL,
        description: 'The wolf howls, and the howl wards the creature it is meant for.',
        effects: [wardingHowlEffect(blocks, target)],
        order: 4
      }
    ]
  }
}
