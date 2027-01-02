import { srdCreatureActor } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { plannedTimedCondition } from '@artificer-toolkit/rules-runtime/testing/plannedTimedCondition'
import { canonicalActiveEffectEndTriggers } from '@artificer-toolkit/schema/shared/activeRuleEffects'
import type { ScenePoint } from '@artificer-toolkit/shared/vtt'
import { hideousLaughter } from '@artificer-toolkit/source-data/srd/spells/hideous-laughter.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { legendaryWolf, plainWolf } from '../src/testing/movementPlannerFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { movementRoom } from './movementRoomFixture.js'
import {
  parseReceiptExecution,
  readActorHitPoints,
  readRoomHistory,
  type RoomHistory
} from './roomHistoryReads.js'

/**
 * QUALITY-14.T2c: the damage a zone deals a creature as it moves owes that creature the repeat save
 * its effect offers on damage (D167), at the contact, like the damage of an action.
 */

const WOLF_ID = testUuid(0xe61)
const CASTER_ID = testUuid(0xe62)
const LAUGHTER_EFFECT_ID = testUuid(0x5661)
const SECOND_EFFECT_ID = testUuid(0x5662)

type Recurrence = ReturnType<typeof plannedTimedCondition>['definition']['recurrence']
type HeldEffect = {
  id: string
  sourceActorId: string
  /** The recurrence the effect is authored with, from the one the SRD cast plans. */
  authored(cast: Recurrence): Recurrence
}
const DAMAGE_ENDS = canonicalActiveEffectEndTriggers<
  NonNullable<Recurrence['endTriggers']>[number]
>([{ event: 'DAMAGE_TAKEN', by: 'ANYONE', damageTypeIds: null }])
/** SRD Hideous Laughter as cast: a save on damage, and no end on damage. */
const laughter: HeldEffect = {
  id: LAUGHTER_EFFECT_ID,
  sourceActorId: CASTER_ID,
  authored: (cast) => cast
}
/** Fixture data: the same effect authored to end on damage too. */
const laughterEndedByDamage: HeldEffect = {
  ...laughter,
  authored: (cast) => ({ ...cast, endTriggers: DAMAGE_ENDS })
}
/** Fixture data: a second holder of the same conditions that damage ends and offers no save. */
const secondHoldEndedByDamage: HeldEffect = {
  id: SECOND_EFFECT_ID,
  sourceActorId: WOLF_ID,
  authored: ({ repeatTriggers: _repeatTriggers, ...cast }) => ({
    ...cast,
    endTriggers: DAMAGE_ENDS
  })
}
const WOLF_START: ScenePoint = { x: 150, y: 150 }
/** Each covers one cell of the row the Wolf walks along and deals 1 damage. */
const firstZone = { center: { x: 350, y: 150 }, radius: 50 }
const secondZone = { center: { x: 550, y: 150 }, radius: 50, variant: 1 }
const PAST_FIRST_ZONE = [WOLF_START, { x: 450, y: 150 }]
const PAST_BOTH_ZONES = [WOLF_START, { x: 650, y: 150 }]

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** The Wolf holds `held` (SRD Hideous Laughter, cast by another Wolf, by default) beside `zones`. */
function laughingRoom(
  zones: NonNullable<Parameters<typeof movementRoom>[0]['spatialEffects']>,
  dice: Pick<Parameters<typeof movementRoom>[0], 'autoRoll' | 'rolls' | 'fallbackRoll'>,
  held: readonly HeldEffect[] = [laughter],
  mover = plainWolf
) {
  return movementRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature: mover }),
      srdCreatureActor({ id: CASTER_ID, creature: plainWolf })
    ],
    moverActorId: WOLF_ID,
    positions: { [WOLF_ID]: WOLF_START, [CASTER_ID]: { x: 150, y: 950 } },
    spatialEffects: zones,
    ...dice,
    seed: async ({ effects, encounterId, occurredAt }) => {
      for (const effect of held) {
        const planned = plannedTimedCondition({
          encounterId,
          sourceActorId: effect.sourceActorId,
          holderActorId: WOLF_ID,
          spell: hideousLaughter,
          lifetimeScope: 'ENCOUNTER'
        })
        await effects.create({
          id: effect.id,
          owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: WOLF_ID },
          definition: {
            ...planned.definition,
            recurrence: effect.authored(planned.definition.recurrence)
          },
          lifecycle: planned.lifecycle,
          occurredAt
        })
      }
    }
  })
}

