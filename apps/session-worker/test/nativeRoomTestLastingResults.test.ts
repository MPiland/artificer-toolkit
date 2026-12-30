import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  DREAD_GAZE_LABEL,
  dreadGazeEffect,
  dreadGazeWolf,
  dreadMace,
  dreadWolf,
  FRIGHTENED_FOR_A_MINUTE,
  type DreadStrikeBlock
} from '@artificer-toolkit/rules-runtime/testing/dreadStrike'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import { actionRoom } from './actionRoomFixture.js'
import { vitalsOf } from './areaRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-6.1: a hit, or a failed save, applies lasting effects with different end times, and each
 * ends on its own, for a Character's action and a Creature's. The Dread Strike and the Dread Gaze
 * are homebrew made only from core options: each result block of the hit or the failed save is one
 * lasting effect.
 */

const CHARACTER_ACTOR_ID = testUuid(0xd720)
const CHARACTER_ID = testUuid(0xd721)
const WOLF_ID = testUuid(0xd722)
const FRIGHTENED = srdSystemRecord.conditionTypes.find(({ code }) => code === 'FRIGHTENED')!.id
const A_ROUND = { durationKind: 'ROUND', amount: 1 } as const
/** Frightened for 1 minute, and unable to take reactions only until the end of the holder's turn. */
const FRIGHTENED_LONGER_THAN_REACTIONLESS: DreadStrikeBlock[] = [
  FRIGHTENED_FOR_A_MINUTE,
  { grants: ['NO_REACTIONS'], duration: A_ROUND }
]
/** Frightened by two result blocks: for 1 minute, and until the end of the holder's turn. */
const FRIGHTENED_TWICE: DreadStrikeBlock[] = [
  FRIGHTENED_FOR_A_MINUTE,
  { conditions: ['Frightened'], duration: A_ROUND }
]
/** One block: frightened and unable to take reactions until the end of its user's next turn. */
const UNTIL_ITS_USERS_NEXT_TURN_ENDS: DreadStrikeBlock[] = [
  {
    conditions: ['Frightened'],
    grants: ['NO_REACTIONS'],
    duration: A_ROUND,
    turnAnchor: { actor: 'SOURCE', boundary: 'END_OF_TURN' }
  }
]
type Test = 'ATTACK' | 'SAVE'

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/**
 * The Character (acting first) stands beside the Wolf, and both have the action of `blocks`: the
 * Dread Strike (a mace, a Bite) or the Dread Gaze. Every attack hits and every save fails.
 */
function lastingRoom(blocks: readonly DreadStrikeBlock[], test: Test) {
  const mace = dreadMace(blocks)
  const gaze: ClassFeature = {
    id: testUuid(0xd730),
    label: DREAD_GAZE_LABEL,
    description: 'A gaze that breaks the nerve of the creature it is fixed on.',
    attributes: [],
    availableAtLevel: 1,
    order: 1,
    effects: [dreadGazeEffect(blocks)]
  }
  const wolfRecord = test === 'ATTACK' ? dreadWolf(blocks) : dreadGazeWolf(blocks)
  const wolf = srdCreatureActor({ id: WOLF_ID, creature: wolfRecord })
  const label = test === 'ATTACK' ? mace.label : DREAD_GAZE_LABEL
  return actionRoom({
    autoRoll: 'BOTH',
    // Zero-based faces: a natural 19 hits either target, and a natural 2 fails the DC 15 save.
    rolls: [],
    fallbackRoll: test === 'ATTACK' ? 18 : 1,
    actors: [
      {
        ...characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID }),
        // Initiative reads the Character's frozen identity, which a turn change checks.
        snapshot: { kind: 'CHARACTER', id: CHARACTER_ID, systemId: srdSystemRecord.id }
      },
      wolf
    ],
    ...(test === 'ATTACK' ? { characterEquipment: [mace] } : { characterClassFeatures: [gaze] }),
    characterAction: (action) => action.label === label
  }).then((room) => ({
    /** The Character uses the action on the Wolf on its own turn, the Run's first. */
    async characterActs() {
      const { answer } = await room.startAction(WOLF_ID, ['TARGET_RANGE_UNCHECKED'])
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    },
    /** The Wolf uses the action on the Character on its own turn, the Run's second. */
    async wolfActs() {
      await room.advanceTurn()
      const feature = wolfRecord.features?.find(
        (candidate) => candidate.label === (test === 'ATTACK' ? 'Bite' : DREAD_GAZE_LABEL)
      )
      if (!feature) throw new Error('The Wolf has the action.')
      const { answer } = await room.startAction(
        CHARACTER_ACTOR_ID,
        ['TARGET_RANGE_UNCHECKED'],
        null,
        null,
        room.featureActionId(wolf, feature.id),
        WOLF_ID
      )
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    },
    async advanceTurns(count: number) {
      for (let turn = 0; turn < count; turn += 1) await room.advanceTurn()
    },
    /**
     * Who is frightened, and who holds each active effect. A Character holds its conditions and
     * effects on the Character, a Creature in the Run.
     */
    async held() {
      const { stub } = room.room.base
      const stored = await readRoomHistory(stub)
      const character = await runInDurableObject(stub, (_instance, context) => {
        const row = new RoomEncounterStore(context.storage)
          .documents('characterPlayStates')
          .find((candidate) => candidate.characterId === CHARACTER_ID)
        if (!row) throw new Error('Missing room Character play state.')
        return readCharacterPlay(row)
      })
      return {
        frightened: [
          ...((character.conditions ?? []).some(
            ({ conditionTypeId }) => conditionTypeId === FRIGHTENED
          )
            ? [CHARACTER_ACTOR_ID]
            : []),
          ...vitalsOf(stored)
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
        ]
      }
    }
  }))
}

