import { runInDurableObject } from 'cloudflare:test'
import { readRunState } from '@artificer-toolkit/encounter-persistence/documents'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { monk } from '@artificer-toolkit/source-data/srd/classes/monk.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import { createCharacterResourceOwnerKey } from '@artificer-toolkit/shared/character'
import type { ClassAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets, connectPlayer } from './liveRoomFixture.js'
import { readRoomHistory, readRoomRollCards } from './roomHistoryReads.js'

/**
 * RULES-9.T9: a Character's limited uses that come back on its turn, through the public
 * ADVANCE_TURN command of the real local room, read back from the Character's own Sheet usage.
 */

const ACTOR_ID = testUuid(0x39a0)
const CHARACTER_ID = testUuid(0x39a1)
const WOLF_ID = testUuid(0x39a2)
const SPENT = 3

afterEach(closeTrackedSockets)

type TurnReset =
  | { resetKind: 'RECHARGE_ROLL'; rechargeMinimumRoll: number }
  | { resetKind: 'TURN_START' }

const classResources = (characterClass: ClassAuthored) => {
  if (!characterClass.resources) throw new Error('The fixture Class needs a resource.')
  return characterClass.resources
}
const resourceGrantId = `resource:${monk.id}:${classResources(monk).id}`
/** The class resource's pool, which is also its id on the Sheet. */
const CLASS_POOL_ID = createCharacterResourceOwnerKey({ kind: 'AUTHORED_GRANT', resourceGrantId })

/** A homebrew class feature with one use that recharges on a d6 of 5 or 6. */
const stoneSkin: ClassFeature = {
  id: testUuid(0x39a3),
  label: 'Stone Skin',
  description: 'Hardens the skin once, and may recharge at the start of each turn.',
  availableAtLevel: 1,
  order: 0,
  attributes: ['LIMITED_USE'],
  charges: {
    id: testUuid(0x39a4),
    limitKind: 'FIXED_AMOUNT',
    scalingKind: 'NONE',
    resetKind: 'RECHARGE_ROLL',
    rechargeMinimumRoll: 5,
    amount: 1
  }
}

/**
 * A Wolf on its turn before a level 20 Character whose class resource comes back under `reset`,
 * with `SPENT` of it used. Every die the room rolls shows `die`; with `asks`, nobody's dice roll
 * themselves, so each roll waits to be answered. `classFeatures` are further features of its class.
 */
function room(
  reset: TurnReset,
  die: number,
  automationMode?: 'MANUAL',
  asks = false,
  classFeatures: readonly ClassFeature[] = []
) {
  const resources = classResources(monk)
  return actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf }),
      {
        ...characterActor({ id: ACTOR_ID, characterId: CHARACTER_ID }),
        snapshot: { kind: 'CHARACTER', id: CHARACTER_ID, systemId: srdSystemRecord.id }
      }
    ],
    characterPlay: {
      characterClass: {
        ...monk,
        resources: { ...resources, charges: { ...resources.charges, ...reset } }
      },
      classLevel: 20,
      resourceUsage: [{ owner: { kind: 'AUTHORED_GRANT', resourceGrantId }, used: SPENT }]
    },
    ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
    ...(asks ? {} : { autoRoll: 'EVERYONE' as const }),
    ...(classFeatures.length > 0 ? { characterClassFeatures: classFeatures } : {}),
    fallbackRoll: die - 1,
    ...(automationMode ? { automationMode } : {})
  })
}

type Room = Awaited<ReturnType<typeof room>>

function characterPlay(acting: Room) {
  return runInDurableObject(acting.room.base.stub, (_instance, context) => {
    const play = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((row) => row.characterId === CHARACTER_ID)
    if (!play) throw new Error('Missing room Character play state.')
    return { streamVersion: play.streamVersion, state: readCharacterPlay(play) }
  })
}

/** What the Character's Sheet holds as spent from its class resource. */
async function used(acting: Room) {
  const usage = (await characterPlay(acting)).state.resourceUsage.find(
    ({ owner }) => owner.kind === 'AUTHORED_GRANT' && owner.resourceGrantId === resourceGrantId
  )
  return usage?.used ?? 0
}

/** A use spent or restored by hand on the Character's Sheet, outside the Encounter's commands. */
async function onSheet(
  acting: Room,
  command:
    | { type: 'USE_RESOURCE'; resourceGrantId: string; amount: number }
    | { type: 'RESTORE_RESOURCE'; resourceGrantId: string; all: true }
) {
  const commandId = crypto.randomUUID()
  const answer = await acting.room.send(commandId, {
    scope: 'CHARACTER_SHEET',
    characterId: CHARACTER_ID,
    encounterId: acting.room.encounterId,
    command: {
      ...command,
      commandId,
      expectedVersion: (await characterPlay(acting)).streamVersion
    }
  })
  if (answer.type !== 'COMMAND_COMMITTED') throw new Error(JSON.stringify(answer))
}

/** Ends the Wolf's turn; the request of the recharge d6 the room then asks for at the Character's turn. */
async function askedRecharge(acting: Room) {
  const answer = await acting.send({
    type: 'ADVANCE_TURN',
    encounterId: acting.room.encounterId,
    commandId: crypto.randomUUID(),
    expectedVersion: await acting.version()
  })
  if (
    answer.type !== 'COMMAND_COMMITTED' ||
    answer.delta?.scope !== 'ENCOUNTER' ||
    !('occurrence' in answer.delta.result)
  )
    throw new Error(JSON.stringify(answer))
  const decision = answer.delta.result.occurrence?.pending
  if (decision?.kind !== 'RECHARGE_EVIDENCE')
    throw new Error('Expected the Character’s recharge roll to wait.')
  return decision.request.requestId
}

