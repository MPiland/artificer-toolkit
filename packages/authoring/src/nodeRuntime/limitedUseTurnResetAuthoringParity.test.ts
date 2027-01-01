import { describe, expect, it } from 'vitest'

import {
  discoverEncounterRechargeCandidates,
  executeEncounterRechargeCandidate
} from '@artificer-toolkit/rules-runtime/encounterRechargeLifecycle'
import { featureChargeUsed } from '@artificer-toolkit/rules-runtime/encounterActorState'
import { discoverTurnLegendaryWindows } from '@artificer-toolkit/rules-runtime/encounterTurnLegendaryDiscovery'
import { stageTurnStartChargeResets } from '@artificer-toolkit/rules-runtime/encounterTurnStartChargeReset'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  createSrdRulesRuntime,
  installedSrdCreature,
  srdActorRules,
  srdCreatureActor,
  srdCreatureTarget,
  srdDefinitions,
  srdEncounterState
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { systemAuthoredDtoSchema } from '@artificer-toolkit/schema/vocabulary/system'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'
import { adultBlackDragon } from '@artificer-toolkit/source-data/srd/creatures/adult-black-dragon.js'
import { hellHound } from '@artificer-toolkit/source-data/srd/creatures/hell-hound.js'
import { wolf } from '@artificer-toolkit/source-data/srd/creatures/wolf.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { normalizeNodeRuntimeValues } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * RULES-9.T1 (D245): a use that comes back on a d6 roll, and a use that comes back at the start of
 * the turn, are resets an author picks on the Feature's uses. No rule record is named. A homebrew
 * Feature authored from those options alone passes the creature node map as written and runs through
 * the same recharge roll and start-of-turn reset the SRD creatures use.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const ACTOR_ID = '00000000-0000-4000-8000-00000000c001'
const CHARGE_ID = '00000000-0000-4000-8000-00000000c002'
const OCCURRENCE_ID = '00000000-0000-4000-8000-00000000c003'
const OTHER_ACTOR_ID = '00000000-0000-4000-8000-00000000c004'

function normalize(creature: CreatureAuthored) {
  return normalizeNodeRuntimeValues(reader, {
    mapId: 'creature',
    systemId: srdSystemRecord.id,
    values: structuredClone(creature) as unknown as Record<string, unknown>
  })
}

/** The SRD Wolf with its Bite limited to `amount` uses under the given reset. */
function wolfWithLimitedBite(
  reset: { resetKind: 'RECHARGE_ROLL'; rechargeMinimumRoll?: number } | { resetKind: 'TURN_START' },
  amount = 1
): CreatureAuthored {
  return {
    ...wolf,
    features: wolf.features?.map((feature) =>
      feature.label === 'Bite'
        ? {
            ...feature,
            charges: {
              id: CHARGE_ID,
              limitKind: 'FIXED_AMOUNT' as const,
              scalingKind: 'NONE' as const,
              ...reset,
              amount
            }
          }
        : feature
    )
  }
}

/** The creature the node map and the creature contract leave from what the author wrote. */
async function authored(creature: CreatureAuthored): Promise<CreatureAuthored> {
  const result = await normalize(creature)
  expect(result.clearedPaths).toEqual([])
  expect(getValueAtPath(result.values, ['features'])).toEqual(creature.features)
  creatureAuthoredDtoSchema.parse(result.values)
  return result.values as unknown as CreatureAuthored
}

function biteOf(creature: CreatureAuthored) {
  const bite = creature.features?.find(({ label }) => label === 'Bite')
  if (!bite) throw new Error('The Wolf must author Bite.')
  return bite
}

