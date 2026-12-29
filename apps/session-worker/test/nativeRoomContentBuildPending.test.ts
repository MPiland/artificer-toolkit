import { LIVE_SESSION_TRY_AGAIN_MESSAGE } from '@artificer-toolkit/schema/api/liveSessionCommands'
import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { SRD, srdByLabel } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import { afterEach, describe, expect, it } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'

const goblin = srdByLabel(SRD.creatures, 'Goblin')

afterEach(closeTrackedSockets)

/** The GM starts a prepared Encounter right after a content edit. */
async function startAfterEdit(readsBeforeBuild: number) {
  const { room, send, version } = await actionRoom({
    actors: [
      srdCreatureActor({ id: testUuid(0x4e20), creature: goblin }),
      srdCreatureActor({ id: testUuid(0x4e21), creature: plainWolf }),
      characterActor({ id: testUuid(0x4e22), characterId: testUuid(0x4e23) })
    ],
    status: 'PREPARED',
    autoRoll: 'EVERYONE'
  })
  const expectedVersion = await version()
  await room.editContent(readsBeforeBuild)
  const answer = await send({
    type: 'START',
    encounterId: room.encounterId,
    commandId: crypto.randomUUID(),
    expectedVersion
  })
  return { answer, contentReads: room.contentReads }
}

describe('an Encounter started right after its content was edited', () => {
  it('waits for the content build and starts', async () => {
    const { answer, contentReads } = await startAfterEdit(1)
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    expect(contentReads.total).toBe(2)
  }, 120000)

  it('tells the GM to try again when the build is still behind', async () => {
    const { answer, contentReads } = await startAfterEdit(Number.POSITIVE_INFINITY)
    expect(answer).toMatchObject({
      type: 'COMMAND_REJECTED',
      code: 'UNAVAILABLE',
      message: LIVE_SESSION_TRY_AGAIN_MESSAGE
    })
    expect(contentReads.total).toBe(3)
  }, 120000)
})
