import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom, fireballWolf } from './actionRoomFixture.js'
import { answerAllSaves } from './areaRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { endConcentrationAtSheet } from './placedZoneRoomReads.js'
import { readActorConditionIds, readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-3.T2: a failed save leaves conditions for 1 minute with no authored way to end early. They
 * run to the end of the minute; the source's defeat does not end them, and ending the Concentration
 * that maintains them does.
 */

const SOURCE_ID = testUuid(0x9c0)
const TARGET_ID = testUuid(0x9c1)
const CHARACTER_ID = testUuid(0x9c2)
/** A point 20 feet or less from both actors, which stand at x = 150 and x = 250. */
const POINT = { x: 50, y: 150 }
const ROUNDS_IN_A_MINUTE = 10
/** The room's two actors take a turn each round. */
const TURNS_IN_A_MINUTE = 2 * ROUNDS_IN_A_MINUTE

type ConditionCode = 'BLINDED' | 'DEAFENED'

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

function conditionIds(codes: readonly ConditionCode[]) {
  return codes.map((code) => SRD_CONDITION_TYPES.find((type) => type.code === code)!.id).sort()
}

/** `codes` for 1 minute, with nothing that ends them early. */
function minuteOfConditions(codes: readonly ConditionCode[]) {
  return {
    id: testUuid(0x9d0),
    order: 1,
    resultKind: 'SEQUENCE' as const,
    duration: { id: testUuid(0x9d1), durationKind: 'MINUTE' as const, amount: 1 },
    outcomes: conditionIds(codes).map((conditionId, index) => ({
      id: testUuid(0x9d2 + index),
      effectKind: 'CONDITION' as const,
      conditionId
    }))
  }
}

/** The point-area Wolf whose failed save leaves `codes` for 1 minute instead of damage. */
function conditionWolf(codes: readonly ConditionCode[]) {
  const base = fireballWolf()
  return creatureAuthoredDtoSchema.parse({
    ...base,
    features: base.features?.map((feature) =>
      feature.label !== 'Bite'
        ? feature
        : {
            ...feature,
            effects: feature.effects?.map((effect) => ({
              ...effect,
              paths: effect.paths
                .slice(0, 1)
                .map((path) =>
                  path.selectionKind === 'FIXED'
                    ? { ...path, results: [minuteOfConditions(codes)] }
                    : path
                )
            }))
          }
    )
  })
}

/** Fireball's sphere and save at 1st level, blinding and deafening for 1 minute under Concentration. */
function concentrationConditionSphere(): SpellAuthored {
  const spell = structuredClone(fireball)
  const effect = spellEffectsAsCast(spell)[0]
  const path = effect?.paths?.[0]
  if (!effect || !path || path.selectionKind !== 'FIXED')
    throw new Error('Fireball has a result block.')
  path.results = [minuteOfConditions(['BLINDED', 'DEAFENED'])]
  effect.paths = [path]
  return {
    ...spell,
    id: testUuid(0x9e0),
    label: 'Dark Sphere',
    level: 1,
    attributes: holdPerson.attributes
  }
}

/** The Wolf uses its area on itself and the target: it makes its save, the target fails. */
async function wolfRoom(codes: readonly ConditionCode[]) {
  const creature = conditionWolf(codes)
  const room = await actionRoom({
    actors: [
      srdCreatureActor({ id: SOURCE_ID, creature }),
      srdCreatureActor({ id: TARGET_ID, creature: plainWolf })
    ],
    ownerFeatureId: creature.features.find((feature) => feature.label === 'Bite')?.id
  })
  const { answer } = await room.startAreaAction(POINT)
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  await answerAllSaves(room, { [SOURCE_ID]: 20 })
  return room
}

type Room = Awaited<ReturnType<typeof wolfRoom>>

const targetConditions = async (room: Room) =>
  [...readActorConditionIds(await readRoomHistory(room.room.base.stub), TARGET_ID)].sort()

async function advanceTurns(room: Room, count: number) {
  for (let turn = 0; turn < count; turn += 1) await room.advanceTurn()
}

describe('a timed save condition with no authored early end, at the table (RULES-3.T2)', () => {
  it.each([[['BLINDED']], [['BLINDED', 'DEAFENED']]] as const)(
    'keeps %j through the last turn of its minute and ends it with the minute',
    async (codes) => {
      const room = await wolfRoom(codes)
      expect(await targetConditions(room)).toEqual(conditionIds(codes))

      await advanceTurns(room, TURNS_IN_A_MINUTE - 1)
      expect(await targetConditions(room)).toEqual(conditionIds(codes))

      await room.advanceTurn()
      expect(await targetConditions(room)).toEqual([])
      expect((await readRoomHistory(room.room.base.stub)).activeEffects).toEqual([])
    },
    120000
  )

  it('keeps the conditions when their source is defeated, and still ends them with the minute', async () => {
    const codes = ['BLINDED', 'DEAFENED'] as const
    const room = await wolfRoom(codes)

    await room.commit({
      type: 'UPDATE_ACTOR',
      encounterId: room.room.encounterId,
      commandId: crypto.randomUUID(),
      expectedVersion: await room.version(),
      actorId: SOURCE_ID,
      currentHitPoints: 0
    })
    expect(await targetConditions(room)).toEqual(conditionIds(codes))

    // The defeated Wolf takes no turn, so each advance is now a whole round.
    await advanceTurns(room, ROUNDS_IN_A_MINUTE)
    expect(await targetConditions(room)).toEqual(conditionIds(codes))

    await room.advanceTurn()
    expect(await targetConditions(room)).toEqual([])
  }, 120000)

  it('ends the conditions when the caster ends the Concentration that maintains them', async () => {
    const spell = concentrationConditionSphere()
    const room = await actionRoom({
      actors: [
        characterActor({ id: SOURCE_ID, characterId: CHARACTER_ID }),
        srdCreatureActor({ id: TARGET_ID, creature: plainWolf })
      ],
      characterSpellcasting: { spells: [spell], prepared: [spell.id] },
      characterAction: (action) => action.label === 'Dark Sphere (1st level)'
    })
    const { answer } = await room.startAreaAction(POINT)
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    await answerAllSaves(room, { [SOURCE_ID]: 20 })
    expect(await targetConditions(room)).toEqual(conditionIds(['BLINDED', 'DEAFENED']))

    const ended = await endConcentrationAtSheet(room, CHARACTER_ID)
    expect(ended.type, JSON.stringify(ended)).toBe('COMMAND_COMMITTED')

    expect(await targetConditions(room)).toEqual([])
    expect((await readRoomHistory(room.room.base.stub)).maintainedStates).toEqual([])
  })
})
