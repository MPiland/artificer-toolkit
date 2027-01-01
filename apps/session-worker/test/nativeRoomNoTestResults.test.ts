import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  howlingWolf,
  WARDING_HOWL_LABEL,
  wardingHowlEffect,
  type WardingHowlBlock
} from '@artificer-toolkit/rules-runtime/testing/wardingHowl'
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
 * RULES-5.2: an ability with no attack or save applies several results at once, for a Character's
 * ability and a Creature's, on its user and on another creature. The Warding Howl is homebrew made
 * only from core options: it makes its target invisible and resistant to fire for 1 minute, which
 * ends after the holder's tenth turn, or heals it and makes it invisible.
 */

const CHARACTER_ACTOR_ID = testUuid(0xd620)
const CHARACTER_ID = testUuid(0xd621)
const WOLF_ID = testUuid(0xd622)
const INVISIBLE = srdSystemRecord.conditionTypes.find(({ code }) => code === 'INVISIBLE')!.id
const FIRE = srdSystemRecord.damageTypes.find(({ code }) => code === 'FIRE')!.id
const A_MINUTE = { durationKind: 'MINUTE', amount: 1 } as const
const INVISIBLE_AND_RESISTANT: WardingHowlBlock[] = [
  { conditions: ['Invisible'], resistances: ['FIRE'], duration: A_MINUTE }
]
const HEALED_AND_INVISIBLE: WardingHowlBlock[] = [
  { heal: 3 },
  { conditions: ['Invisible'], duration: A_MINUTE }
]
/** Invisible for 1 minute, and resistant to fire only until the end of the holder's turn. */
const INVISIBLE_LONGER_THAN_RESISTANT: WardingHowlBlock[] = [
  { conditions: ['Invisible'], duration: A_MINUTE },
  { resistances: ['FIRE'], duration: { durationKind: 'ROUND', amount: 1 } }
]

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

type Target = 'SELF' | 'ANOTHER'

/**
 * The Character (acting first) stands beside the Wolf, and both know the Warding Howl of `blocks`.
 * Both start at 5 hit points.
 */
function howlRoom(blocks: readonly WardingHowlBlock[], target: Target) {
  const feature: ClassFeature = {
    id: testUuid(0xd630),
    label: WARDING_HOWL_LABEL,
    description: 'A howl that wards the creature it is meant for.',
    attributes: [],
    availableAtLevel: 1,
    order: 1,
    effects: [wardingHowlEffect(blocks, target)]
  }
  const wolfRecord = howlingWolf(blocks, target)
  const wolf = srdCreatureActor({ id: WOLF_ID, creature: wolfRecord, currentHitPoints: 5 })
  return actionRoom({
    autoRoll: 'BOTH',
    rolls: [],
    actors: [
      {
        ...characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID }),
        // Initiative reads the Character's frozen identity, which a turn change checks.
        snapshot: { kind: 'CHARACTER', id: CHARACTER_ID, systemId: srdSystemRecord.id }
      },
      wolf
    ],
    characterClassFeatures: [feature],
    characterAction: (action) => action.label === WARDING_HOWL_LABEL,
    characterPlay: { currentHitPoints: 5 }
  }).then((room) => ({
    room,
    /** The Character howls on its own turn, the Run's first. */
    async characterHowls() {
      const targetId = target === 'SELF' ? CHARACTER_ACTOR_ID : WOLF_ID
      const { answer } = await room.startAction(
        targetId,
        target === 'SELF' ? [] : ['TARGET_RANGE_UNCHECKED']
      )
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
      return targetId
    },
    /** The Wolf howls on its own turn, the Run's second. */
    async wolfHowls() {
      await room.advanceTurn()
      const howl = wolfRecord.features?.find(({ label }) => label === WARDING_HOWL_LABEL)
      if (!howl) throw new Error('The Wolf knows the Warding Howl.')
      const targetId = target === 'SELF' ? WOLF_ID : CHARACTER_ACTOR_ID
      const { answer } = await room.startAction(
        targetId,
        target === 'SELF' ? [] : ['TARGET_RANGE_UNCHECKED'],
        null,
        null,
        room.featureActionId(wolf, howl.id),
        WOLF_ID
      )
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
      return targetId
    },
    async advanceTurns(count: number) {
      for (let turn = 0; turn < count; turn += 1) await room.advanceTurn()
    },
    /**
     * Who is invisible, who holds Resistance to fire, and each actor's hit points. A Character holds
     * its conditions, hit points and effects on the Character, a Creature in the Run.
     */
    async held() {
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
      const resistsFire = ({ definitionJson }: { definitionJson: string }) =>
        (
          JSON.parse(definitionJson) as {
            stateContributions: {
              kind: string
              modifiers?: { valueDomainCode: string; payload?: { damageTypeIds?: string[] } }[]
            }[]
          }
        ).stateContributions.some(
          ({ kind, modifiers = [] }) =>
            kind === 'MODIFIER_GRANT' &&
            modifiers.some(
              ({ valueDomainCode, payload }) =>
                valueDomainCode === 'DAMAGE_RESISTANCE' && payload?.damageTypeIds?.includes(FIRE)
            )
        )
      return {
        invisible: [
          ...((character.conditions ?? []).some(
            ({ conditionTypeId }) => conditionTypeId === INVISIBLE
          )
            ? [CHARACTER_ACTOR_ID]
            : []),
          ...vitals
            .filter(({ conditions }) =>
              ((conditions ?? []) as { conditionTypeId: string }[]).some(
                (condition) => condition.conditionTypeId === INVISIBLE
              )
            )
            .map(({ id }) => id)
        ],
        resistant: [
          ...stored.characterEffects.filter(resistsFire).map(() => CHARACTER_ACTOR_ID),
          ...stored.activeEffects.filter(resistsFire).map(({ targetActorId }) => targetActorId)
        ],
        effectHolders: [
          ...stored.characterEffects.map(() => CHARACTER_ACTOR_ID),
          ...stored.activeEffects.map(({ targetActorId }) => targetActorId)
        ],
        hitPoints: {
          [CHARACTER_ACTOR_ID]: character.hitpoints.current,
          [WOLF_ID]: vitals.find(({ id }) => id === WOLF_ID)?.currentHitPoints
        }
      }
    }
  }))
}

