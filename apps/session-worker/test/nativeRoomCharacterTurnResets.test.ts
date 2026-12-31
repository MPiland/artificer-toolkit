import { runInDurableObject } from 'cloudflare:test'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { monk } from '@artificer-toolkit/source-data/srd/classes/monk.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import type { ClassAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { afterEach, describe, expect, it } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'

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

/**
 * A Wolf on its turn before a level 20 Character whose class resource comes back under `reset`,
 * with `SPENT` of it used. Every die the room rolls shows `die`.
 */
function room(reset: TurnReset, die: number, automationMode?: 'MANUAL') {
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
    autoRoll: 'EVERYONE',
    fallbackRoll: die - 1,
    ...(automationMode ? { automationMode } : {})
  })
}

/** What the Character's Sheet holds as spent from its class resource. */
function used(acting: Awaited<ReturnType<typeof room>>) {
  return runInDurableObject(acting.room.base.stub, (_instance, context) => {
    const play = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((row) => row.characterId === CHARACTER_ID)
    if (!play) throw new Error('Missing room Character play state.')
    const usage = readCharacterPlay(play).resourceUsage.find(
      ({ owner }) => owner.kind === 'AUTHORED_GRANT' && owner.resourceGrantId === resourceGrantId
    )
    return usage?.used ?? 0
  })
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

  it.each([
    [{ resetKind: 'TURN_START' }],
    [{ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 2 }]
  ] as const)('leaves %o uses to be restored by hand in a manual Encounter', async (reset) => {
    const acting = await room(reset, 6, 'MANUAL')

    await acting.advanceTurn()

    expect(await used(acting)).toBe(SPENT)
  })
})
