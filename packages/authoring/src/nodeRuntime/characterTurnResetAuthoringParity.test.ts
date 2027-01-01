import { describe, expect, it } from 'vitest'

import { resourceOwner } from '@artificer-toolkit/rules-runtime/character/characterNativeActionResources'
import {
  discoverEncounterRechargeCandidates,
  executeEncounterRechargeCandidate
} from '@artificer-toolkit/rules-runtime/encounterRechargeLifecycle'
import { stageTurnStartChargeResets } from '@artificer-toolkit/rules-runtime/encounterTurnStartChargeReset'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  evaluateSrdCharacter,
  type SrdCharacterInput
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import {
  characterActor,
  createSrdRulesRuntime,
  SRD_SYSTEM_ID,
  srdActorRules,
  srdDefinitions
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import type { ClassAuthored, EquipmentAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'
import { paladin } from '@artificer-toolkit/source-data/srd/classes/paladin.js'
import { warlock } from '@artificer-toolkit/source-data/srd/classes/warlock.js'
import { healersKit } from '@artificer-toolkit/source-data/srd/equipment/healers-kit.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * RULES-9.T9 (D245): the recharge roll and the start-of-turn reset are choices on a limited use,
 * wherever a Character gets one. A homebrew class feature, feature option and item authored with
 * either reset pass their node maps as written, and the Character's pool runs through the same
 * recharge roll and start-of-turn reset a Creature's Feature does.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const ACTOR_ID = '00000000-0000-4000-8000-00000000d001'
const CHARGE_ID = '00000000-0000-4000-8000-00000000d002'
const FEATURE_ID = '00000000-0000-4000-8000-00000000d003'
const ITEM_ID = '00000000-0000-4000-8000-00000000d004'
const OCCURRENCE_ID = '00000000-0000-4000-8000-00000000d005'
const CHARACTER_ID = '00000000-0000-4000-8000-00000000d006'
const TIMESTAMP = '2026-12-31T00:00:00.000Z'

type TurnReset =
  | { resetKind: 'RECHARGE_ROLL'; rechargeMinimumRoll: number }
  | { resetKind: 'TURN_START' }

function charges(reset: TurnReset) {
  return {
    id: CHARGE_ID,
    limitKind: 'FIXED_AMOUNT' as const,
    scalingKind: 'NONE' as const,
    amount: 2,
    ...reset
  }
}

/** `source` with each use of its own charge naming the homebrew charge instead. */
function withChargeId<T>(source: T, chargeId: string): T {
  return JSON.parse(JSON.stringify(source).replaceAll(chargeId, CHARGE_ID)) as T
}

/** What the node map and nothing else leaves of `values`, which must be all of it. */
async function authored<T extends ClassAuthored | EquipmentAuthored>(
  mapId: 'class' | 'equipment',
  values: T,
  kept: 'features' | 'charges'
): Promise<T> {
  const result = await normalizeNodeRuntimeValues(reader, {
    mapId,
    systemId: srdSystemRecord.id,
    values: structuredClone(values) as unknown as Record<string, unknown>
  })
  expect(result.clearedPaths).toEqual([])
  expect(getValueAtPath(result.values, [kept])).toEqual(values[kept as keyof T])
  return result.values as unknown as T
}

const classTiming = (classId: string) => ({
  source: { kind: 'CLASS' as const, classId, classLevel: 1 },
  timing: { kind: 'CLASS_LEVEL' as const, classId, classLevel: 1 }
})

/** A homebrew Paladin feature with two uses under `reset`, acquired at level 1. */
async function featureSource(reset: TurnReset): Promise<SrdCharacterInput> {
  const record = await authored(
    'class',
    {
      ...paladin,
      features: paladin.features?.map((feature) =>
        feature.label === 'Divine Sense' && feature.charges
          ? {
              ...withChargeId(feature, feature.charges.id),
              id: FEATURE_ID,
              charges: charges(reset)
            }
          : feature
      )
    },
    'features'
  )
  const homebrew = record.features?.find(({ id }) => id === FEATURE_ID)
  if (!homebrew) throw new Error('The homebrew feature must stay authored.')
  return {
    classes: [{ label: 'Paladin', level: 1 }],
    extraFeatures: [homebrew],
    features: [
      { acquisitionId: 'acquired:homebrew', featureId: FEATURE_ID, ...classTiming(paladin.id) }
    ]
  }
}

/** A homebrew Warlock feature whose chosen option has two uses under `reset`. */
async function optionSource(reset: TurnReset): Promise<SrdCharacterInput> {
  const record = await authored(
    'class',
    {
      ...warlock,
      features: warlock.features?.map((feature) =>
        feature.label === 'Eldritch Invocations'
          ? {
              ...feature,
              id: FEATURE_ID,
              options: feature.options?.map((option) =>
                option.label === "Devil's Sight" ? { ...option, charges: charges(reset) } : option
              )
            }
          : feature
      )
    },
    'features'
  )
  const homebrew = record.features?.find(({ id }) => id === FEATURE_ID)
  const option = homebrew?.options?.find(({ label }) => label === "Devil's Sight")
  if (!homebrew || !option) throw new Error('The homebrew option must stay authored.')
  return {
    classes: [{ label: 'Warlock', level: 2 }],
    extraFeatures: [homebrew],
    features: [
      {
        acquisitionId: 'acquired:homebrew',
        featureId: FEATURE_ID,
        ...classTiming(warlock.id),
        selections: [{ selectionKey: 'options', values: [{ kind: 'IDS', ids: [option.id] }] }]
      }
    ]
  }
}

/** A homebrew item with two uses under `reset`, carried by a Fighter. */
async function itemSource(reset: TurnReset): Promise<SrdCharacterInput> {
  const item = await authored(
    'equipment',
    {
      ...withChargeId(healersKit, healersKit.charges!.id),
      id: ITEM_ID,
      label: 'Homebrew Kit',
      charges: charges(reset)
    },
    'charges'
  )
  return {
    classes: [{ label: 'Fighter', level: 1 }],
    extraEquipment: [item],
    items: [{ label: 'Homebrew Kit' }]
  }
}

/** The Character's pool for the homebrew charge, with `used` of its two uses spent. */
function pools(source: SrdCharacterInput, used: number) {
  const find = (resources: ReturnType<typeof evaluateSrdCharacter>['output']['resources']) => {
    const pool = resources.find(({ chargeId }) => chargeId === CHARGE_ID)
    if (!pool) throw new Error('The homebrew uses must be one of the Character’s pools.')
    return pool
  }
  const fresh = find(evaluateSrdCharacter({ ...source, resourceUsage: [] }).output.resources)
  const { resources } = evaluateSrdCharacter({
    ...source,
    resourceUsage: [
      {
        id: '00000000-0000-4000-8000-00000000d007',
        characterId: CHARACTER_ID,
        owner: resourceOwner(fresh),
        used,
        createdBy: CHARACTER_ID,
        updatedBy: CHARACTER_ID,
        createdAt: TIMESTAMP,
        updatedAt: TIMESTAMP
      }
    ]
  }).output
  return { resources, pool: find(resources) }
}

const actors = [characterActor({ id: ACTOR_ID, characterId: CHARACTER_ID })]

describe.each([
  ['class feature', featureSource],
  ['feature option', optionSource],
  ['item', itemSource]
] as const)('turn resets authored on a Character’s %s (RULES-9.T9, D245)', (_label, source) => {
  it('recharges the spent uses on the roll the author set, and no lower', async () => {
    const { resources, pool } = pools(
      await source({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 4 }),
      2
    )
    expect(pool).toMatchObject({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 4, rawUsed: 2 })
    const [candidate] = await discoverEncounterRechargeCandidates({
      actorId: ACTOR_ID,
      encounterActors: actors,
      actorRules: srdActorRules(actors),
      characterPools: { gameSystemId: SRD_SYSTEM_ID, resources, label: () => 'Homebrew uses' },
      definitions: srdDefinitions
    })
    if (!candidate) throw new Error('The spent homebrew uses must be offered a recharge roll.')
    expect(candidate).toMatchObject({ actorId: ACTOR_ID, poolId: pool.poolId, beforeUsed: 2 })
    const restored = []
    for (const die of [1, 2, 3, 4, 5, 6]) {
      const result = await executeEncounterRechargeCandidate({
        candidate,
        mode: 'AUTO_ROLL',
        rollD6: () => die,
        occurrenceId: OCCURRENCE_ID,
        definitions: srdDefinitions,
        runtime: createSrdRulesRuntime()
      })
      if (result?.kind !== 'COMPLETE') throw new Error('An auto-rolled recharge must complete.')
      expect(result.afterUsed).toBe(result.recharged ? 0 : 2)
      if (result.recharged) restored.push(die)
    }
    expect(restored).toEqual([4, 5, 6])
  })

  it('refills the spent uses at the start of the Character’s turn', async () => {
    const { resources, pool } = pools(await source({ resetKind: 'TURN_START' }), 1)
    expect(pool).toMatchObject({ resetKind: 'TURN_START', rawUsed: 1 })
    const characterPools = { gameSystemId: SRD_SYSTEM_ID, resources, label: () => 'Homebrew uses' }
    expect(
      stageTurnStartChargeResets({
        actorId: ACTOR_ID,
        actors,
        actorRules: srdActorRules(actors),
        characterPools
      })
    ).toEqual({
      resets: [
        {
          ordinal: 0,
          actorId: ACTOR_ID,
          poolId: pool.poolId,
          chargeId: CHARGE_ID,
          beforeUsed: 1,
          afterUsed: 0
        }
      ],
      resetActor: null
    })
    expect(
      await discoverEncounterRechargeCandidates({
        actorId: ACTOR_ID,
        encounterActors: actors,
        actorRules: srdActorRules(actors),
        characterPools,
        definitions: srdDefinitions
      })
    ).toEqual([])
  })
})