const NOTHING_HELD = { invisible: [], resistant: [], effectHolders: [] }

describe('an ability with no attack or save that applies several results (RULES-5.2)', () => {
  it('a Character makes itself invisible and resistant, which ends after its tenth turn', async () => {
    const room = await howlRoom(INVISIBLE_AND_RESISTANT, 'SELF')
    expect(await room.held()).toMatchObject(NOTHING_HELD)

    await room.characterHowls()

    const warded = {
      invisible: [CHARACTER_ACTOR_ID],
      resistant: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID]
    }
    expect(await room.held()).toMatchObject(warded)
    // Two actors: the Character ends the turn it howled in at the first turn change, which is not
    // one of the ten, and its tenth turn after it at the 21st.
    await room.advanceTurns(20)
    expect(await room.held()).toMatchObject(warded)
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)

  it('a Character makes a Creature invisible and resistant, which ends after its tenth turn', async () => {
    const room = await howlRoom(INVISIBLE_AND_RESISTANT, 'ANOTHER')

    await room.characterHowls()

    const warded = { invisible: [WOLF_ID], resistant: [WOLF_ID], effectHolders: [WOLF_ID] }
    expect(await room.held()).toMatchObject(warded)
    // The Wolf has ended nine turns after 18 turn changes and ten after 20.
    await room.advanceTurns(18)
    expect(await room.held()).toMatchObject(warded)
    await room.advanceTurns(2)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)

  it('a Creature makes itself invisible and resistant, which ends after its tenth turn', async () => {
    const room = await howlRoom(INVISIBLE_AND_RESISTANT, 'SELF')

    await room.wolfHowls()

    const warded = { invisible: [WOLF_ID], resistant: [WOLF_ID], effectHolders: [WOLF_ID] }
    expect(await room.held()).toMatchObject(warded)
    // The Wolf ends the turn it howled in at the next turn change, and its tenth after it at the 21st.
    await room.advanceTurns(20)
    expect(await room.held()).toMatchObject(warded)
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)

  it('a Creature makes a Character invisible and resistant, which ends after its tenth turn', async () => {
    const room = await howlRoom(INVISIBLE_AND_RESISTANT, 'ANOTHER')

    await room.wolfHowls()

    const warded = {
      invisible: [CHARACTER_ACTOR_ID],
      resistant: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID]
    }
    expect(await room.held()).toMatchObject(warded)
    // The Character ends its first turn after the howl at the second turn change.
    await room.advanceTurns(19)
    expect(await room.held()).toMatchObject(warded)
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)

  it('a Character heals itself and turns invisible in one use', async () => {
    const room = await howlRoom(HEALED_AND_INVISIBLE, 'SELF')

    await room.characterHowls()

    expect(await room.held()).toMatchObject({
      invisible: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID],
      hitPoints: { [CHARACTER_ACTOR_ID]: 8, [WOLF_ID]: 5 }
    })
    await room.advanceTurns(20)
    expect(await room.held()).toMatchObject({
      invisible: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID]
    })
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject({
      ...NOTHING_HELD,
      hitPoints: { [CHARACTER_ACTOR_ID]: 8 }
    })
  }, 120000)

  it('a Creature heals a Character and makes it invisible in one use', async () => {
    const room = await howlRoom(HEALED_AND_INVISIBLE, 'ANOTHER')

    await room.wolfHowls()

    expect(await room.held()).toMatchObject({
      invisible: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID],
      hitPoints: { [CHARACTER_ACTOR_ID]: 8, [WOLF_ID]: 5 }
    })
  }, 120000)
})