/** The repeat-save check outputs, one per check the Run settled. */
function repeatSaveChecks(history: RoomHistory) {
  return history.receipts.flatMap((receipt) => {
    const execution = parseReceiptExecution(receipt)
    return execution.status === 'COMPLETE' &&
      execution.applicationOutputs.kind === 'DAMAGE_SAVE_CHECK' &&
      execution.applicationOutputs.source === 'EFFECT_REPEAT_SAVE'
      ? [execution.applicationOutputs]
      : []
  })
}

/** What the Run holds once the Wolf's move has committed. */
async function settled(room: Awaited<ReturnType<typeof laughingRoom>>, hitPointsBefore: number) {
  const history = await readRoomHistory(room.base.stub)
  return {
    outcomes: repeatSaveChecks(history).map(({ outcome }) => outcome),
    laughing: history.activeEffects.some(({ id }) => id === LAUGHTER_EFFECT_ID),
    damageTaken: hitPointsBefore - readActorHitPoints(history, WOLF_ID),
    pending: await room.pending()
  }
}

/** The Wolf walks `path`; every die the room rolls shows `face`. */
async function rolledWalk(
  zones: Parameters<typeof laughingRoom>[0],
  path: ScenePoint[],
  face: number,
  held?: readonly HeldEffect[]
) {
  const room = await laughingRoom(zones, { autoRoll: 'GAME_MASTER', fallbackRoll: face - 1 }, held)
  const hitPointsBefore = readActorHitPoints(await readRoomHistory(room.base.stub), WOLF_ID)
  const moved = await room.move(path)
  expect(moved.type, JSON.stringify(moved)).toBe('COMMAND_COMMITTED')
  return settled(room, hitPointsBefore)
}

describe('zone damage against a mover holding a damage repeat save (QUALITY-14.T2c)', () => {
  it('ends the effect when the mover makes the save its zone damage owes', async () => {
    expect(await rolledWalk([firstZone], PAST_FIRST_ZONE, 20)).toEqual({
      outcomes: ['SAVE_SUCCESS'],
      laughing: false,
      damageTaken: 1,
      pending: null
    })
  }, 60_000)

  it('keeps the effect when the mover fails the save', async () => {
    expect(await rolledWalk([firstZone], PAST_FIRST_ZONE, 1)).toEqual({
      outcomes: ['SAVE_FAILURE'],
      laughing: true,
      damageTaken: 1,
      pending: null
    })
  }, 60_000)

  it('owes one save per damaging contact while the effect lasts', async () => {
    expect(await rolledWalk([firstZone, secondZone], PAST_BOTH_ZONES, 1)).toEqual({
      outcomes: ['SAVE_FAILURE', 'SAVE_FAILURE'],
      laughing: true,
      damageTaken: 2,
      pending: null
    })
  }, 60_000)

  it('owes no save at a later contact once a made save ended the effect', async () => {
    expect(await rolledWalk([firstZone, secondZone], PAST_BOTH_ZONES, 20)).toEqual({
      outcomes: ['SAVE_SUCCESS'],
      laughing: false,
      damageTaken: 2,
      pending: null
    })
  }, 60_000)

  it('owes no save when the move crosses no zone', async () => {
    expect(await rolledWalk([firstZone], [WOLF_START, { x: 150, y: 350 }], 20)).toEqual({
      outcomes: [],
      laughing: true,
      damageTaken: 0,
      pending: null
    })
  }, 60_000)
})

