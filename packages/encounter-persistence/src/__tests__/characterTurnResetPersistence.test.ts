import { deriveEncounterCharacterMechanicsEventCommandId } from '@artificer-toolkit/rules-runtime/encounterCharacterMechanicsBatch'
import type { EncounterMechanicsBatchInput } from '@artificer-toolkit/rules-runtime/encounterMechanicsBatchPlan'
import { refreshIncomingTurnActors } from '@artificer-toolkit/rules-runtime/encounterTurnLegendaryAction'
import { prepareEncounterTurnRecharge } from '@artificer-toolkit/rules-runtime/encounterTurnRecharge'
import {
  prepareFixtureSheet,
  readyFighterFixture
} from '@artificer-toolkit/rules-runtime/testing/characterContextFixtures'
import {
  characterActor,
  createSrdRulesRuntime,
  srdDefinitions,
  srdEncounterState
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  turnCoordinatorRootDtoSchema,
  type TurnCoordinatorRootDto
} from '@artificer-toolkit/schema/shared/ruleExecutionTurnPending'
import { toCharacterResourceOwnerKey } from '@artificer-toolkit/shared/character'
import { describe, expect, it } from 'vitest'

import { persistEncounterCharacterTurnResets } from '../characterTurnResetPersistence.js'
import { createMemoryEncounterStore } from '../memoryEncounterStore.js'
import type { EncounterCharacterWriteTransaction } from '../ports.js'
import type { EncounterDocument } from '../store.js'

/**
 * RULES-9.T9: the commit writes a Character's turn resets to the Character, from the plan the real
 * turn stages made over the pools its Sheet holds.
 */

const ACTOR_ID = '00000000-0000-4000-8000-0000000f1001'
const ROOT_COMMAND = '00000000-0000-4000-8000-0000000f1002'
const OCCURRENCE = '00000000-0000-4000-8000-0000000f1003'
const USER_ID = '00000000-0000-4000-8000-0000000f1004'
const OCCURRED_AT = '2026-12-31T00:00:00.000Z'

type TurnReset = NonNullable<Parameters<typeof readyFighterFixture>[0]>['resourceReset']

/** The fixture Fighter's pools, its class pool of two uses resetting under `reset` with `used` spent. */
async function fighterPools(reset: TurnReset, used: number) {
  const fixture = readyFighterFixture({ resourceReset: reset })
  const { documents } = fixture
  const fresh = await prepareFixtureSheet({ character: fixture.character, documents })
  const [resource] = fresh.sheet.resources.items
  if (!resource) throw new Error('The Fighter must show its class pool.')
  const prepared = await prepareFixtureSheet({
    character: fixture.character,
    documents,
    resourceUsage: [{ owner: toCharacterResourceOwnerKey(resource.owner), used }]
  })
  return { characterId: fixture.character.id, resources: prepared.ruleEvaluation.output.resources }
}

/** The turn root as the real start-of-turn stages leave it for the entering Character. */
async function plannedTurn(reset: TurnReset, rawDie: number) {
  const planned = await fighterPools(reset, 2)
  const actors = [characterActor({ id: ACTOR_ID, characterId: planned.characterId })]
  const state = srdEncounterState({ actors, currentActorId: ACTOR_ID })
  const readCharacterPools = async () => planned.resources
  const refreshed = await refreshIncomingTurnActors({
    state,
    root: turnCoordinatorRootDtoSchema.parse({
      rootCommandId: ROOT_COMMAND,
      commandFingerprint: 'c'.repeat(64),
      commandType: 'ADVANCE_TURN',
      initiatorUserId: USER_ID,
      requestedByUserId: USER_ID,
      correlationId: null,
      expectedEncounterVersion: state.version,
      proposedTerminalTransition: { status: 'ACTIVE', round: 2, currentActorId: ACTOR_ID }
    }),
    actors,
    definitions: srdDefinitions,
    readCharacterPools
  })
  const recharge = await prepareEncounterTurnRecharge({
    state,
    root: refreshed.root,
    occurrenceId: OCCURRENCE,
    actors: refreshed.actors,
    autoRoll: true,
    definitions: srdDefinitions,
    readCharacterPools,
    createRuntime: async () => createSrdRulesRuntime(),
    rollD6: () => rawDie
  })
  if (recharge.kind !== 'COMPLETE') throw new Error('An auto-rolled recharge must complete.')
  const root: TurnCoordinatorRootDto = recharge.plan
    ? { ...refreshed.root, completedRechargePlan: recharge.plan }
    : refreshed.root
  return { ...planned, state, actors: refreshed.actors, root }
}

