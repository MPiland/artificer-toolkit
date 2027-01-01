import { readPendingSnapshot } from '@artificer-toolkit/encounter-persistence/pendingSnapshots'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { plannedTimedCondition } from '@artificer-toolkit/rules-runtime/testing/plannedTimedCondition'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import type { EquipmentAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { caltropsBagOf20 } from '@artificer-toolkit/source-data/srd/equipment/caltrops-bag-of-20.js'
import { phantasmalKiller } from '@artificer-toolkit/source-data/srd/spells/phantasmal-killer.js'
import { SRD_ABILITY_DEFINITION_IDS } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { readRoomSceneState } from '../src/roomSceneRead.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf, reactionWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { movementRoom } from './movementRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'
import { seededSrdCreature } from './seededSrdCreature.js'

/**
 * RULES-9.T12: a save is sealed against the Character that owes it. When that Character changes while
 * the save waits, no answer fits it any more, so the answer is refused in words its player understands
 * and the GM can cancel the decision. Every void that was refused before stays refused otherwise.
 */

const WOLF = testUuid(0x3d00)
const HERO = testUuid(0x3d01)
const HERO_CHARACTER = testUuid(0x3d02)
const START = { x: 150, y: 150 }

const TURN_CHANGED =
  'This character changed while the save was waiting. The GM can cancel it and end the turn again.'
const MOVE_CHANGED =
  'This character changed while the save was waiting. The GM can cancel it and move the token again.'
const DAMAGE_CHANGED =
  'This character changed while the save was waiting. The GM can cancel it and settle the save by hand.'

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

type Room = Awaited<ReturnType<typeof movementRoom>>

const wolf = () => srdCreatureActor({ id: WOLF, creature: plainWolf, disposition: 'FRIENDLY' })
const hero = () => ({
  ...characterActor({ id: HERO, characterId: HERO_CHARACTER }),
  disposition: 'FRIENDLY' as const
})

/** Everything a dropped decision must leave alone, and the decision the Run waits on. */
function stored(room: Room) {
  return runInDurableObject(room.base.stub, async (_instance, context) => {
    const store = new RoomEncounterStore(context.storage)
    const [run] = store.documents('encounterRuns')
    const play = store
      .documents('characterPlayStates')
      .find(({ characterId }) => characterId === HERO_CHARACTER)
    if (!run || !play) throw new Error('The room holds no Run or Character.')
    const occurrence = store
      .documents('encounterRuleOccurrences')
      .find(({ state }) => state === 'PENDING')
    const snapshot = occurrence && (await readPendingSnapshot({ db: store.store }, occurrence))
    const { currentActorId, round } = JSON.parse(run.stateJson) as {
      currentActorId: string | null
      round: number
    }
    return {
      version: run.version,
      pending: occurrence && snapshot ? { occurrence, snapshot } : null,
      kept: {
        turn: { currentActorId, round },
        sheetVersion: play.streamVersion,
        play: readCharacterPlay(play),
        actors: store.documents('encounterRunActors').map(({ stateJson }) => stateJson),
        effects: [
          ...store.documents('characterActiveRuleEffects'),
          ...store.documents('encounterActiveRuleEffects')
        ].map(({ id, version, lifecycleJson }) => ({ id, version, lifecycleJson })),
        concentrations: store.documents('encounterMaintainedEffectStates').map(({ id }) => id)
      }
    }
  })
}

const hitPoints = async (room: Room) => (await stored(room)).kept.play.hitpoints.current

async function send(room: Room, command: Record<string, unknown>) {
  const commandId = crypto.randomUUID()
  return room.send(commandId, {
    scope: 'ENCOUNTER',
    command: { encounterId: room.encounterId, commandId, ...command }
  })
}

async function commit(room: Room, command: Record<string, unknown>) {
  const answer = await send(room, command)
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}

const endTurn = async (room: Room) =>
  commit(room, { type: 'ADVANCE_TURN', expectedVersion: (await stored(room)).version })

async function decision(room: Room) {
  const { version, pending } = await stored(room)
  if (!pending) throw new Error('The Run waits on no decision.')
  return {
    kind: pending.snapshot.applicationContext.kind,
    snapshot: pending.snapshot,
    address: {
      expectedVersion: version,
      occurrenceId: pending.occurrence.id,
      expectedOccurrenceVersion: pending.occurrence.version
    }
  }
}

/** Rolls a 1 for every save the Run waits on, until it waits on none. */
async function failAll(room: Room) {
  while ((await stored(room)).pending) {
    const answered = await answerSave(room, 1)
    expect(answered.type, JSON.stringify(answered)).toBe('COMMAND_COMMITTED')
  }
}

/** Where the Scene holds the walking token, and the version a further walk starts from. */
function standing(room: Room) {
  return runInDurableObject(room.base.stub, async (_instance, context) =>
    new RoomEncounterStore(context.storage).transact(async (transaction) => {
      const { scene } = await readRoomSceneState(transaction, room.scene.id)
      return {
        version: scene.version,
        position: scene.tokens.find(({ id }) => id === room.moverTokenId)!.position
      }
    })
  )
}

/** The save the Run waits on, rolled with `face`. */
async function answerSave(room: Room, face: number) {
  const { address, snapshot } = await decision(room)
  if (snapshot.snapshotKind !== 'KERNEL_EVIDENCE') throw new Error('The Run waits on no die.')
  return send(room, {
    type: 'RESOLVE_RULE_OCCURRENCE',
    correlationId: null,
    ...address,
    resolution: {
      kind: 'ENTER_DICE',
      requestId: snapshot.request.requestId,
      rawFaces: [face],
      rollMode: 'NORMAL'
    }
  })
}

const cancel = async (room: Room) =>
  send(room, { type: 'VOID_RULE_OCCURRENCE', ...(await decision(room)).address })

/** One hit point off the Character's Sheet by hand. */
async function onSheet(room: Room, command: Record<string, unknown>) {
  const commandId = crypto.randomUUID()
  const answer = await room.send(commandId, {
    scope: 'CHARACTER_SHEET',
    characterId: HERO_CHARACTER,
    encounterId: room.encounterId,
    command: { ...command, commandId, expectedVersion: (await stored(room)).kept.sheetVersion }
  })
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}
const loseOneHitPoint = (room: Room) =>
  onSheet(room, { type: 'ADJUST_HIT_POINTS', mode: 'DAMAGE', amount: 1 })

/**
 * The waiting save can't be cancelled while its Character is as it was; once the Character changes its
 * answer is refused with `message`, and the GM's cancel drops it and changes nothing else.
 */
async function expectCancelOnlyOnceChanged(
  room: Room,
  message: string,
  change: (room: Room) => Promise<void> = loseOneHitPoint
) {
  expect(await cancel(room)).toMatchObject({
    type: 'COMMAND_REJECTED',
    reason: 'DECISION_REQUIRES_ANSWER'
  })
  await change(room)
  const changed = await stored(room)
  expect(await answerSave(room, 1)).toMatchObject({
    type: 'COMMAND_REJECTED',
    code: 'DOMAIN_REJECTED',
    message
  })
  const cancelled = await cancel(room)
  expect(cancelled.type, JSON.stringify(cancelled)).toBe('COMMAND_COMMITTED')
  const after = await stored(room)
  expect(after.pending).toBeNull()
  expect(after.kept).toEqual(changed.kept)
}

/** The seeded Chain Devil whose hold asks a save at the held creature's turn start. */
function holdingDevil() {
  const creature = structuredClone(seededSrdCreature('Chain Devil'))
  const outcome = creatureFeature(creature, 'Chain')
    .effects?.flatMap(({ paths }) => paths)
    .flatMap((path) => (path.selectionKind === 'FIXED' ? path.results[0]!.outcomes : []))
    .find(({ effectKind }) => effectKind === 'ACTOR_RELATIONSHIP')
  if (outcome?.effectKind !== 'ACTOR_RELATIONSHIP' || !outcome.recurrence)
    throw new Error('The Chain Devil’s Chain holds no recurring relationship.')
  outcome.recurrence.savingThrow = {
    id: testUuid(0x3d03),
    dcMethod: 'FIXED_DC',
    abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.CONSTITUTION,
    baseDc: 14
  }
  return creature
}

/** The Devil holds the Character, whose turn start then asks it for a save. */
async function heldAtTurnStart() {
  const creature = holdingDevil()
  const { room, startAction } = await actionRoom({
    actors: [srdCreatureActor({ id: WOLF, creature }), hero()],
    ownerFeatureId: creatureFeature(creature, 'Chain').id,
    autoRoll: 'GAME_MASTER',
    rolls: [18],
    fallbackRoll: 0
  })
  const { answer } = await startAction(HERO, ['TARGET_RANGE_UNCHECKED'])
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  await endTurn(room)
  expect((await decision(room)).kind).toBe('ENCOUNTER_TURN_ACTIVE_EFFECTS')
  return room
}

/** The SRD Caltrops, acting at the turn boundaries `interactionKinds` name instead of on entry. */
function turnCaltrops(
  interactionKinds: ('START_TURN_IN_SPACE' | 'END_TURN_IN_SPACE')[]
): EquipmentAuthored {
  const equipment = structuredClone(caltropsBagOf20)
  const path = equipment.effects?.[0]?.paths[0]
  const outcome = path?.selectionKind === 'FIXED' ? path.results[0]!.outcomes[0] : undefined
  const component =
    outcome?.effectKind === 'MANIFEST' && outcome.manifestKind === 'ZONE'
      ? outcome.components?.[0]
      : undefined
  if (!component) throw new Error('Caltrops must author one zone component.')
  component.interactionKinds = interactionKinds
  return equipment
}

/** The Character and the Wolf stand in caltrops the Character spread; its turn end asks it for a save. */
async function inCaltropsAtTurnEnd(
  interactionKinds: Parameters<typeof turnCaltrops>[0] = ['END_TURN_IN_SPACE']
) {
  const caltrops = turnCaltrops(interactionKinds)
  const { room, startAreaAction } = await actionRoom({
    actors: [hero(), wolf()],
    positions: { [HERO]: START, [WOLF]: START },
    characterEquipment: [caltrops],
    characterAction: ({ label }) => label === caltrops.label,
    fallbackRoll: 0
  }).then((made) => ({ room: made.room, startAreaAction: made.startAreaAction.bind(made) }))
  const answer = (await startAreaAction(START)).answer
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  await endTurn(room)
  expect((await decision(room)).kind).toBe('ENCOUNTER_TURN_ZONE_EFFECTS')
  return room
}

describe('a turn that waits on the save of a Character that changed', () => {
  it('is cancelled at its turn start, and starts again with one outcome', async () => {
    const room = await heldAtTurnStart()
    await expectCancelOnlyOnceChanged(room, TURN_CHANGED)
    expect((await stored(room)).kept.turn.currentActorId).toBe(WOLF)

    const before = await hitPoints(room)
    await endTurn(room)
    const answered = await answerSave(room, 1)
    expect(answered.type, JSON.stringify(answered)).toBe('COMMAND_COMMITTED')
    // The hold's 2d6 rolled 1s, once.
    expect(before - (await hitPoints(room))).toBe(2)
    expect((await stored(room)).kept.turn.currentActorId).toBe(HERO)
  }, 60_000)

  it('is cancelled in a zone at its turn end, and ends again with one outcome', async () => {
    const room = await inCaltropsAtTurnEnd()
    await expectCancelOnlyOnceChanged(room, TURN_CHANGED)
    expect((await stored(room)).kept.turn.currentActorId).toBe(HERO)

    const before = await hitPoints(room)
    await endTurn(room)
    const answered = await answerSave(room, 1)
    expect(answered.type, JSON.stringify(answered)).toBe('COMMAND_COMMITTED')
    expect(before - (await hitPoints(room))).toBe(1)
    expect((await stored(room)).kept.turn.currentActorId).toBe(WOLF)
  }, 60_000)

  it('is cancelled when the Character that already saved changes while the next creature rolls', async () => {
    const room = await inCaltropsAtTurnEnd(['START_TURN_IN_SPACE', 'END_TURN_IN_SPACE'])
    expect((await answerSave(room, 1)).type).toBe('COMMAND_COMMITTED')
    const { snapshot } = await decision(room)
    expect(snapshot.applicationContext).toMatchObject({
      kind: 'ENCOUNTER_TURN_ZONE_EFFECTS',
      currentCandidate: { candidate: { targetActorId: WOLF } }
    })
    await expectCancelOnlyOnceChanged(room, TURN_CHANGED)
  }, 60_000)

  it('is cancelled when the Character whose effect already settled changes while a zone asks the next creature', async () => {
    const caltrops = turnCaltrops(['START_TURN_IN_SPACE'])
    const made = await actionRoom({
      actors: [hero(), wolf()],
      positions: { [HERO]: { x: 150, y: 350 }, [WOLF]: START },
      characterEquipment: [caltrops],
      characterAction: ({ label }) => label === caltrops.label,
      fallbackRoll: 0,
      seed: async ({ effects, encounterId, occurredAt }) => {
        const planned = plannedTimedCondition({
          encounterId,
          sourceActorId: WOLF,
          holderActorId: HERO,
          spell: phantasmalKiller,
          lifetimeScope: 'ENCOUNTER'
        })
        await effects.create({
          id: testUuid(0x3d04),
          owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: HERO },
          definition: planned.definition,
          lifecycle: planned.lifecycle,
          occurredAt
        })
      }
    })
    const { room } = made
    const spread = (await made.startAreaAction(START, ['TARGET_OUT_OF_RANGE'])).answer
    expect(spread.type, JSON.stringify(spread)).toBe('COMMAND_COMMITTED')
    await endTurn(room)
    expect((await decision(room)).kind).toBe('ENCOUNTER_TURN_ACTIVE_EFFECTS')
    const saved = await answerSave(room, 20)
    expect(saved.type, JSON.stringify(saved)).toBe('COMMAND_COMMITTED')
    // Only the settled effect names the Character now: the zone asks the Wolf alone.
    expect((await decision(room)).snapshot.applicationContext).toMatchObject({
      kind: 'ENCOUNTER_TURN_ZONE_EFFECTS',
      currentCandidate: { candidate: { targetActorId: WOLF } },
      root: { outgoingTurn: { kind: 'STAGED' } }
    })
    await expectCancelOnlyOnceChanged(room, TURN_CHANGED)
    // The save it had made ended nothing: the effect is still held for the turn to end again.
    expect((await stored(room)).kept.effects.map(({ id }) => id)).toContain(testUuid(0x3d04))
  }, 60_000)

  it('is cancelled when a dying Character is healed while its death save waits', async () => {
    const { room } = await actionRoom({
      actors: [wolf(), hero()],
      ownerFeatureId: creatureFeature(plainWolf, 'Bite').id
    })
    await onSheet(room, {
      type: 'ADJUST_HIT_POINTS',
      mode: 'DAMAGE',
      amount: await hitPoints(room)
    })
    await endTurn(room)
    expect((await decision(room)).kind).toBe('ENCOUNTER_TURN_DEATH_SAVE')
    await expectCancelOnlyOnceChanged(room, TURN_CHANGED, (healed) =>
      onSheet(healed, { type: 'ADJUST_HIT_POINTS', mode: 'HEAL', amount: 1 })
    )

    await endTurn(room)
    const { pending, kept } = await stored(room)
    expect(pending).toBeNull()
    expect(kept.turn.currentActorId).toBe(HERO)
  }, 60_000)

  it('never waits on a Creature that changed: the GM’s edit is refused until the save is answered', async () => {
    const room = await inCaltropsAtTurnEnd(['START_TURN_IN_SPACE', 'END_TURN_IN_SPACE'])
    expect((await answerSave(room, 1)).type).toBe('COMMAND_COMMITTED')
    const waiting = await stored(room)

    expect(
      await send(room, {
        type: 'UPDATE_ACTOR',
        actorId: WOLF,
        currentHitPoints: 1,
        expectedVersion: waiting.version
      })
    ).toMatchObject({ type: 'COMMAND_REJECTED', reason: 'PENDING_DECISION' })
    expect((await stored(room)).kept).toEqual(waiting.kept)
    const answered = await answerSave(room, 1)
    expect(answered.type, JSON.stringify(answered)).toBe('COMMAND_COMMITTED')
  }, 60_000)
})

