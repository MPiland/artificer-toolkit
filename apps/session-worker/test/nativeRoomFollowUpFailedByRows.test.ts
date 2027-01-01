import {
  creatureFeature,
  installedSrdCreature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { drow } from '@artificer-toolkit/source-data/srd/creatures/drow.js'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readActorConditionIds, readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-9: an unmodified SRD Drow's Hand Crossbow hits a Wolf, whose DC 13 Constitution save (+1)
 * picks its result by how much it fails by: poisoned, and asleep as well from 5.
 */

const DROW_ID = testUuid(0xc60)
const WOLF_ID = testUuid(0xc61)
const conditionId = (code: string) => SRD_CONDITION_TYPES.find((entry) => entry.code === code)?.id
const POISONED = conditionId('POISONED')
const UNCONSCIOUS = conditionId('UNCONSCIOUS')

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** The bolt hits a Wolf for the least damage, its save answered with the natural `face`. */
async function shoot(creature: typeof plainWolf, face: number) {
  const shooter = installedSrdCreature(drow)
  const room = await actionRoom({
    actors: [
      srdCreatureActor({ id: DROW_ID, creature: shooter }),
      srdCreatureActor({ id: WOLF_ID, creature })
    ],
    ownerFeatureId: creatureFeature(shooter, 'Hand Crossbow').id
  })
  const committed = (answer: { type: string }) =>
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  const enterD20 = async (natural: number) => {
    const decision = await room.pendingDecision()
    if (decision.pending.kind !== 'D20_EVIDENCE') throw new Error('Expected a d20 prompt.')
    committed(
      await room.resolve(decision, {
        kind: 'ENTER_DICE',
        requestId: decision.pending.request.requestId,
        rawFaces: [natural],
        rollMode: decision.pending.request.rollMode
      })
    )
  }
  committed((await room.startAction(WOLF_ID, ['TARGET_RANGE_UNCHECKED'])).answer)
  await enterD20(15)
  const damage = await room.pendingDecision()
  if (damage.pending.kind !== 'ACTION_OUTCOME_EVIDENCE') throw new Error('Expected the damage die.')
  committed(
    await room.resolve(damage, {
      kind: 'ENTER_INTEGER',
      requestId: damage.pending.request.requestId,
      value: 1
    })
  )
  await enterD20(face)
  const conditionIds = async () =>
    [...readActorConditionIds(await readRoomHistory(room.room.base.stub), WOLF_ID)].sort()
  const heldEffects = async () => (await readRoomHistory(room.room.base.stub)).activeEffects.length
  return { room, committed, conditionIds, heldEffects }
}

describe('an unmodified SRD Drow’s Hand Crossbow', () => {
  it.each([
    ['fails by 4', 8, [POISONED], 1],
    ['fails by 5', 7, [POISONED, UNCONSCIOUS], 2],
    ['saves', 12, [], 0]
  ])('leaves a Wolf that %s the conditions of its row', async (_label, face, expected, effects) => {
    const { conditionIds, heldEffects } = await shoot(plainWolf, face)
    expect(await conditionIds()).toEqual([...expected].sort())
    expect(await heldEffects()).toBe(effects)
  })

  it('takes back the poison and the sleep when the action is undone', async () => {
    const { room, committed, conditionIds, heldEffects } = await shoot(plainWolf, 2)
    expect(await conditionIds()).toEqual([POISONED, UNCONSCIOUS].sort())
    committed(
      await room.send({
        type: 'REVERT_LAST_ACTION',
        encounterId: room.room.encounterId,
        commandId: crypto.randomUUID(),
        expectedVersion: await room.version()
      })
    )
    expect(await conditionIds()).toEqual([])
    expect(await heldEffects()).toBe(0)
  })
})
