import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { failedSaveSuccessGrant } from '@artificer-toolkit/rules-runtime/testing/failedSaveSuccess'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { saveImmunityPath } from '@artificer-toolkit/source-data/srd/creatures/shared.js'
import { bane } from '@artificer-toolkit/source-data/srd/spells/bane.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { legendaryWolf } from '../src/testing/movementPlannerFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import { actionRoom, biteWolf, fireballWolf } from './actionRoomFixture.js'
import { answerAllSaves } from './areaRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readPendingActionDecision, readRoomHistory } from './roomHistoryReads.js'
import { seededSrdCreature } from './seededSrdCreature.js'

/**
 * RULES-9.4: a failed save turned into a success leaves what a success leaves, lasting effects
 * included: none of the failure's, and the success's own.
 */

const WOLF_ID = testUuid(0x3c00)
const HERO_ID = testUuid(0x3c01)
const HERO_CHARACTER_ID = testUuid(0x3c02)
const RESISTER_ID = testUuid(0x3c03)

afterEach(closeTrackedSockets)

const ironWill: ClassFeature = {
  id: testUuid(0x3c10),
  label: 'Iron Will',
  description: 'When you fail a saving throw, you can succeed instead.',
  availableAtLevel: 1,
  order: 1,
  attributes: ['LIMITED_USE'],
  charges: {
    id: testUuid(0x3c11),
    limitKind: 'FIXED_AMOUNT',
    scalingKind: 'NONE',
    resetKind: 'LONG_REST',
    amount: 1
  },
  grants: { modifiers: [failedSaveSuccessGrant(testUuid(0x3c12))] }
}

const hero = {
  ...characterActor({ id: HERO_ID, characterId: HERO_CHARACTER_ID }),
  snapshot: { kind: 'CHARACTER' as const, id: HERO_CHARACTER_ID, systemId: srdSystemRecord.id }
}
const resister = srdCreatureActor({ id: RESISTER_ID, creature: legendaryWolf })
const TARGETS = [
  { who: 'Character', actorId: HERO_ID },
  { who: 'Creature', actorId: RESISTER_ID }
]

/** The Wolf's save with Bane's lasting penalty on a failure, and immunity to its source on a success. */
function cursing(wolf: ReturnType<typeof biteWolf>) {
  const penalty = bane.effects?.[0]?.paths.flatMap((path) =>
    path.selectionKind === 'FIXED' ? path.results[0].outcomes : []
  )[0]
  if (!penalty) throw new Error('Bane applies no penalty.')
  const creature = creatureAuthoredDtoSchema.parse({
    ...wolf,
    features: wolf.features?.map((feature) => ({
      ...feature,
      effects: feature.effects?.map((effect) => ({
        ...effect,
        paths: [
          ...effect.paths.map((path) =>
            path.selectionKind === 'FIXED'
              ? {
                  ...path,
                  results: [
                    {
                      ...path.results[0],
                      duration: { id: testUuid(0x3c20), durationKind: 'MINUTE', amount: 1 },
                      outcomes: [{ ...penalty, id: testUuid(0x3c21) }]
                    }
                  ]
                }
              : path
          ),
          saveImmunityPath(9000, 0)
        ]
      }))
    }))
  })
  // As stored: the authored source leaves its unused options undefined.
  return JSON.parse(JSON.stringify(creature)) as typeof creature
}

const roomOf = (creature: ReturnType<typeof biteWolf>, feature: string) =>
  actionRoom({
    actors: [srdCreatureActor({ id: WOLF_ID, creature }), hero, resister],
    characterClassFeatures: [ironWill],
    playerControlledActorIds: [HERO_ID],
    ownerFeatureId: creatureFeature(creature, feature).id
  })
type Room = Awaited<ReturnType<typeof roomOf>>