describe('zone damage against an effect it both ends and offers a save against (QUALITY-14.T2c)', () => {
  // The move commits only when persistence settles exactly the planned steps, so a save planned
  // against an effect the contact's damage already ended would refuse the whole move.
  // Restated under D220 (QUALITY-14.T2e2d2): the contact's damage ends settle before its saves, so
  // the damage ends the effect and no save is owed against it, whatever the die would show.
  it('releases the effect once, by its damage, before the save it would offer (D220)', async () => {
    expect(await rolledWalk([firstZone], PAST_FIRST_ZONE, 20, [laughterEndedByDamage])).toEqual({
      outcomes: [],
      laughing: false,
      damageTaken: 1,
      pending: null
    })
  }, 60_000)

  it('ends the effect by its damage where a save would fail (D220)', async () => {
    expect(await rolledWalk([firstZone], PAST_FIRST_ZONE, 1, [laughterEndedByDamage])).toEqual({
      outcomes: [],
      laughing: false,
      damageTaken: 1,
      pending: null
    })
  }, 60_000)

  it('ends a second hold of the same conditions by damage, then the made save releases the first (D220)', async () => {
    const room = await laughingRoom([firstZone], { autoRoll: 'GAME_MASTER', fallbackRoll: 19 }, [
      laughter,
      secondHoldEndedByDamage
    ])
    const moved = await room.move(PAST_FIRST_ZONE)
    // The save sees the holder without the effect the contact's damage ended, as the commit does.
    expect(moved.type, JSON.stringify(moved)).toBe('COMMAND_COMMITTED')
    const history = await readRoomHistory(room.base.stub)
    expect(repeatSaveChecks(history).map(({ outcome }) => outcome)).toEqual(['SAVE_SUCCESS'])
    expect(history.activeEffects.map(({ id }) => id)).toEqual([])
  }, 60_000)
})

describe('a zone damage repeat save its mover may turn into a success (RULES-9.T11)', () => {
  it.each([
    { use: true, outcome: 'SAVE_SUCCESS', laughing: false },
    { use: false, outcome: 'SAVE_FAILURE', laughing: true }
  ])(
    'records $outcome when use is $use',
    async ({ use, outcome, laughing }) => {
      const room = await laughingRoom(
        [firstZone],
        { autoRoll: 'GAME_MASTER', fallbackRoll: 0 },
        [laughter],
        legendaryWolf
      )
      const hitPointsBefore = readActorHitPoints(await readRoomHistory(room.base.stub), WOLF_ID)
      expect((await room.move(PAST_FIRST_ZONE)).type).toBe('COMMAND_COMMITTED')
      const asked = await room.pendingFor(true)
      if (asked?.kind !== 'FAILED_SAVE_CHOICE')
        throw new Error(`Expected the failed-save choice, got ${asked?.kind}.`)
      const answered = await room.respond(
        use ? { kind: 'OPTION', optionId: asked.options[0]!.optionId } : { kind: 'DECLINE' }
      )
      expect(answered.type, JSON.stringify(answered)).toBe('COMMAND_COMMITTED')
      expect(await settled(room, hitPointsBefore)).toEqual({
        outcomes: [outcome],
        laughing,
        damageTaken: 1,
        pending: null
      })
    },
    60_000
  )
})

describe('a zone damage repeat save nobody auto-rolls (QUALITY-14.T2c)', () => {
  /** The Wolf walks into the zone and the move waits on its save. */
  async function pausedAtSave() {
    const room = await laughingRoom([firstZone], {})
    const hitPointsBefore = readActorHitPoints(await readRoomHistory(room.base.stub), WOLF_ID)
    const moved = await room.move(PAST_FIRST_ZONE)
    expect(moved.type, JSON.stringify(moved)).toBe('COMMAND_COMMITTED')
    const asked = await room.pendingFor(true)
    if (asked?.kind !== 'D20_EVIDENCE')
      throw new Error(`Expected a repeat save, got ${asked?.kind}.`)
    // The damage trigger carries Advantage, and the damaged holder rolls.
    expect(asked).toMatchObject({
      rollerActorId: WOLF_ID,
      request: { min: 1, max: 20, rollMode: 'ADVANTAGE' }
    })
    // The save is not settled while the move waits.
    expect(repeatSaveChecks(await readRoomHistory(room.base.stub))).toEqual([])
    return { room, hitPointsBefore, request: asked.request }
  }

  it.each([
    { face: 20, outcome: 'SAVE_SUCCESS', laughing: false },
    { face: 1, outcome: 'SAVE_FAILURE', laughing: true }
  ])(
    'settles the entered dice as $outcome and finishes the move',
    async (expected) => {
      const { room, hitPointsBefore, request } = await pausedAtSave()
      const answered = await room.respond({
        kind: 'ENTER_DICE',
        requestId: request.requestId,
        rawFaces: [expected.face, expected.face],
        rollMode: request.rollMode
      })
      expect(answered.type, JSON.stringify(answered)).toBe('COMMAND_COMMITTED')
      expect(await settled(room, hitPointsBefore)).toEqual({
        outcomes: [expected.outcome],
        laughing: expected.laughing,
        damageTaken: 1,
        pending: null
      })
    },
    60_000
  )
})
