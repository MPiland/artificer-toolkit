import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { sunbeam } from '@artificer-toolkit/source-data/srd/spells/sunbeam.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { answerAllSaves } from './areaRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readActorConditionIds, readActorHitPoints, readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-5.T1: a Character casts the SRD Sunbeam, whose failed save holds damage and a timed
 * condition in one result block. A Wolf that fails takes the 6d8 and is Blinded until the caster's
 * next turn starts; a Wolf that saves takes half and is not Blinded.
 */

const CASTER_ID = testUuid(0xd540)
const CHARACTER_ID = testUuid(0xd541)
const FAILED_ID = testUuid(0xd542)
const SAVED_ID = testUuid(0xd543)
const BLINDED = srdSystemRecord.conditionTypes.find(({ code }) => code === 'BLINDED')!.id
const WOLF_HIT_POINTS = 40

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/**
 * The caster at x = 150 with both Wolves east of it on its row, inside the line. Every damage die
 * rolls a 2, so the six d8 deal 12 and half of it is 6.
 */
function sunbeamRoom() {
  return actionRoom({
    fallbackRoll: 1,
    actors: [
      {
        ...characterActor({ id: CASTER_ID, characterId: CHARACTER_ID }),
        // Initiative reads the Character's frozen identity, which a turn change checks.
        snapshot: { kind: 'CHARACTER', id: CHARACTER_ID, systemId: srdSystemRecord.id }
      },
      ...[FAILED_ID, SAVED_ID].map((id) =>
        srdCreatureActor({
          id,
          creature: { ...plainWolf, hitPoints: WOLF_HIT_POINTS },
          currentHitPoints: WOLF_HIT_POINTS
        })
      )
    ],
    characterSpellcasting: { spells: [sunbeam], prepared: [sunbeam.id] },
    characterPlay: { classLevel: 17 },
    characterAction: (action) => action.label.startsWith(sunbeam.label)
  })
}

async function held(room: Awaited<ReturnType<typeof sunbeamRoom>>) {
  const stored = await readRoomHistory(room.room.base.stub)
  return {
    blinded: [FAILED_ID, SAVED_ID].filter((id) =>
      readActorConditionIds(stored, id).includes(BLINDED)
    ),
    effectHolders: stored.activeEffects.map(({ targetActorId }) => targetActorId),
    hitPoints: [FAILED_ID, SAVED_ID].map((id) => readActorHitPoints(stored, id))
  }
}

describe('room cast of Sunbeam (RULES-5.T1)', () => {
  it('damages and blinds on a failed save until the caster’s next turn starts, and halves the damage without blinding on a success', async () => {
    const room = await sunbeamRoom()

    const { answer } = await room.startDirectedAreaAction({ x: 200, y: 150 }, { x: 700, y: 150 })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    // The first Wolf fails its Constitution save with a natural 1; the second rolls a 20.
    await answerAllSaves(room, { [SAVED_ID]: 20 })

    const struck = {
      blinded: [FAILED_ID],
      effectHolders: [FAILED_ID],
      hitPoints: [WOLF_HIT_POINTS - 12, WOLF_HIT_POINTS - 6]
    }
    expect(await held(room)).toEqual(struck)

    // The caster's turn ends, then the first Wolf's: the blindness holds through the round.
    await room.advanceTurn()
    await room.advanceTurn()
    expect(await held(room)).toEqual(struck)

    // The second Wolf's turn ends and the caster's next turn starts.
    await room.advanceTurn()
    expect(await held(room)).toEqual({ ...struck, blinded: [], effectHolders: [] })
  }, 120000)
})
