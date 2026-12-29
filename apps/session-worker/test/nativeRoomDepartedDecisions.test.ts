import { readPendingSnapshot } from '@artificer-toolkit/encounter-persistence/pendingSnapshots'
import { encounterBasicActionId } from '@artificer-toolkit/rules-runtime/encounterBasicActionCapabilityDiscovery'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  SRD_BASIC_ACTION_DEFINITIONS,
  SRD_BASIC_ACTION_IDS
} from '@artificer-toolkit/source-data/srd/basicActions.js'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { movementRoom } from './movementRoomFixture.js'

/**
 * A Character whose player leaves the Campaign stays in the Run frozen (D74), and the room plans
 * nothing for them (D81). A decision that needs them can't be answered, so the GM's void closes it,
 * and the Encounter still completes and still moves.
 */

const WOLF = testUuid(0x7d0)
const HERO = testUuid(0x7d1)
const HERO_CHARACTER = testUuid(0x7d2)
const OTHER_WOLF = testUuid(0x7d3)
const START = { x: 150, y: 150 }

afterEach(() => closeTrackedSockets())

const wolf = (id = WOLF) => srdCreatureActor({ id, creature: plainWolf })
const hero = () => ({
  ...characterActor({ id: HERO, characterId: HERO_CHARACTER }),
  disposition: 'FRIENDLY' as const
})
const bite = creatureFeature(plainWolf, 'Bite').id

type ActionRoom = Awaited<ReturnType<typeof actionRoom>>
type MovementRoom = Awaited<ReturnType<typeof movementRoom>>
type AnyRoom = ActionRoom['room'] | MovementRoom

/** The Run version and the decision it waits on, as the room stores them. */
function waiting(room: AnyRoom) {
  return runInDurableObject(roomStub(room), async (_instance, context) => {
    const store = new RoomEncounterStore(context.storage)
    const occurrence = store
      .documents('encounterRuleOccurrences')
      .find(({ state }) => state === 'PENDING')
    const snapshot = occurrence
      ? await readPendingSnapshot({ db: store.store }, occurrence)
      : undefined
    return {
      version: store.documents('encounterRuns')[0]!.version,
      status: store.documents('encounterRuns')[0]!.status,
      occurrence: occurrence && { id: occurrence.id, version: occurrence.version },
      kind: snapshot?.applicationContext.kind ?? null
    }
  })
}

function roomStub(room: AnyRoom) {
  return 'base' in room ? room.base.stub : room.stub
}

async function leave(room: AnyRoom) {
  await room.leaveCampaign()
  await vi.waitFor(
    () =>
      runInDurableObject(roomStub(room), (_instance, context) => {
        const actors = new RoomEncounterStore(context.storage).documents('encounterRunActors')
        expect(actors.some(({ stateJson }) => stateJson.includes('"frozenState":{'))).toBe(true)
      }),
    { timeout: 20_000 }
  )
  await room.readmitGm()
}

async function voidCommand(room: AnyRoom) {
  const { version, occurrence } = await waiting(room)
  if (!occurrence) throw new Error('The room waits on no decision.')
  return {
    type: 'VOID_RULE_OCCURRENCE' as const,
    encounterId: room.encounterId,
    expectedVersion: version,
    occurrenceId: occurrence.id,
    expectedOccurrenceVersion: occurrence.version
  }
}

const completeCommand = async (room: AnyRoom) => ({
  type: 'COMPLETE' as const,
  encounterId: room.encounterId,
  expectedVersion: (await waiting(room)).version
})

async function expectVoidThenComplete(
  room: AnyRoom,
  send: (command: Record<string, unknown>) => Promise<{ type: string }>
) {
  const voided = await send(await voidCommand(room))
  expect(voided.type, JSON.stringify(voided)).toBe('COMMAND_COMMITTED')
  expect((await waiting(room)).occurrence).toBeUndefined()
  const completed = await send(await completeCommand(room))
  expect(completed.type, JSON.stringify(completed)).toBe('COMMAND_COMMITTED')
  expect((await waiting(room)).status).toBe('COMPLETED')
}

const actionSend = (room: ActionRoom) => (command: Record<string, unknown>) =>
  room.send({ ...command, commandId: crypto.randomUUID() } as Parameters<ActionRoom['send']>[0])