const NOTHING_HELD = { frightened: [], effectHolders: [] }

describe.each([
  { test: 'ATTACK', result: 'hit' },
  { test: 'SAVE', result: 'failed save' }
] as const)('a $result whose lasting results end at different times (RULES-6.1)', ({ test }) => {
  // The block that lasts a round ends with the holder's next turn, the frightening one after its
  // tenth, and the Frightened condition stays until the last effect that holds it ends.
  it.each([
    { name: 'a condition and a grant', blocks: FRIGHTENED_LONGER_THAN_REACTIONLESS },
    { name: 'one condition from two result blocks', blocks: FRIGHTENED_TWICE }
  ])(
    'a Character leaves a Creature $name, and each ends on its own',
    async ({ blocks }) => {
      const room = await lastingRoom(blocks, test)
      expect(await room.held()).toEqual(NOTHING_HELD)

      await room.characterActs()

      const both = { frightened: [WOLF_ID], effectHolders: [WOLF_ID, WOLF_ID] }
      expect(await room.held()).toEqual(both)
      // The Wolf's turn starts at the first turn change and ends at the second.
      await room.advanceTurns(1)
      expect(await room.held()).toEqual(both)
      await room.advanceTurns(1)
      const longerOnly = { frightened: [WOLF_ID], effectHolders: [WOLF_ID] }
      expect(await room.held()).toEqual(longerOnly)
      // The Wolf has ended nine turns after 18 turn changes and ten after 20.
      await room.advanceTurns(16)
      expect(await room.held()).toEqual(longerOnly)
      await room.advanceTurns(2)
      expect(await room.held()).toEqual(NOTHING_HELD)
    },
    120000
  )

  it.each([
    { name: 'a condition and a grant', blocks: FRIGHTENED_LONGER_THAN_REACTIONLESS },
    { name: 'one condition from two result blocks', blocks: FRIGHTENED_TWICE }
  ])(
    'a Creature leaves a Character $name, and each ends on its own',
    async ({ blocks }) => {
      const room = await lastingRoom(blocks, test)

      await room.wolfActs()

      const both = {
        frightened: [CHARACTER_ACTOR_ID],
        effectHolders: [CHARACTER_ACTOR_ID, CHARACTER_ACTOR_ID]
      }
      expect(await room.held()).toEqual(both)
      // The Character's turn starts at the first turn change after the action and ends at the second.
      await room.advanceTurns(1)
      expect(await room.held()).toEqual(both)
      await room.advanceTurns(1)
      const longerOnly = { frightened: [CHARACTER_ACTOR_ID], effectHolders: [CHARACTER_ACTOR_ID] }
      expect(await room.held()).toEqual(longerOnly)
      await room.advanceTurns(17)
      expect(await room.held()).toEqual(longerOnly)
      await room.advanceTurns(1)
      expect(await room.held()).toEqual(NOTHING_HELD)
    },
    120000
  )

  // One block is one effect: its condition and its grant end at the same turn change, the end of
  // the next turn of the creature that used it.
  it('a Character’s turn-anchored block ends its condition and its grant together', async () => {
    const room = await lastingRoom(UNTIL_ITS_USERS_NEXT_TURN_ENDS, test)

    await room.characterActs()

    const held = { frightened: [WOLF_ID], effectHolders: [WOLF_ID] }
    expect(await room.held()).toEqual(held)
    // The Character's next turn ends at the third turn change.
    await room.advanceTurns(2)
    expect(await room.held()).toEqual(held)
    await room.advanceTurns(1)
    expect(await room.held()).toEqual(NOTHING_HELD)
  }, 120000)

  it('a Creature’s turn-anchored block ends its condition and its grant together', async () => {
    const room = await lastingRoom(UNTIL_ITS_USERS_NEXT_TURN_ENDS, test)

    await room.wolfActs()

    const held = { frightened: [CHARACTER_ACTOR_ID], effectHolders: [CHARACTER_ACTOR_ID] }
    expect(await room.held()).toEqual(held)
    // The Wolf's next turn ends at the third turn change after its action.
    await room.advanceTurns(2)
    expect(await room.held()).toEqual(held)
    await room.advanceTurns(1)
    expect(await room.held()).toEqual(NOTHING_HELD)
  }, 120000)
})
