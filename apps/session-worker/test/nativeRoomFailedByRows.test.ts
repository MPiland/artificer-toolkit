import {
  creatureFeature,
  installedSrdCreature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { mummy } from '@artificer-toolkit/source-data/srd/creatures/mummy.js'
import { bane } from '@artificer-toolkit/source-data/srd/spells/bane.js'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { legendaryWolf, plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import {
  readActorConditionIds,
  readPendingActionDecision,
  readRoomHistory
} from './roomHistoryReads.js'

/**
 * RULES-9.5: an unmodified SRD Mummy's Dreadful Glare (DC 11 Wisdom) frightens a Wolf that fails,
 * and also paralyzes one that fails by 5 or more. The Wolf's Wisdom adds 1.
 */

const MUMMY_ID = testUuid(0xc50)
const WOLF_ID = testUuid(0xc51)
const conditionId = (code: string) => SRD_CONDITION_TYPES.find((entry) => entry.code === code)?.id
const FRIGHTENED = conditionId('FRIGHTENED')
const PARALYZED = conditionId('PARALYZED')

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** The Mummy with each row of its glare holding Bane's lasting penalty in place of its conditions. */
function baneMummy() {
  const glarer = installedSrdCreature(mummy)
  const penalty = bane.effects?.[0]?.paths.flatMap((path) =>
    path.selectionKind === 'FIXED' ? path.results[0].outcomes : []
  )[0]
  if (!penalty) throw new Error('Bane applies no penalty.')
  return {
    ...glarer,
    features: glarer.features.map((feature) => ({
      ...feature,
      effects: (feature.effects ?? []).map((effect) => ({
        ...effect,
        paths: effect.paths.map((path) =>
          path.selectionKind === 'FAILED_BY_TIERS'
            ? {
                ...path,
                results: path.results.map((row) => ({
                  ...row,
                  resultBlocks: row.resultBlocks.map((block) => ({
                    ...block,
                    resultKind: 'SINGLE' as const,
                    outcomes: [{ ...penalty, id: block.outcomes[0].id }]
                  }))
                }))
              }
            : path
        )
      }))
    }))
  }
}

/** The glare at a Wolf, its save answered with the natural `face`. */
async function glareAt(
  creature: typeof plainWolf,
  face: number,
  glarer = installedSrdCreature(mummy)
) {
  const room = await actionRoom({
    actors: [
      srdCreatureActor({ id: MUMMY_ID, creature: glarer }),
      srdCreatureActor({ id: WOLF_ID, creature })
    ],
    ownerFeatureId: creatureFeature(glarer, 'Dreadful Glare').id
  })
  const started = await room.startAction(WOLF_ID, ['TARGET_RANGE_UNCHECKED'])
  expect(started.answer.type, JSON.stringify(started.answer)).toBe('COMMAND_COMMITTED')
  const decision = await room.pendingDecision()
  if (decision.pending.kind !== 'D20_EVIDENCE') throw new Error('Expected the save prompt.')
  const answer = await room.resolve(decision, {
    kind: 'ENTER_DICE',
    requestId: decision.pending.request.requestId,
    rawFaces: [face],
    rollMode: decision.pending.request.rollMode
  })
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  const conditionIds = async () =>
    [...readActorConditionIds(await readRoomHistory(room.room.base.stub), WOLF_ID)].sort()
  return { room, conditionIds }
}

describe('an unmodified SRD Mummy’s Dreadful Glare', () => {
  it.each([
    ['fails by 4', 6, [FRIGHTENED]],
    ['fails by 5', 5, [FRIGHTENED, PARALYZED]],
    ['saves', 10, []]
  ])('leaves a Wolf that %s the conditions of its row', async (_label, face, expected) => {
    const { conditionIds } = await glareAt(plainWolf, face)
    expect(await conditionIds()).toEqual([...expected].sort())
  })

  it('takes back every condition of the row when the action is undone', async () => {
    const { room, conditionIds } = await glareAt(plainWolf, 1)
    expect(await conditionIds()).toEqual([FRIGHTENED, PARALYZED].sort())
    const undone = await room.send({
      type: 'REVERT_LAST_ACTION',
      encounterId: room.room.encounterId,
      commandId: crypto.randomUUID(),
      expectedVersion: await room.version()
    })
    expect(undone.type, JSON.stringify(undone)).toBe('COMMAND_COMMITTED')
    expect(await conditionIds()).toEqual([])
    const { activeEffects } = await readRoomHistory(room.room.base.stub)
    expect(activeEffects).toEqual([])
  })

  it('leaves no lasting penalty of a row when the failed save becomes a success', async () => {
    const penalties = async (room: Awaited<ReturnType<typeof glareAt>>['room']) =>
      (await readRoomHistory(room.room.base.stub)).activeEffects.filter(
        ({ definitionJson }) => JSON.parse(definitionJson).frozenGraphNodeId === 'modifier-grant'
      ).length
    const failed = await glareAt(plainWolf, 1, baneMummy())
    expect(await penalties(failed.room)).toBe(1)

    const { room } = await glareAt(legendaryWolf, 1, baneMummy())
    const decision = await room.pendingDecision()
    if (!('options' in decision.pending)) throw new Error('Expected the failed-save choice.')
    const used = await room.resolve(decision, {
      kind: 'OPTION',
      optionId: decision.pending.options[0]!.optionId
    })
    expect(used.type, JSON.stringify(used)).toBe('COMMAND_COMMITTED')
    expect(await penalties(room)).toBe(0)
  })

  it('applies no row when the creature turns its failed save into a success', async () => {
    const { room, conditionIds } = await glareAt(legendaryWolf, 1)
    const decision = await room.pendingDecision()
    if (!('options' in decision.pending)) throw new Error('Expected the failed-save choice.')
    const used = await room.resolve(decision, {
      kind: 'OPTION',
      optionId: decision.pending.options[0]!.optionId
    })
    expect(used.type, JSON.stringify(used)).toBe('COMMAND_COMMITTED')
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
    expect(await conditionIds()).toEqual([])
  })
})