describe('an ability with no attack or save whose results end at different times (RULES-6.1)', () => {
  it("a Character's own invisibility outlasts its resistance, and each ends on its own", async () => {
    const room = await howlRoom(INVISIBLE_LONGER_THAN_RESISTANT, 'SELF')

    await room.characterHowls()

    const both = {
      invisible: [CHARACTER_ACTOR_ID],
      resistant: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID, CHARACTER_ACTOR_ID]
    }
    expect(await room.held()).toMatchObject(both)
    // A grant made on its holder's own turn does not count that turn: the round of resistance
    // ends with the Character's next turn, at the third turn change.
    await room.advanceTurns(2)
    expect(await room.held()).toMatchObject(both)
    await room.advanceTurns(1)
    const invisibleOnly = {
      invisible: [CHARACTER_ACTOR_ID],
      resistant: [],
      effectHolders: [CHARACTER_ACTOR_ID]
    }
    expect(await room.held()).toMatchObject(invisibleOnly)
    // Nor does the invisibility: its tenth turn after the howl ends at the 21st change.
    await room.advanceTurns(17)
    expect(await room.held()).toMatchObject(invisibleOnly)
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)

  it("a Creature's own invisibility outlasts its resistance, and each ends on its own", async () => {
    const room = await howlRoom(INVISIBLE_LONGER_THAN_RESISTANT, 'SELF')

    await room.wolfHowls()

    const both = { invisible: [WOLF_ID], resistant: [WOLF_ID], effectHolders: [WOLF_ID, WOLF_ID] }
    expect(await room.held()).toMatchObject(both)
    await room.advanceTurns(2)
    expect(await room.held()).toMatchObject(both)
    await room.advanceTurns(1)
    const invisibleOnly = { invisible: [WOLF_ID], resistant: [], effectHolders: [WOLF_ID] }
    expect(await room.held()).toMatchObject(invisibleOnly)
    await room.advanceTurns(17)
    expect(await room.held()).toMatchObject(invisibleOnly)
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)

  it('a Character gives a Creature both, and each ends on its own', async () => {
    const room = await howlRoom(INVISIBLE_LONGER_THAN_RESISTANT, 'ANOTHER')

    await room.characterHowls()

    const both = { invisible: [WOLF_ID], resistant: [WOLF_ID], effectHolders: [WOLF_ID, WOLF_ID] }
    expect(await room.held()).toMatchObject(both)
    // The Wolf's turn starts at the first turn change and ends at the second.
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(both)
    await room.advanceTurns(1)
    const invisibleOnly = { invisible: [WOLF_ID], resistant: [], effectHolders: [WOLF_ID] }
    expect(await room.held()).toMatchObject(invisibleOnly)
    await room.advanceTurns(16)
    expect(await room.held()).toMatchObject(invisibleOnly)
    await room.advanceTurns(2)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)

  it('a Creature gives a Character both, and each ends on its own', async () => {
    const room = await howlRoom(INVISIBLE_LONGER_THAN_RESISTANT, 'ANOTHER')

    await room.wolfHowls()

    const both = {
      invisible: [CHARACTER_ACTOR_ID],
      resistant: [CHARACTER_ACTOR_ID],
      effectHolders: [CHARACTER_ACTOR_ID, CHARACTER_ACTOR_ID]
    }
    expect(await room.held()).toMatchObject(both)
    // The Character's turn starts at the first turn change after the howl and ends at the second.
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(both)
    await room.advanceTurns(1)
    const invisibleOnly = {
      invisible: [CHARACTER_ACTOR_ID],
      resistant: [],
      effectHolders: [CHARACTER_ACTOR_ID]
    }
    expect(await room.held()).toMatchObject(invisibleOnly)
    await room.advanceTurns(17)
    expect(await room.held()).toMatchObject(invisibleOnly)
    await room.advanceTurns(1)
    expect(await room.held()).toMatchObject(NOTHING_HELD)
  }, 120000)
})
