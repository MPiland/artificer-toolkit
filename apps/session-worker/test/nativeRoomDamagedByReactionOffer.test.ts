import { runInDurableObject } from 'cloudflare:test'
import { readStoredRunActor } from '@artificer-toolkit/encounter-persistence/actorProjectionFacts'
import { encounterRuleUsageUsed } from '@artificer-toolkit/rules-runtime/encounterActorState'
import {
  reactionOfferCommandId,
  reactionOfferOccurrenceId,
  systemTriggerCommandId
} from '@artificer-toolkit/rules-runtime/encounterSystemTrigger'
import { DND5E_REACTION_ALLOWANCE_DEFINITION_ID } from '@artificer-toolkit/rules-runtime/systems/dnd5e/identity'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { hellishRebuke } from '@artificer-toolkit/source-data/srd/spells/hellish-rebuke.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { actionRoom, biteWolf, type ActionRoomConfig } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import {
  parseReceiptExecution,
  readActorHitPoints,
  readPendingApplicationContext,
  readRoomHistory
} from './roomHistoryReads.js'

/**
 * RULES-8: an action at one Character that damages it plans the offer of a reaction the Character
 * holds to being damaged by a creature, its commit queues it (D219), and the room raises it as the
 * Run's next decision. The trigger is the authored one: the SRD Hellish Rebuke (a damaging creature
 * the Character sees within 60 feet) and a homebrew spell with other terms take the same path. The
 * reaction is cast at the creature that dealt the damage.
 */

const ATTACKER_ID = testUuid(0x9a0)
const REACTOR_ACTOR_ID = testUuid(0x9a1)
const REACTOR_ID = testUuid(0x9a2)

/** The Wolf's Bite as an attack (+4) and as a Dexterity save (DC 10), each for 1 damage at any range. */
const attackBite = biteWolf('ATTACK', { ranged: true })
const saveBite = biteWolf('SAVE')
/** The save Bite with no save: it deals its damage when used. */
const automaticBite = creatureAuthoredDtoSchema.parse({
  ...saveBite,
  features: saveBite.features?.map((feature) =>
    feature.label !== 'Bite'
      ? feature
      : {
          ...feature,
          effects: feature.effects?.map((effect) => {
            const { savingThrow: _save, ...invocation } = effect.invocation as Record<
              string,
              unknown
            >
            return {
              ...effect,
              invocation: { ...invocation, triggerCode: 'ACTIVATED' },
              paths: effect.paths.map((path) => ({ ...path, pathCode: 'ON_USE' }))
            }
          })
        }
  )
})

/** The SRD spell answering any creature that damages its caster, seen or not, at any distance. */
const spite: SpellAuthored = {
  ...hellishRebuke,
  id: testUuid(0x9a8),
  label: 'Spite',
  effects: hellishRebuke.effects?.map((effect) => ({
    ...effect,
    invocation: { ...effect.invocation, reactionTrigger: { kind: 'DAMAGED_BY_CREATURE' as const } }
  })) as SpellAuthored['effects']
}

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** A Wolf whose Bite is used on a Character 5 feet away (or at `reactorX` along the row) that has the spell prepared. */
function damagedRoom(
  input: {
    creature?: typeof attackBite
    spell?: SpellAuthored
    reactorX?: number
    sceneOverrides?: ActionRoomConfig['sceneOverrides']
    /** The Character has already used its reaction this round. */
    reactionSpent?: boolean
  } = {}
) {
  const { creature = attackBite, spell = hellishRebuke } = input
  const reactor = characterActor({ id: REACTOR_ACTOR_ID, characterId: REACTOR_ID })
  return actionRoom({
    actors: [
      srdCreatureActor({ id: ATTACKER_ID, creature }),
      input.reactionSpent
        ? { ...reactor, resources: { ruleUsage: { [DND5E_REACTION_ALLOWANCE_DEFINITION_ID]: 1 } } }
        : reactor
    ],
    positions: { [REACTOR_ACTOR_ID]: { x: input.reactorX ?? 250, y: 150 } },
    ownerFeatureId: creatureFeature(creature, 'Bite').id,
    characterSpellcasting: { spells: [spell], prepared: [spell.id] },
    sceneOverrides: input.sceneOverrides
  })
}
type Room = Awaited<ReturnType<typeof damagedRoom>>

