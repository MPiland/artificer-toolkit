import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  dreadMace,
  dreadWolf,
  FRIGHTENED_FOR_A_MINUTE
} from '@artificer-toolkit/rules-runtime/testing/dreadStrike'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { vitalsOf } from './areaRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-5.1: a hit deals its damage and applies a condition for a set time, for a Character's
 * attack and a Creature's. Both strikes are homebrew made only from core options: the hit deals
 * psychic damage and frightens for 1 minute, which ends after the holder's tenth turn.
 */

const CHARACTER_ACTOR_ID = testUuid(0xd520)
const CHARACTER_ID = testUuid(0xd521)
const WOLF_ID = testUuid(0xd522)
const FRIGHTENED = srdSystemRecord.conditionTypes.find(({ code }) => code === 'FRIGHTENED')!.id
const mace = dreadMace([FRIGHTENED_FOR_A_MINUTE])
const dreadWolfRecord = dreadWolf([FRIGHTENED_FOR_A_MINUTE])
const biter = srdCreatureActor({ id: WOLF_ID, creature: dreadWolfRecord })
/** Zero-based faces: a natural 19 hits either target and a natural 2 misses it. */
const [HIT, MISS] = [18, 1]

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** The Character (acting first) stands beside the Wolf; every attack rolls `attackRoll`. */
function strikeRoom(attackRoll: number, wolf: ReturnType<typeof srdCreatureActor>) {
  return actionRoom({
    autoRoll: 'BOTH',
    rolls: [attackRoll, attackRoll],
    actors: [
      {
        ...characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID }),
        // Initiative reads the Character's frozen identity, which a turn change checks.
        snapshot: { kind: 'CHARACTER', id: CHARACTER_ID, systemId: srdSystemRecord.id }
      },
      wolf
    ],
    characterEquipment: [mace],
    characterAction: (action) => action.label === mace.label
  })
}

type Room = Awaited<ReturnType<typeof strikeRoom>>

/**
 * Who is frightened, who holds an active effect, and the hit points `targetId` has left. A
 * Character holds its conditions, hit points and effects on the Character, a Creature in the Run.
 */
async function held(room: Room, targetId: string) {
  const { stub } = room.room.base
  const stored = await readRoomHistory(stub)
  const vitals = vitalsOf(stored)
  const character = await runInDurableObject(stub, (_instance, context) => {
    const row = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((candidate) => candidate.characterId === CHARACTER_ID)
    if (!row) throw new Error('Missing room Character play state.')
    return readCharacterPlay(row)
  })
  const characterFrightened = (character.conditions ?? []).some(
    ({ conditionTypeId }) => conditionTypeId === FRIGHTENED
  )
  return {
    frightened: [
      ...(characterFrightened ? [CHARACTER_ACTOR_ID] : []),
      ...vitals
        .filter(({ conditions }) =>
          ((conditions ?? []) as { conditionTypeId: string }[]).some(
            (condition) => condition.conditionTypeId === FRIGHTENED
          )
        )
        .map(({ id }) => id)
    ],
    effectHolders: [
      ...stored.characterEffects.map(() => CHARACTER_ACTOR_ID),
      ...stored.activeEffects.map(({ targetActorId }) => targetActorId)
    ],
    hitPoints:
      targetId === CHARACTER_ACTOR_ID
        ? character.hitpoints.current
        : vitals.find(({ id }) => id === targetId)?.currentHitPoints
  }
}

/** The Character strikes the Wolf with the mace on its own turn. */
async function maceStrike(room: Room) {
  const { answer } = await room.startAction(WOLF_ID, ['TARGET_RANGE_UNCHECKED'])
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}

/** The Wolf bites the Character on its own turn, the Run's second. */
async function bite(room: Room) {
  await room.advanceTurn()
  const feature = dreadWolfRecord.features?.find(({ label }) => label === 'Bite')
  if (!feature) throw new Error('The Wolf has a Bite.')
  const { answer } = await room.startAction(
    CHARACTER_ACTOR_ID,
    ['TARGET_RANGE_UNCHECKED'],
    null,
    null,
    room.featureActionId(biter, feature.id),
    WOLF_ID
  )
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}

/** Ends `count` turns in a row. */
async function advanceTurns(room: Room, count: number) {
  for (let turn = 0; turn < count; turn += 1) await room.advanceTurn()
}

describe('a hit that deals damage and frightens for 1 minute (RULES-5.1)', () => {
  it('a Character’s hit damages and frightens the Creature, which ends after its tenth turn', async () => {
    const room = await strikeRoom(HIT, srdCreatureActor({ id: WOLF_ID, creature: plainWolf }))
    const before = await held(room, WOLF_ID)

    await maceStrike(room)

    const struck = await held(room, WOLF_ID)
    expect(struck).toMatchObject({ frightened: [WOLF_ID], effectHolders: [WOLF_ID] })
    expect(struck.hitPoints).toBeLessThan(before.hitPoints!)

    // Two actors: the Wolf has ended nine turns after 18 turn changes and ten after 20.
    await advanceTurns(room, 18)
    expect(await held(room, WOLF_ID)).toMatchObject({
      frightened: [WOLF_ID],
      effectHolders: [WOLF_ID]
    })
    await advanceTurns(room, 2)
    expect(await held(room, WOLF_ID)).toMatchObject({ frightened: [], effectHolders: [] })
  }, 120000)

  it('a Character’s miss leaves the Creature unhurt and unafraid', async () => {
    const room = await strikeRoom(MISS, srdCreatureActor({ id: WOLF_ID, creature: plainWolf }))
    const before = await held(room, WOLF_ID)

    await maceStrike(room)

    expect(await held(room, WOLF_ID)).toEqual(before)
  }, 120000)

  it('a Creature’s hit damages and frightens the Character, which ends after its tenth turn', async () => {
    const room = await strikeRoom(HIT, biter)
    const before = await held(room, CHARACTER_ACTOR_ID)

    await bite(room)

    const bitten = await held(room, CHARACTER_ACTOR_ID)
    expect(bitten).toMatchObject({
      frightened: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID]
    })
    expect(bitten.hitPoints).toBeLessThan(before.hitPoints!)

    // The Character ends its first turn after the bite at the second turn change.
    await advanceTurns(room, 19)
    expect(await held(room, CHARACTER_ACTOR_ID)).toMatchObject({
      frightened: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID]
    })
    await advanceTurns(room, 1)
    expect(await held(room, CHARACTER_ACTOR_ID)).toMatchObject({
      frightened: [],
      effectHolders: []
    })
  }, 120000)

  it('a Creature’s miss leaves the Character unhurt and unafraid', async () => {
    const room = await strikeRoom(MISS, biter)
    const before = await held(room, CHARACTER_ACTOR_ID)

    await bite(room)

    expect(await held(room, CHARACTER_ACTOR_ID)).toEqual(before)
  }, 120000)
})