const movementSend = (room: MovementRoom) => (command: Record<string, unknown>) => {
  const commandId = crypto.randomUUID()
  return room.send(commandId, {
    scope: 'ENCOUNTER',
    command: { ...command, commandId }
  } as Parameters<MovementRoom['send']>[1])
}

async function enterFace(room: ActionRoom, face: number) {
  const decision = await room.pendingDecision()
  if (decision.pending.kind !== 'D20_EVIDENCE')
    throw new Error(`Expected a d20 prompt, got ${decision.pending.kind}.`)
  const { requestId, rollMode } = decision.pending.request
  const answer = await room.resolve(decision, {
    kind: 'ENTER_DICE',
    requestId,
    rawFaces: rollMode === 'NORMAL' ? [face] : [face, face],
    rollMode
  })
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}

describe('a paused action that needs a Character who left the Campaign', () => {
  it('closes their Concentration save on a void, and completes', async () => {
    const room = await actionRoom({
      actors: [wolf(), hero(), wolf(OTHER_WOLF)],
      ownerFeatureId: bite,
      concentration: true,
      concentrationOwnerActorId: HERO,
      concentrationDependentActorIds: [WOLF],
      autoRoll: 'GAME_MASTER',
      rolls: [18]
    })
    await room.startAction(HERO, ['TARGET_RANGE_UNCHECKED'])
    expect((await waiting(room.room)).kind).toBe('ENCOUNTER_DAMAGE_SAVE_CHECK')

    await leave(room.room)

    await expectVoidThenComplete(room.room, actionSend(room))
  }, 60_000)

  it('closes their concealment check on a void, and completes', async () => {
    const room = await actionRoom({
      actors: [hero(), wolf()],
      characterAction: () => true
    })
    const hide = SRD_BASIC_ACTION_DEFINITIONS.find(({ id }) => id === SRD_BASIC_ACTION_IDS.HIDE)!
    const { effects } = hide.document as { effects: { id: string }[] }
    const started = await room.startAction(
      HERO,
      ['TARGET_RANGE_UNCHECKED'],
      null,
      null,
      encounterBasicActionId(HERO, hide.id, effects[0]!.id),
      HERO
    )
    expect(started.answer.type, JSON.stringify(started.answer)).toBe('COMMAND_COMMITTED')
    expect((await waiting(room.room)).kind).toBe('ENCOUNTER_CONCEALMENT_CHECK')

    await leave(room.room)

    await expectVoidThenComplete(room.room, actionSend(room))
  }, 60_000)

  it('already let the GM void an attack at them', async () => {
    const room = await actionRoom({ actors: [wolf(), hero()], ownerFeatureId: bite })
    await room.startAction(HERO, ['TARGET_RANGE_UNCHECKED'])
    await enterFace(room, 19)

    await leave(room.room)

    await expectVoidThenComplete(room.room, actionSend(room))
  }, 60_000)
})

/** A Wolf and a Character 0 feet apart; the mover walks away and provokes the other. */
async function provoked(mover: 'WOLF' | 'CHARACTER') {
  const room = await movementRoom({
    actors: [wolf(), hero()],
    moverActorId: mover === 'WOLF' ? WOLF : HERO,
    positions: { [WOLF]: START, [HERO]: START },
    playerControlledActorIds: [HERO],
    spatialEffects: [],
    fallbackRoll: 0
  })
  const moved = await room.move([START, { x: 600, y: 150 }])
  expect(moved.type, JSON.stringify(moved)).toBe('COMMAND_COMMITTED')
  expect((await waiting(room)).kind).toBe('ENCOUNTER_MOVEMENT_REACTION')
  return room
}

describe('a move that waits on a reaction when a Character leaves the Campaign', () => {
  it.each(['CHARACTER', 'WOLF'] as const)(
    'closes on a void, and completes, when the %s is moving',
    async (mover) => {
      const room = await provoked(mover)

      await leave(room)

      await expectVoidThenComplete(room, movementSend(room))
    },
    60_000
  )

  it('keeps moving creatures once a Character has left', async () => {
    const room = await movementRoom({
      actors: [wolf(), hero()],
      moverActorId: WOLF,
      positions: { [WOLF]: START, [HERO]: { x: 900, y: 900 } },
      playerControlledActorIds: [HERO],
      spatialEffects: [],
      fallbackRoll: 0
    })

    await leave(room)

    const moved = await room.move([START, { x: 300, y: 150 }])
    expect(moved.type, JSON.stringify(moved)).toBe('COMMAND_COMMITTED')
  }, 60_000)
})