/** Enters `die` for the waiting recharge d6. The answer must commit, which ends the turn change. */
async function answerRecharge(acting: Room, requestId: string, die: number) {
  const waiting = (await readRoomHistory(acting.room.base.stub)).occurrences.find(
    ({ state }) => state === 'PENDING'
  )
  if (!waiting) throw new Error('No recharge roll waits.')
  const answer = await acting.send({
    type: 'RESOLVE_RULE_OCCURRENCE',
    encounterId: acting.room.encounterId,
    commandId: crypto.randomUUID(),
    expectedVersion: await acting.version(),
    correlationId: null,
    occurrenceId: waiting.id,
    expectedOccurrenceVersion: waiting.version,
    resolution: { kind: 'ENTER_INTEGER', requestId, value: die }
  })
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  const history = await readRoomHistory(acting.room.base.stub)
  expect(history.occurrences.filter(({ state }) => state === 'PENDING')).toEqual([])
  const [run] = history.runs
  if (!run) throw new Error('The room holds no Run.')
  expect(readRunState(run).currentActorId).toBe(ACTOR_ID)
}

describe('a Character’s uses that come back on its turn (RULES-9.T9)', () => {
  it('refills start-of-turn uses when the Character’s turn starts, and not before', async () => {
    const acting = await room({ resetKind: 'TURN_START' }, 1)
    expect(await used(acting)).toBe(SPENT)

    await acting.advanceTurn()

    expect(await used(acting)).toBe(0)
  })

  it('restores recharge-roll uses when the d6 reaches the roll the author set', async () => {
    const acting = await room({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 }, 5)

    await acting.advanceTurn()

    expect(await used(acting)).toBe(0)
  })

  it('leaves recharge-roll uses spent when the d6 falls short', async () => {
    const acting = await room({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 }, 4)

    await acting.advanceTurn()

    expect(await used(acting)).toBe(SPENT)
  })

  it('names the recharge card after the pool that recharges', async () => {
    const acting = await room({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 }, 5)

    await acting.advanceTurn()

    expect(
      (await readRoomRollCards(acting.room.base.stub))
        .filter(({ roll }) => roll.source.kind === 'RECHARGE')
        .map(({ roll }) => roll.source.label)
    ).toEqual([`${classResources(monk).label} recharge`])
  })

  it.each([
    [{ resetKind: 'TURN_START' }],
    [{ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 2 }]
  ] as const)('leaves %o uses to be restored by hand in a manual Encounter', async (reset) => {
    const acting = await room(reset, 6, 'MANUAL')

    await acting.advanceTurn()

    expect(await used(acting)).toBe(SPENT)
  })
})

describe('a Character’s Sheet changed while its turn start waits on a roll (RULES-9.T9)', () => {
  const recharge = { resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 } as const

  it('completes the turn when the pool was restored by hand before the d6 was answered', async () => {
    const acting = await room(recharge, 1, undefined, true)
    const requestId = await askedRecharge(acting)

    await onSheet(acting, { type: 'RESTORE_RESOURCE', resourceGrantId: CLASS_POOL_ID, all: true })
    expect(await used(acting)).toBe(0)
    await answerRecharge(acting, requestId, 6)

    expect(await used(acting)).toBe(0)
  })

  it.each([
    ['refills the pool from what is spent now when the d6 succeeds', 6, 0],
    ['leaves what is spent now when the d6 falls short', 4, SPENT + 1]
  ] as const)('%s after the player spent more before answering', async (_label, die, usedAfter) => {
    const acting = await room(recharge, 1, undefined, true)
    const requestId = await askedRecharge(acting)

    await onSheet(acting, { type: 'USE_RESOURCE', resourceGrantId: CLASS_POOL_ID, amount: 1 })
    await answerRecharge(acting, requestId, die)

    expect(await used(acting)).toBe(usedAfter)
  })

  it('refills start-of-turn uses from what is spent when the turn commits, and names the roll after its feature', async () => {
    // The class pool comes back at the start of the turn; the feature's one use recharges on a d6.
    const acting = await room({ resetKind: 'TURN_START' }, 1, undefined, true, [stoneSkin])
    const player = await connectPlayer(acting.room.base)
    player.socket.send(
      JSON.stringify({ type: 'SUBSCRIBE_CHARACTER_SHEET', characterId: CHARACTER_ID })
    )
    const featurePool = await vi.waitFor(() => {
      const pool = player.messages
        .flatMap((message) =>
          message.type === 'CHARACTER_SHEET' ? message.sheet.resources.items : []
        )
        .find(({ label }) => label === stoneSkin.label)
      if (!pool) throw new Error('The Sheet does not list the feature’s pool yet.')
      return pool
    })
    await onSheet(acting, { type: 'USE_RESOURCE', resourceGrantId: featurePool.id, amount: 1 })

    // The turn start stages the class pool's refill, then waits on the feature's d6.
    const requestId = await askedRecharge(acting)
    expect(await used(acting)).toBe(SPENT)
    await onSheet(acting, { type: 'USE_RESOURCE', resourceGrantId: CLASS_POOL_ID, amount: 1 })
    await answerRecharge(acting, requestId, 4)

    expect(await used(acting)).toBe(0)
    expect(
      (await readRoomRollCards(acting.room.base.stub))
        .filter(({ roll }) => roll.source.kind === 'RECHARGE')
        .map(({ roll }) => roll.source.label)
    ).toEqual([`${stoneSkin.label} recharge`])
  })
})