/** Answers the room's pending d20 with `face`. */
async function rollD20(room: Room, face: number) {
  const decision = await room.pendingDecision()
  if (decision.pending.kind !== 'D20_EVIDENCE')
    throw new Error(`Expected a d20 prompt, got ${decision.pending.kind}.`)
  const { requestId, rollMode } = decision.pending.request
  const rolled = await room.resolve(decision, {
    kind: 'ENTER_DICE',
    requestId,
    rawFaces: rollMode === 'NORMAL' ? [face] : [face, face],
    rollMode
  })
  expect(rolled.type, JSON.stringify(rolled)).toBe('COMMAND_COMMITTED')
  return decision
}

/**
 * The Bite at the Character. Its d20 (the Wolf's attack roll, or the Character's save) shows `face`;
 * the automatic Bite rolls none.
 */
async function bite(room: Room, face: number | null) {
  const started = await room.startAction(REACTOR_ACTOR_ID, [], room.sceneContext())
  expect(started.answer.type, JSON.stringify(started.answer)).toBe('COMMAND_COMMITTED')
  if (face !== null) await rollD20(room, face)
  return started.command
}

/** The reaction offers the room holds, whatever their state. */
async function offers(room: Room, biteCommandId: string) {
  const offerId = reactionOfferOccurrenceId(biteCommandId, REACTOR_ACTOR_ID)
  return (await readRoomHistory(room.room.base.stub)).occurrences.filter(
    ({ id, rootCommandId }) => id === offerId || rootCommandId === reactionOfferCommandId(offerId)
  )
}

async function pendingOccurrences(room: Room) {
  return (await readRoomHistory(room.room.base.stub)).occurrences.filter(
    ({ state }) => state === 'PENDING' || state === 'QUEUED'
  )
}

/** The room holds no reaction offer and waits on nothing. */
async function expectNoOffer(room: Room, biteCommandId: string) {
  expect(await offers(room, biteCommandId)).toEqual([])
  expect(await pendingOccurrences(room)).toEqual([])
}

/** The pending reaction offer, which answers the Wolf. */
async function offerContext(room: Room, biteCommandId: string) {
  const [offer, ...others] = await offers(room, biteCommandId)
  expect(others).toEqual([])
  expect(offer).toMatchObject({
    id: reactionOfferOccurrenceId(biteCommandId, REACTOR_ACTOR_ID),
    state: 'PENDING'
  })
  const context = await readPendingApplicationContext(room.room.base.stub)
  if (context.kind !== 'ENCOUNTER_REACTION_OFFER')
    throw new Error(`Expected the reaction offer, got ${context.kind}.`)
  expect(context).toMatchObject({
    parentCommandId: biteCommandId,
    reactorActorId: REACTOR_ACTOR_ID,
    attackerActorId: ATTACKER_ID,
    reactionAllowance: { definitionId: DND5E_REACTION_ALLOWANCE_DEFINITION_ID, beforeUsed: 0 }
  })
  return context
}

/** The command that answers the room's pending reaction offer with `resolution`. */
async function answerCommand(room: Room, resolution: Record<string, unknown>) {
  const offer = (await readRoomHistory(room.room.base.stub)).occurrences.find(
    ({ state }) => state === 'PENDING'
  )
  if (!offer) throw new Error('No reaction offer is pending.')
  return {
    type: 'RESOLVE_RULE_OCCURRENCE',
    encounterId: room.room.encounterId,
    commandId: crypto.randomUUID(),
    expectedVersion: await room.version(),
    correlationId: null,
    occurrenceId: offer.id,
    expectedOccurrenceVersion: offer.version,
    resolution
  }
}

/** The answers the room holds to reaction offers, as their receipts record them. */
async function offerAnswers(room: Room) {
  return (await readRoomHistory(room.room.base.stub)).receipts.flatMap((receipt) => {
    const execution = parseReceiptExecution(receipt)
    return 'applicationOutputs' in execution &&
      execution.applicationOutputs.kind === 'REACTION_OFFER_ANSWER'
      ? [execution.applicationOutputs]
      : []
  })
}