/** Runs the action at `actorId` on its d20 faces, in order, up to the failed-save choice. */
async function failAt(room: Room, actorId: string, faces: number[]) {
  const { answer } = await room.startAction(actorId, ['TARGET_RANGE_UNCHECKED'])
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  for (;;) {
    const decision = await room.pendingDecision()
    const { pending } = decision
    if ('options' in pending) return { decision, optionId: pending.options[0]!.optionId }
    if (pending.kind !== 'D20_EVIDENCE' && pending.kind !== 'ACTION_OUTCOME_EVIDENCE')
      throw new Error(`Expected a roll, got ${pending.kind}.`)
    const rolled = await room.resolve(
      decision,
      pending.kind === 'D20_EVIDENCE'
        ? {
            kind: 'ENTER_DICE',
            requestId: pending.request.requestId,
            rawFaces: [faces.shift()!],
            rollMode: pending.request.rollMode
          }
        : { kind: 'ENTER_INTEGER', requestId: pending.request.requestId, value: 1 }
    )
    expect(rolled.type, JSON.stringify(rolled)).toBe('COMMAND_COMMITTED')
  }
}

/** What each lasting effect `actorId` holds does, by its definition. */
async function lasting(room: Room, actorId: string) {
  expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
  const { activeEffects, characterEffects } = await readRoomHistory(room.room.base.stub)
  const held =
    actorId === HERO_ID
      ? characterEffects
      : activeEffects.filter(({ targetActorId }) => targetActorId === actorId)
  return held.map(({ definitionJson }) => JSON.parse(definitionJson).frozenGraphNodeId as string)
}

const PENALTY = ['modifier-grant']
const IMMUNITY = ['source-immunity']

describe.each(TARGETS)('a lasting result of a $who’s failed save', ({ actorId }) => {
  it.each([
    { answered: 'turned into a success', use: true, expected: IMMUNITY },
    { answered: 'kept', use: false, expected: PENALTY }
  ])('is the one of the save as it counts when it is $answered', async ({ use, expected }) => {
    const room = await roomOf(cursing(biteWolf('SAVE')), 'Bite')
    const { decision, optionId } = await failAt(room, actorId, [1])
    const answer = await room.resolve(
      decision,
      use ? { kind: 'OPTION', optionId } : { kind: 'DECLINE' }
    )
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    expect(await lasting(room, actorId)).toEqual(expected)
  })

  it.each([
    { answered: 'turned into a success', use: true, effects: 0 },
    { answered: 'kept', use: false, effects: 2 }
  ])('of a hit’s follow-up save is left only when it is kept: $answered', async (row) => {
    // The Drow's hit poisons on a failed save, and adds a sleep on one failed by 5.
    const room = await roomOf(seededSrdCreature('Drow'), 'Hand Crossbow')
    const { decision, optionId } = await failAt(room, actorId, [19, 1])
    const answer = await room.resolve(
      decision,
      row.use ? { kind: 'OPTION', optionId } : { kind: 'DECLINE' }
    )
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    expect(await lasting(room, actorId)).toHaveLength(row.effects)
  })
})

describe('the lasting results of an area’s failed saves', () => {
  it.each(TARGETS)('follow each creature’s own answer: the $who succeeds', async ({ actorId }) => {
    const room = await roomOf(cursing(fireballWolf()), 'Bite')
    const started = (await room.startAreaAction({ x: 50, y: 150 })).answer
    expect(started.type, JSON.stringify(started)).toBe('COMMAND_COMMITTED')
    await answerAllSaves(room)
    for (const target of TARGETS) {
      const decision = await room.pendingDecision()
      if (decision.pending.kind !== 'AREA_SAVES') throw new Error('Expected the area saves.')
      const offer = decision.pending.failedSaveChoice.find(
        (entry) => entry.actorId === target.actorId
      )
      if (!offer) throw new Error('The creature has no pending choice.')
      const answer = await room.send(
        room.resolveCommand(decision, {
          kind: 'AREA_FAILED_SAVE_CHOICE',
          actorId: target.actorId,
          decision:
            target.actorId === actorId
              ? { kind: 'USE', optionId: offer.options[0]!.optionId }
              : { kind: 'DECLINE' }
        })
      )
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    }
    for (const target of TARGETS)
      expect(await lasting(room, target.actorId)).toEqual(
        target.actorId === actorId ? IMMUNITY : PENALTY
      )
  })
})