function commit(
  turn: Awaited<ReturnType<typeof plannedTurn>>,
  live: Awaited<ReturnType<typeof fighterPools>>['resources'] = turn.resources
) {
  const batches: Omit<EncounterMechanicsBatchInput, 'expectedCharacterStreamVersion'>[] = []
  const play = {
    _id: 'play',
    _creationTime: 1,
    characterId: turn.characterId,
    maximumHitPoints: 11,
    state: { hitpoints: {} }
  }
  const memory = createMemoryEncounterStore()
  memory.load(
    'characterPlayStates',
    [play] as unknown as EncounterDocument<'characterPlayStates'>[],
    { validate: false }
  )
  const ctx = {
    db: memory.store,
    ports: {
      readCharacterRow: async (characterId: string) =>
        characterId === turn.characterId ? { play } : null
    }
  } as unknown as EncounterCharacterWriteTransaction
  return {
    batches,
    settle: () =>
      persistEncounterCharacterTurnResets(
        ctx,
        {
          state: turn.state,
          campaign: {} as EncounterDocument<'campaigns'>,
          actors: turn.actors,
          root: turn.root,
          occurrenceId: OCCURRENCE,
          occurredAt: OCCURRED_AT
        },
        {
          readCharacterRules: async () => ({ output: { resources: live } }),
          applyMechanics: async (batch) => {
            batches.push(batch)
            return {} as never
          }
        }
      )
  }
}

describe('persistEncounterCharacterTurnResets', () => {
  it.each([
    ['a pool that comes back at the start of the turn', { resetKind: 'TURN_START' }, 1],
    [
      'a pool whose recharge roll succeeded',
      { resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 },
      5
    ]
  ] as const)(
    'restores %s, one batch under a replay-stable command id',
    async (_label, reset, die) => {
      const turn = await plannedTurn(reset, die)
      const [pool] = turn.resources
      if (!pool) throw new Error('The Fighter must hold its class pool.')
      const run = commit(turn)
      await run.settle()
      await run.settle()
      expect(run.batches).toHaveLength(2)
      expect(run.batches[0]).toEqual(run.batches[1])
      expect(run.batches[0]).toMatchObject({
        encounterId: turn.state.id,
        targetActorId: ACTOR_ID,
        applications: [],
        forceVersionAdvance: false,
        characterResourceRestores: [
          {
            poolId: pool.poolId,
            chargeId: pool.chargeId,
            beforeUsed: 2,
            afterUsed: 0,
            beforeRemaining: 0,
            afterRemaining: 2
          }
        ],
        commandId: deriveEncounterCharacterMechanicsEventCommandId({
          occurrenceId: OCCURRENCE,
          sourceCommandId: ROOT_COMMAND,
          phase: 'TURN_RESET',
          ordinal: 0,
          targetCharacterId: turn.characterId
        })
      })
    }
  )

  it('writes nothing when the recharge roll fell short', async () => {
    const run = commit(await plannedTurn({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 }, 4))
    await run.settle()
    expect(run.batches).toEqual([])
  })

  it('refuses a plan the Character’s pool has moved past', async () => {
    const turn = await plannedTurn({ resetKind: 'TURN_START' }, 1)
    const moved = turn.resources.map((pool) => ({ ...pool, rawUsed: 1 }))
    await expect(commit(turn, moved).settle()).rejects.toThrow(
      'Live Session Character turn reset pool is stale.'
    )
  })
})