/** The Character's play state as the room stores it. */
function reactorPlay(room: Room) {
  return runInDurableObject(room.room.base.stub, (_instance, context) => {
    const row = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((candidate) => candidate.characterId === REACTOR_ID)
    if (!row) throw new Error('Missing room Character play state.')
    return { play: readCharacterPlay(row), streamVersion: row.streamVersion }
  })
}

const wolfHitPoints = async (room: Room) =>
  readActorHitPoints(await readRoomHistory(room.room.base.stub), ATTACKER_ID)

describe('the reaction offer of an action that damaged its holder (RULES-8)', () => {
  it.each([
    ['an attack that hits', attackBite, 19],
    ['a save the Character fails', saveBite, 1],
    ['damage that needs no roll', automaticBite, null]
  ])('is raised for the Character after %s', async (_source, creature, face) => {
    const room = await damagedRoom({ creature })
    const before = (await reactorPlay(room)).play.hitpoints.current
    const command = await bite(room, face)
    expect((await reactorPlay(room)).play.hitpoints.current).toBe(before - 1)

    const context = await offerContext(room, command.commandId)
    expect(context.options.map(({ label }) => label)).toEqual(
      context.options.map(() => expect.stringContaining('Hellish Rebuke'))
    )
    expect(context.options.length).toBeGreaterThan(0)
    // The action itself is settled: the offer answers committed damage.
    const history = await readRoomHistory(room.room.base.stub)
    expect(history.occurrences.find(({ id }) => id === context.parentOccurrenceId)).toMatchObject({
      rootCommandId: command.commandId,
      state: 'COMPLETED'
    })
  })

  it('casts the spell at the Wolf when the Character’s player uses it, spending the reaction and a slot', async () => {
    const room = await damagedRoom()
    const wolfBefore = await wolfHitPoints(room)
    const command = await bite(room, 19)
    const context = await offerContext(room, command.commandId)
    const [option] = context.options
    if (!option) throw new Error('The offer has no option.')
    const reactionCommandId = systemTriggerCommandId(
      command.commandId,
      REACTOR_ACTOR_ID,
      option.actionId
    )
    const answered = await room.sendAsPlayer(
      await answerCommand(room, { kind: 'OPTION', optionId: option.optionId })
    )
    expect(answered.type, JSON.stringify(answered)).toBe('COMMAND_COMMITTED')
    expect(await offerAnswers(room)).toMatchObject([
      {
        reactorActorId: REACTOR_ACTOR_ID,
        attackerActorId: ATTACKER_ID,
        child: { commandId: reactionCommandId }
      }
    ])

    // The Wolf fails its Dexterity save, then the spell's damage dice are entered.
    const save = await rollD20(room, 1)
    expect(save.occurrence.rootCommandId).toBe(reactionCommandId)
    let dealt = 0
    while ((await pendingOccurrences(room)).length > 0) {
      const damage = await room.pendingDecision()
      expect(damage.occurrence.rootCommandId).toBe(reactionCommandId)
      if (damage.pending.kind !== 'ACTION_OUTCOME_EVIDENCE')
        throw new Error(`Expected the spell's damage dice, got ${damage.pending.kind}.`)
      const { requestId, min } = damage.pending.request
      const entered = await room.resolve(damage, { kind: 'ENTER_INTEGER', requestId, value: min })
      expect(entered.type, JSON.stringify(entered)).toBe('COMMAND_COMMITTED')
      dealt += min
    }
    expect(dealt).toBeGreaterThan(0)
    expect(await wolfHitPoints(room)).toBe(wolfBefore - dealt)
    const history = await readRoomHistory(room.room.base.stub)
    expect(history.commands.find(({ commandId }) => commandId === reactionCommandId)).toMatchObject(
      { commandType: 'RESOLVE_ACTION' }
    )
    expect((await reactorPlay(room)).play.spellSlots).toEqual([
      expect.objectContaining({ used: 1 })
    ])
    const reactorRow = history.actors.find(({ id }) => id === REACTOR_ACTOR_ID)
    if (!reactorRow) throw new Error('The room holds no reactor.')
    expect(
      encounterRuleUsageUsed(readStoredRunActor(reactorRow), DND5E_REACTION_ALLOWANCE_DEFINITION_ID)
    ).toBe(1)
  })

  it('settles a declined offer with no cast', async () => {
    const room = await damagedRoom()
    const wolfBefore = await wolfHitPoints(room)
    const command = await bite(room, 19)
    await offerContext(room, command.commandId)
    const declined = await room.sendAsPlayer(await answerCommand(room, { kind: 'DECLINE' }))
    expect(declined.type, JSON.stringify(declined)).toBe('COMMAND_COMMITTED')

    const [offer] = await offers(room, command.commandId)
    expect(offer).toMatchObject({ state: 'COMPLETED', version: 1 })
    expect(await offerAnswers(room)).toMatchObject([{ selectedOptionId: null, child: null }])
    expect(await pendingOccurrences(room)).toEqual([])
    expect(await wolfHitPoints(room)).toBe(wolfBefore)
    expect((await reactorPlay(room)).play.spellSlots ?? []).toEqual([])
  })

  it('offers nothing when the Wolf is farther than the spell names', async () => {
    // 65 feet along the row.
    const room = await damagedRoom({ reactorX: 1450 })
    await expectNoOffer(room, (await bite(room, 19)).commandId)
  })

  it('offers nothing to a Character that cannot see the Wolf', async () => {
    const room = await damagedRoom({
      sceneOverrides: { ambientIllumination: 'ORDINARY_DARKNESS' }
    })
    await expectNoOffer(room, (await bite(room, 19)).commandId)
  })

  it('offers nothing to a Character whose reaction is already spent', async () => {
    const room = await damagedRoom({ reactionSpent: true })
    await expectNoOffer(room, (await bite(room, 19)).commandId)
  })

  it.each([
    ['an attack that misses', attackBite, 1],
    ['a save the Character makes', saveBite, 20]
  ])('offers nothing after %s, which deals no damage', async (_source, creature, face) => {
    const room = await damagedRoom({ creature })
    const before = (await reactorPlay(room)).play.hitpoints.current
    await expectNoOffer(room, (await bite(room, face)).commandId)
    expect((await reactorPlay(room)).play.hitpoints.current).toBe(before)
  })

  it('is raised when temporary hit points absorb all the damage', async () => {
    const room = await damagedRoom()
    const { play, streamVersion } = await reactorPlay(room)
    const editId = crypto.randomUUID()
    const edited = await room.room.send(editId, {
      scope: 'CHARACTER_SHEET',
      characterId: REACTOR_ID,
      encounterId: room.room.encounterId,
      command: {
        type: 'SET_HIT_POINTS',
        temp: 5,
        commandId: editId,
        expectedVersion: streamVersion
      }
    })
    expect(edited.type, JSON.stringify(edited)).toBe('COMMAND_COMMITTED')

    const command = await bite(room, 19)
    expect((await reactorPlay(room)).play.hitpoints).toMatchObject({
      current: play.hitpoints.current,
      temp: 4
    })
    await offerContext(room, command.commandId)
  })

  it('offers a homebrew spell by its own terms: any damaging creature, unseen and far away', async () => {
    const room = await damagedRoom({
      spell: spite,
      reactorX: 750,
      sceneOverrides: { ambientIllumination: 'ORDINARY_DARKNESS' }
    })
    const context = await offerContext(room, (await bite(room, 19)).commandId)
    expect(context.options.length).toBeGreaterThan(0)

    const missed = await damagedRoom({ spell: spite })
    await expectNoOffer(missed, (await bite(missed, 1)).commandId)
  })

  it('holds a homebrew spell to the distance its trigger names, inside the spell’s own range', async () => {
    const near: SpellAuthored = {
      ...spite,
      effects: spite.effects?.map((effect) => ({
        ...effect,
        invocation: {
          ...effect.invocation,
          reactionTrigger: {
            kind: 'DAMAGED_BY_CREATURE' as const,
            damagerWithin: { amount: 10, unit: 'FEET' }
          }
        }
      })) as SpellAuthored['effects']
    }
    // The Wolf is 30 feet away, then 10.
    const far = await damagedRoom({ spell: near, reactorX: 750 })
    await expectNoOffer(far, (await bite(far, 19)).commandId)
    const close = await damagedRoom({ spell: near, reactorX: 350 })
    await offerContext(close, (await bite(close, 19)).commandId)
  })
})
