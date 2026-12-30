import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  DREAD_GAZE_LABEL,
  dreadGazeEffect,
  dreadGazeLegend,
  dreadGazeWolf,
  dreadMace,
  dreadWolf,
  FRIGHTENED_FOR_A_MINUTE,
  type DreadStrikeBlock
} from '@artificer-toolkit/rules-runtime/testing/dreadStrike'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import { MAX_ACTION_LASTING_EFFECTS } from '@artificer-toolkit/schema/shared/activeRuleEffectLifecycle'
import { ancientRedDragon } from '@artificer-toolkit/source-data/srd/creatures/ancient-red-dragon.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import { actionRoom } from './actionRoomFixture.js'
import { answerAllSaves, vitalsOf } from './areaRoomReads.js'
import { readLegendaryChoice, respondToLegendaryChoice } from './legendaryRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { movementRoom } from './movementRoomFixture.js'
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
/** As many blocks as one outcome may leave, the nth lasting until the end of the holder's nth turn. */
const AS_MANY_AS_AN_OUTCOME_HOLDS: DreadStrikeBlock[] = [
  { grants: ['NO_REACTIONS'], duration: A_ROUND },
  { grants: ['ATTACKED_WITH_ADVANTAGE'], duration: { durationKind: 'ROUND', amount: 2 } },
  { conditions: ['Poisoned'], duration: { durationKind: 'ROUND', amount: 3 } },
  { conditions: ['Frightened'], duration: { durationKind: 'ROUND', amount: 4 } }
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

  // The limit of one outcome passes through the receipt and the stored effects, and each of its
  // effects still ends on its own: one at the end of each of the holder's next four turns.
  it.each([
    { name: 'a Character leaves a Creature', holder: WOLF_ID },
    { name: 'a Creature leaves a Character', holder: CHARACTER_ACTOR_ID }
  ])(
    '$name as many lasting results as one outcome may hold',
    async ({ holder }) => {
      expect(AS_MANY_AS_AN_OUTCOME_HOLDS).toHaveLength(MAX_ACTION_LASTING_EFFECTS)
      const room = await lastingRoom(AS_MANY_AS_AN_OUTCOME_HOLDS, test)

      await (holder === WOLF_ID ? room.characterActs() : room.wolfActs())

      // The holder's turn starts at the first turn change after the action and ends at the second.
      for (let left = MAX_ACTION_LASTING_EFFECTS; left > 0; left -= 1) {
        expect(await room.held()).toEqual({
          frightened: [holder],
          effectHolders: Array.from({ length: left }, () => holder)
        })
        await room.advanceTurns(2)
      }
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

const FIRST_ID = testUuid(0xd723)
const SECOND_ID = testUuid(0xd724)

/** How many active effects each of `holders` holds. */
async function effectCounts(stub: DurableObjectStub, holders: readonly string[]) {
  const { activeEffects } = await readRoomHistory(stub)
  return holders.map(
    (holder) => activeEffects.filter(({ targetActorId }) => targetActorId === holder).length
  )
}

describe('an area whose failed save leaves lasting results that end at different times (RULES-6.1)', () => {
  it('leaves each creature it catches each result, and each ends on its holder’s own turns', async () => {
    // Unable to take reactions for a round and frightened for two, counted at the end of each
    // holder's own turns.
    const burst = dreadGazeWolf(
      [
        { grants: ['NO_REACTIONS'], duration: A_ROUND },
        { conditions: ['Frightened'], duration: { durationKind: 'ROUND', amount: 2 } }
      ],
      true
    )
    const room = await actionRoom({
      actors: [
        srdCreatureActor({ id: WOLF_ID, creature: burst }),
        srdCreatureActor({ id: FIRST_ID, creature: plainWolf }),
        srdCreatureActor({ id: SECOND_ID, creature: plainWolf })
      ],
      ownerFeatureId: creatureFeature(burst, DREAD_GAZE_LABEL).id
    })
    const { stub } = room.room.base
    const counts = () => effectCounts(stub, [FIRST_ID, SECOND_ID])
    const turns = async (count: number) => {
      for (let turn = 0; turn < count; turn += 1) await room.advanceTurn()
    }

    const { answer } = await room.startAreaAction({ x: 250, y: 150 })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    await answerAllSaves(room)

    expect(await counts()).toEqual([2, 2])
    // The first creature's turn ends at the second turn change, the second's at the third.
    await turns(1)
    expect(await counts()).toEqual([2, 2])
    await turns(1)
    expect(await counts()).toEqual([1, 2])
    await turns(1)
    expect(await counts()).toEqual([1, 1])
    // Their second turns end at the fifth and the sixth.
    await turns(1)
    expect(await counts()).toEqual([1, 1])
    await turns(1)
    expect(await counts()).toEqual([0, 1])
    await turns(1)
    expect(await counts()).toEqual([0, 0])
  }, 120000)
})

describe('a Legendary option whose failed save leaves lasting results that end at different times (RULES-6.1)', () => {
  it('leaves its target each result, and each ends on its own', async () => {
    // Unable to take reactions until the start of the target's next turn, and frightened until the
    // start of the one after.
    const anchor = { actor: 'TARGET', boundary: 'START_OF_TURN' } as const
    const gazer = dreadGazeLegend(
      [
        { grants: ['NO_REACTIONS'], duration: A_ROUND, turnAnchor: anchor },
        {
          conditions: ['Frightened'],
          duration: { durationKind: 'ROUND', amount: 2 },
          turnAnchor: anchor
        }
      ],
      creatureFeature(ancientRedDragon, 'Legendary Actions')
    )
    const room = await movementRoom({
      actors: [
        srdCreatureActor({ id: FIRST_ID, creature: plainWolf }),
        srdCreatureActor({ id: WOLF_ID, creature: gazer })
      ],
      moverActorId: FIRST_ID,
      positions: { [FIRST_ID]: { x: 150, y: 150 }, [WOLF_ID]: { x: 250, y: 150 } },
      autoRoll: 'BOTH',
      // Zero-based face: a natural 2 fails the DC 15 save.
      rolls: [],
      fallbackRoll: 1
    })
    const { stub } = room.base
    /** Ends the current turn; the gazer answers a window it is offered with its gaze, or declines. */
    const endTurn = async (gaze: boolean) => {
      const commandId = crypto.randomUUID()
      const { runs } = await readRoomHistory(stub)
      await room.send(commandId, {
        scope: 'ENCOUNTER',
        command: {
          type: 'ADVANCE_TURN',
          encounterId: room.encounterId,
          commandId,
          expectedVersion: runs[0]!.version
        }
      })
      for (let held = await readLegendaryChoice(stub); held;) {
        const option = held.options.find(({ label }) => label === DREAD_GAZE_LABEL)
        if (gaze && !option) throw new Error('The window offers the Dread Gaze.')
        const { answer } = await respondToLegendaryChoice(
          room,
          gaze && option
            ? { kind: 'LEGENDARY_OPTION', optionId: option.optionId, targetActorId: FIRST_ID }
            : { kind: 'DECLINE' }
        )
        expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
        held = await readLegendaryChoice(stub)
      }
    }
    const held = async () => ({
      effects: (await effectCounts(stub, [FIRST_ID]))[0],
      frightened: vitalsOf(await readRoomHistory(stub))
        .filter(({ conditions }) =>
          ((conditions ?? []) as { conditionTypeId: string }[]).some(
            (condition) => condition.conditionTypeId === FRIGHTENED
          )
        )
        .map(({ id }) => id)
    })

    // The Wolf's turn ends and the gazer uses its gaze on it.
    await endTurn(true)
    expect(await held()).toEqual({ effects: 2, frightened: [FIRST_ID] })
    // The Wolf's next turn starts at the second turn change, and the one after at the fourth.
    await endTurn(false)
    expect(await held()).toEqual({ effects: 1, frightened: [FIRST_ID] })
    await endTurn(false)
    expect(await held()).toEqual({ effects: 1, frightened: [FIRST_ID] })
    await endTurn(false)
    expect(await held()).toEqual({ effects: 0, frightened: [] })
  }, 120000)
})