describe('turn resets authored on a Feature’s uses (RULES-9.T1, D245)', () => {
  it.each([
    ['Hell Hound (Recharge 5-6)', hellHound],
    ['Adult Black Dragon (Recharge 5-6 and a legendary action pool)', adultBlackDragon]
  ])('keeps the SRD %s exactly as authored, naming no recharge rule', async (_label, creature) => {
    const result = await normalize(creature)
    expect(result.clearedPaths).toEqual([])
    expect(getValueAtPath(result.values, ['features'])).toEqual(creature.features)
    expect(JSON.stringify(creature.features)).not.toMatch(/0000000000e[268a]"/)
  })

  it.each([
    { rechargeMinimumRoll: 2, restoring: [2, 3, 4, 5, 6] },
    { rechargeMinimumRoll: 6, restoring: [6] }
  ])(
    'runs a homebrew use that recharges on $rechargeMinimumRoll: spent until that roll or higher',
    async ({ rechargeMinimumRoll, restoring }) => {
      const creature = await authored(
        wolfWithLimitedBite({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll })
      )
      const bite = biteOf(creature)
      const actors = [
        srdCreatureActor({ id: ACTOR_ID, creature, featureCharges: { [bite.id]: 1 } })
      ]
      const [candidate] = await discoverEncounterRechargeCandidates({
        actorId: ACTOR_ID,
        encounterActors: actors,
        actorRules: srdActorRules(actors),
        definitions: srdDefinitions,
        characterPools: null
      })
      if (!candidate) throw new Error('The spent homebrew use must be offered a recharge roll.')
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
        // D244: the use was spent when it was activated, and only a restoring roll gives it back.
        expect(result.afterUsed).toBe(result.recharged ? 0 : 1)
        if (result.recharged) restored.push(die)
      }
      expect(restored).toEqual(restoring)
    }
  )

  it('runs a homebrew pool that comes back at the start of its owner’s turn', async () => {
    const creature = await authored(wolfWithLimitedBite({ resetKind: 'TURN_START' }, 3))
    const bite = biteOf(creature)
    const actors = [srdCreatureActor({ id: ACTOR_ID, creature, featureCharges: { [bite.id]: 2 } })]
    const plan = stageTurnStartChargeResets({
      actorId: ACTOR_ID,
      actors,
      actorRules: srdActorRules(actors),
      characterPools: null
    })
    expect(plan.resets).toMatchObject([
      {
        actorId: ACTOR_ID,
        ownerFeatureId: bite.id,
        chargeId: CHARGE_ID,
        beforeUsed: 2,
        afterUsed: 0
      }
    ])
    if (!plan.resetActor) throw new Error('The spent pool must be restored.')
    expect(featureChargeUsed(plan.resetActor, bite.id)).toBe(0)
    expect(
      await discoverEncounterRechargeCandidates({
        actorId: ACTOR_ID,
        encounterActors: actors,
        actorRules: srdActorRules(actors),
        definitions: srdDefinitions,
        characterPools: null
      })
    ).toEqual([])
  })

  it('opens a legendary action window for a pool authored in the Legendary Actions section (RULES-9.T2)', async () => {
    // The pool as an author states it: a section, uses that reset at the start of the turn, options.
    // As the installed System stores the stat block, so the Run can read its defenses.
    const owner = await authored({
      ...installedSrdCreature(adultBlackDragon),
      label: 'Homebrew Wyrm'
    })
    const pool = owner.features?.find(({ section }) => section === 'LEGENDARY_ACTION')
    if (!pool) throw new Error('The dragon must author a Legendary Actions pool.')
    expect(pool).not.toHaveProperty('ruleDefinitionIds')
    const windows = (creature: CreatureAuthored) => {
      const actors = [
        srdCreatureActor({ id: ACTOR_ID, creature }),
        srdCreatureActor({ id: OTHER_ACTOR_ID, creature: installedSrdCreature(wolf) })
      ]
      return discoverTurnLegendaryWindows({
        spells: new Map(),
        state: srdEncounterState({ actors, currentActorId: OTHER_ACTOR_ID }),
        tokenBoundActorIds: new Set(),
        occurrenceId: OCCURRENCE_ID,
        outgoingActorId: OTHER_ACTOR_ID,
        actors,
        deadCharacterIds: new Set(),
        loadTargets: async (actorIds) =>
          new Map(
            actors
              .filter((actor) => actorIds.includes(actor.id))
              .map((actor) => [actor.id, srdCreatureTarget(actor)])
          ),
        loadSystem: async () => systemAuthoredDtoSchema.parse(srdSystemRecord),
        definitions: srdDefinitions,
        createRuntime: async () => createSrdRulesRuntime()
      })
    }

    const [window] = await windows(owner)
    expect(window?.choice.ownerActorId).toBe(ACTOR_ID)
    expect(window?.choice.options.length).toBeGreaterThan(0)
    // Listed under Actions, the same Feature opens no window.
    expect(
      await windows({
        ...owner,
        features: owner.features?.map((feature) =>
          feature.id === pool.id ? { ...feature, section: 'ACTION' as const } : feature
        )
      })
    ).toEqual([])
  })

  it('clears the roll once the author picks another reset', async () => {
    const creature = wolfWithLimitedBite({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 })
    const biteIndex = creature.features?.findIndex(({ label }) => label === 'Bite') ?? -1
    const result = await normalize({
      ...creature,
      features: creature.features?.map((feature) =>
        feature.charges
          ? { ...feature, charges: { ...feature.charges, resetKind: 'LONG_REST' as const } }
          : feature
      )
    })
    expect(result.clearedPaths).toEqual([['features', biteIndex, 'charges', 'rechargeMinimumRoll']])
  })

  it('refuses a recharge roll with no roll, a roll outside 2 to 6, and a roll on another reset', () => {
    const charges = (creature: CreatureAuthored) =>
      creatureAuthoredDtoSchema.safeParse(creature).success
    expect(
      charges(wolfWithLimitedBite({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 4 }))
    ).toBe(true)
    expect(charges(wolfWithLimitedBite({ resetKind: 'RECHARGE_ROLL' }))).toBe(false)
    for (const rechargeMinimumRoll of [1, 7, 4.5])
      expect(
        charges(wolfWithLimitedBite({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll }))
      ).toBe(false)
    const onAnotherReset = wolfWithLimitedBite({ resetKind: 'TURN_START' })
    expect(
      charges({
        ...onAnotherReset,
        features: onAnotherReset.features?.map((feature) =>
          feature.charges
            ? { ...feature, charges: { ...feature.charges, rechargeMinimumRoll: 5 } }
            : feature
        )
      })
    ).toBe(false)
  })
})