describe('a move that waits on the save of a Character that changed', () => {
  it('is cancelled where the token stands, and it walks on from there', async () => {
    const room = await movementRoom({
      actors: [hero(), wolf()],
      moverActorId: HERO,
      positions: { [HERO]: START, [WOLF]: { x: 150, y: 950 } },
      spatialEffects: [{ center: { x: 350, y: 150 }, radius: 50, save: true }],
      fallbackRoll: 0
    })
    const moved = await room.move([START, { x: 550, y: 150 }])
    expect(moved.type, JSON.stringify(moved)).toBe('COMMAND_COMMITTED')
    expect((await decision(room)).kind).toBe('ENCOUNTER_SPATIAL_MOVEMENT')
    const paused = await standing(room)
    expect(paused.position.x).toBeGreaterThan(START.x)
    expect(paused.position.x).toBeLessThan(550)
    await expectCancelOnlyOnceChanged(room, MOVE_CHANGED)

    // The walk ended where it paused: the steps taken stand and the rest were never taken.
    const stopped = await standing(room)
    expect(stopped.position).toEqual(paused.position)
    const onward = await room.move(
      [stopped.position, { x: 550, y: 150 }],
      (await stored(room)).version,
      stopped.version
    )
    expect(onward.type, JSON.stringify(onward)).toBe('COMMAND_COMMITTED')
    await failAll(room)
    expect((await standing(room)).position).toEqual({ x: 550, y: 150 })
  }, 60_000)

  it('is cancelled at a reaction’s choice that can’t be declined into the zone beyond it', async () => {
    const room = await movementRoom({
      actors: [hero(), srdCreatureActor({ id: WOLF, creature: reactionWolf })],
      moverActorId: HERO,
      positions: { [HERO]: START, [WOLF]: { x: 150, y: 50 } },
      spatialEffects: [{ center: { x: 550, y: 150 }, radius: 50, save: true }],
      fallbackRoll: 0
    })
    await room.move([START, { x: 750, y: 150 }])
    expect((await decision(room)).snapshot.applicationContext).toMatchObject({
      kind: 'ENCOUNTER_MOVEMENT_REACTION',
      phase: { kind: 'CHOICE' }
    })
    await loseOneHitPoint(room)
    const changed = await stored(room)
    const paused = await standing(room)

    const cancelled = await cancel(room)
    expect(cancelled.type, JSON.stringify(cancelled)).toBe('COMMAND_COMMITTED')
    const after = await stored(room)
    expect(after.pending).toBeNull()
    expect(after.kept).toEqual(changed.kept)
    expect((await standing(room)).position).toEqual(paused.position)
  }, 60_000)
})

describe('damage that waits on the save of a Character that changed', () => {
  it('is cancelled with the damage standing and the Concentration held', async () => {
    const { room, startAction } = await actionRoom({
      actors: [wolf(), hero()],
      ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
      concentration: true,
      concentrationOwnerActorId: HERO,
      concentrationDependentActorIds: [WOLF],
      autoRoll: 'GAME_MASTER',
      rolls: [18]
    })
    await startAction(HERO, ['TARGET_RANGE_UNCHECKED'])
    expect((await decision(room)).kind).toBe('ENCOUNTER_DAMAGE_SAVE_CHECK')
    await expectCancelOnlyOnceChanged(room, DAMAGE_CHANGED)
    expect((await stored(room)).kept.concentrations).toHaveLength(1)
    expect((await readRoomHistory(room.base.stub)).activeEffects.length).toBeGreaterThan(0)
  }, 60_000)
})
