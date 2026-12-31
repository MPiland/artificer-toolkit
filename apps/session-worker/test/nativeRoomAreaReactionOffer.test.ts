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
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { hellishRebuke } from '@artificer-toolkit/source-data/srd/spells/hellish-rebuke.js'
import { magicMissile } from '@artificer-toolkit/source-data/srd/spells/magic-missile.js'
import { scorchingRay } from '@artificer-toolkit/source-data/srd/spells/scorching-ray.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { actionRoom, fireballWolf } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import {
  parseReceiptExecution,
  readActorHitPoints,
  readCharacterHitPoints,
  readPendingApplicationContext,
  readRoomHistory
} from './roomHistoryReads.js'

/**
 * RULES-8: an action that reaches several creatures (a point area, a list of chosen creatures, a
 * list of rays) plans one reaction offer for each creature it attacked or damaged that holds a
 * reaction to that, its one commit queues them (D219), and the room raises them one at a time. The
 * moments and the planner are those of an action at one creature: the SRD Hellish Rebuke answers the
 * damage, and a homebrew spell answers an attack that missed.
 */

const CASTER_ACTOR_ID = testUuid(0x9c0)
const CASTER_ID = testUuid(0x9c1)
const FIRST_ACTOR_ID = testUuid(0x9c2)
const FIRST_ID = testUuid(0x9c3)
const SECOND_ACTOR_ID = testUuid(0x9c4)
const SECOND_ID = testUuid(0x9c5)
const WOLF_ID = testUuid(0x9c6)

/** The point 2.5 feet between the two Characters a Wolf's area is aimed at, 50 feet from the Wolf. */
const BETWEEN = { x: 1200, y: 150 }
const rebuke = { spells: [hellishRebuke], prepared: [hellishRebuke.id] }

/** The SRD spell's cast, answering an attack that missed its caster instead of damage. */
const taunt: SpellAuthored = {
  ...hellishRebuke,
  id: testUuid(0x9c8),
  label: 'Taunt',
  effects: hellishRebuke.effects?.map((effect) => ({
    ...effect,
    invocation: {
      ...effect.invocation,
      reactionTrigger: { kind: 'ATTACK_RESOLVED_ON_SELF' as const, outcome: 'MISS' as const }
    }
  })) as SpellAuthored['effects']
}

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/**
 * A Wolf whose Bite is a 20-foot sphere (a Dexterity save, DC 10, against 1 damage) and two
 * Characters 50 and 55 feet from it, each with Hellish Rebuke prepared.
 */
function areaRoom() {
  const creature = fireballWolf()
  return actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature }),
      characterActor({ id: FIRST_ACTOR_ID, characterId: FIRST_ID }),
      characterActor({ id: SECOND_ACTOR_ID, characterId: SECOND_ID })
    ],
    positions: {
      [FIRST_ACTOR_ID]: { x: 1150, y: 150 },
      [SECOND_ACTOR_ID]: { x: 1250, y: 150 }
    },
    ownerFeatureId: creatureFeature(creature, 'Bite').id,
    characterSpellcasting: rebuke,
    secondCharacter: { characterId: SECOND_ID, spellcasting: rebuke }
  })
}

/**
 * A Character who casts `label` and two Characters 15 and 20 feet from it, each with `held`
 * prepared. Every die the cast rolls shows 1 (a raw die is its face less one).
 */
function listRoom(config: { spell: SpellAuthored; label: string; held?: SpellAuthored }) {
  const held = config.held ?? hellishRebuke
  const spellcasting = { spells: [held], prepared: [held.id] }
  return actionRoom({
    actors: [
      characterActor({ id: CASTER_ACTOR_ID, characterId: CASTER_ID }),
      characterActor({ id: FIRST_ACTOR_ID, characterId: FIRST_ID }),
      characterActor({ id: SECOND_ACTOR_ID, characterId: SECOND_ID })
    ],
    positions: {
      [FIRST_ACTOR_ID]: { x: 450, y: 150 },
      [SECOND_ACTOR_ID]: { x: 550, y: 150 }
    },
    characterSpellcasting: { spells: [config.spell], prepared: [config.spell.id] },
    secondCharacter: { characterId: FIRST_ID, spellcasting },
    thirdCharacter: { characterId: SECOND_ID, spellcasting },
    characterAction: (action) => action.label === config.label,
    rolls: [0],
    fallbackRoll: 0
  })
}
type Room = Awaited<ReturnType<typeof actionRoom>>

/** The reaction offers the room holds for `reactorActorId` under the action `commandId`. */
async function offers(room: Room, commandId: string, reactorActorId: string) {
  const offerId = reactionOfferOccurrenceId(commandId, reactorActorId)
  return (await readRoomHistory(room.room.base.stub)).occurrences.filter(
    ({ id, rootCommandId }) => id === offerId || rootCommandId === reactionOfferCommandId(offerId)
  )
}

/** The state of each Character's one offer under the action `commandId`; null where it has none. */
async function offerStates(room: Room, commandId: string) {
  const states = []
  for (const reactorActorId of [FIRST_ACTOR_ID, SECOND_ACTOR_ID]) {
    const held = await offers(room, commandId, reactorActorId)
    expect(held.length).toBeLessThanOrEqual(1)
    states.push(held[0]?.state ?? null)
  }
  return states
}

async function waiting(room: Room) {
  return (await readRoomHistory(room.room.base.stub)).occurrences.filter(
    ({ state }) => state === 'PENDING' || state === 'QUEUED'
  )
}

/** The pending reaction offer, which is `reactorActorId`'s and answers `attackerActorId`. */
async function offerContext(
  room: Room,
  commandId: string,
  reactorActorId: string,
  attackerActorId: string
) {
  const context = await readPendingApplicationContext(room.room.base.stub)
  if (context.kind !== 'ENCOUNTER_REACTION_OFFER')
    throw new Error(`Expected the reaction offer, got ${context.kind}.`)
  expect(context).toMatchObject({
    parentCommandId: commandId,
    reactorActorId,
    attackerActorId,
    reactionAllowance: { definitionId: DND5E_REACTION_ALLOWANCE_DEFINITION_ID, beforeUsed: 0 }
  })
  expect(context.options.length).toBeGreaterThan(0)
  // The action itself is settled: the offer answers committed damage.
  const history = await readRoomHistory(room.room.base.stub)
  expect(history.occurrences.find(({ id }) => id === context.parentOccurrenceId)).toMatchObject({
    rootCommandId: commandId,
    state: 'COMPLETED'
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

/** Declines the pending offer on the GM's socket, which may answer for any Character. */
async function decline(room: Room) {
  const declined = await room.send(await answerCommand(room, { kind: 'DECLINE' }))
  expect(declined.type, JSON.stringify(declined)).toBe('COMMAND_COMMITTED')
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

async function reactionUsed(room: Room, actorId: string) {
  const row = (await readRoomHistory(room.room.base.stub)).actors.find(({ id }) => id === actorId)
  if (!row) throw new Error('The room holds no such actor.')
  return encounterRuleUsageUsed(readStoredRunActor(row), DND5E_REACTION_ALLOWANCE_DEFINITION_ID)
}

const hitPoints = (room: Room, characterId: string) =>
  readCharacterHitPoints(room.room.base.stub, characterId)

/** The Wolf's area between the Characters; each makes its save with `faces` (a failing 1 unless named). */
async function burst(room: Room, faces: Record<string, number> = {}, again = false) {
  const { command, answer } = await room.startAreaAction(
    BETWEEN,
    again ? ['ACTION_ECONOMY_UNAVAILABLE'] : []
  )
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  // The area's saves, until it settles: the Run's next decision is then an offer's, or none.
  while (
    (await waiting(room)).some(
      ({ state, rootCommandId }) => state === 'PENDING' && rootCommandId === command.commandId
    )
  ) {
    const decision = await room.pendingDecision()
    if (decision.pending.kind !== 'AREA_SAVES') throw new Error('Expected the area saves.')
    const [save] = decision.pending.saves
    if (!save) throw new Error('The area waits on no save.')
    const saved = await room.send(
      room.resolveCommand(decision, {
        kind: 'ENTER_DICE',
        requestId: save.request.requestId,
        rawFaces: [faces[save.actorId] ?? 1],
        rollMode: save.request.rollMode
      })
    )
    expect(saved.type, JSON.stringify(saved)).toBe('COMMAND_COMMITTED')
  }
  return command
}

/** The cast at `chosen`, read against the Scene. */
async function castAt(room: Room, chosen: readonly string[]) {
  const { command, answer } = await room.startActorsAction(chosen, [], true)
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  return command
}

/** Rolls each ray the list still waits on: it meets its target's Armor Class by `margin` (negative misses). */
async function rollRays(room: Room, margin: number) {
  for (;;) {
    const context = await readPendingApplicationContext(room.room.base.stub).catch(() => null)
    if (context?.kind !== 'ENCOUNTER_AREA_ACTION') return
    const [policy] = context.targets.flatMap(({ snapshot, testedJson }) => {
      const inner = snapshot.applicationContext
      return testedJson === undefined && inner.kind === 'ENCOUNTER_ACTION' && inner.d20Policy
        ? [inner.d20Policy]
        : []
    })
    const decision = await room.pendingDecision()
    if (!policy || decision.pending.kind !== 'AREA_SAVES') return
    const [roll] = decision.pending.saves
    if (!roll) return
    const face = policy.dc + margin - policy.modifier
    const answer = await room.send(
      room.resolveCommand(decision, {
        kind: 'ENTER_DICE',
        requestId: roll.request.requestId,
        rawFaces: roll.request.rollMode === 'NORMAL' ? [face] : [face, face],
        rollMode: roll.request.rollMode
      })
    )
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  }
}

describe('the reaction offers of an action that reached several creatures (RULES-8)', () => {
  it('offers each damaged Character its own reaction: one uses it, the other declines, and a spent reaction is not offered again', async () => {
    const room = await areaRoom()
    const wolfBefore = readActorHitPoints(await readRoomHistory(room.room.base.stub), WOLF_ID)
    const [firstBefore, secondBefore] = [
      await hitPoints(room, FIRST_ID),
      await hitPoints(room, SECOND_ID)
    ]
    const command = await burst(room)
    expect(await hitPoints(room, FIRST_ID)).toBe(firstBefore - 1)
    expect(await hitPoints(room, SECOND_ID)).toBe(secondBefore - 1)
    // One offer each from the one commit: the first is the Run's decision, the second waits its turn.
    expect(await offerStates(room, command.commandId)).toEqual(['PENDING', 'QUEUED'])

    // The first Character's player casts the spell at the Wolf.
    const context = await offerContext(room, command.commandId, FIRST_ACTOR_ID, WOLF_ID)
    const [option] = context.options
    if (!option) throw new Error('The offer has no option.')
    const reactionCommandId = systemTriggerCommandId(
      command.commandId,
      FIRST_ACTOR_ID,
      option.actionId
    )
    const used = await room.sendAsPlayer(
      await answerCommand(room, { kind: 'OPTION', optionId: option.optionId })
    )
    expect(used.type, JSON.stringify(used)).toBe('COMMAND_COMMITTED')
    // The Wolf fails its save, then the spell's damage dice are entered; the second offer waits.
    let dealt = 0
    for (;;) {
      const [pending] = (await waiting(room)).filter(({ state }) => state === 'PENDING')
      if (pending?.rootCommandId !== reactionCommandId) break
      const decision = await room.pendingDecision()
      if (decision.pending.kind === 'D20_EVIDENCE') {
        const { requestId, rollMode } = decision.pending.request
        const rolled = await room.resolve(decision, {
          kind: 'ENTER_DICE',
          requestId,
          rawFaces: rollMode === 'NORMAL' ? [1] : [1, 1],
          rollMode
        })
        expect(rolled.type, JSON.stringify(rolled)).toBe('COMMAND_COMMITTED')
        continue
      }
      if (decision.pending.kind !== 'ACTION_OUTCOME_EVIDENCE')
        throw new Error(`Expected the spell's damage dice, got ${decision.pending.kind}.`)
      const { requestId, min } = decision.pending.request
      const entered = await room.resolve(decision, { kind: 'ENTER_INTEGER', requestId, value: min })
      expect(entered.type, JSON.stringify(entered)).toBe('COMMAND_COMMITTED')
      dealt += min
    }
    expect(dealt).toBeGreaterThan(0)
    expect(readActorHitPoints(await readRoomHistory(room.room.base.stub), WOLF_ID)).toBe(
      wolfBefore - dealt
    )
    expect(await reactionUsed(room, FIRST_ACTOR_ID)).toBe(1)

    // The second Character's offer is raised next, and its player declines it.
    expect(await offerStates(room, command.commandId)).toEqual(['COMPLETED', 'PENDING'])
    await offerContext(room, command.commandId, SECOND_ACTOR_ID, WOLF_ID)
    const declined = await room.sendAsPlayer(
      await answerCommand(room, { kind: 'DECLINE' }),
      'OTHER_PLAYER'
    )
    expect(declined.type, JSON.stringify(declined)).toBe('COMMAND_COMMITTED')
    expect(await offerStates(room, command.commandId)).toEqual(['COMPLETED', 'COMPLETED'])
    expect(await offerAnswers(room)).toMatchObject([
      { reactorActorId: FIRST_ACTOR_ID, child: { commandId: reactionCommandId } },
      { reactorActorId: SECOND_ACTOR_ID, selectedOptionId: null, child: null }
    ])
    expect(await reactionUsed(room, SECOND_ACTOR_ID)).toBe(0)
    expect(await waiting(room)).toEqual([])

    // The same area again that round: the first Character's reaction is spent, the second's is not.
    const again = await burst(room, {}, true)
    expect(await hitPoints(room, FIRST_ID)).toBe(firstBefore - 2)
    expect(await offerStates(room, again.commandId)).toEqual([null, 'PENDING'])
    await offerContext(room, again.commandId, SECOND_ACTOR_ID, WOLF_ID)
  }, 120000)

  it('offers nothing to a Character the area did not damage', async () => {
    const room = await areaRoom()
    const firstBefore = await hitPoints(room, FIRST_ID)
    const command = await burst(room, { [FIRST_ACTOR_ID]: 20 })
    expect(await hitPoints(room, FIRST_ID)).toBe(firstBefore)
    expect(await offerStates(room, command.commandId)).toEqual([null, 'PENDING'])
    await decline(room)
    expect(await waiting(room)).toEqual([])

    // Every save made: no damage, no offer.
    const saved = await areaRoom()
    const none = await burst(saved, { [FIRST_ACTOR_ID]: 20, [SECOND_ACTOR_ID]: 20 })
    expect(await offerStates(saved, none.commandId)).toEqual([null, null])
    expect(await waiting(saved)).toEqual([])
  }, 120000)

  it('queues the offers once when the settling answer is sent twice or retried', async () => {
    const room = await areaRoom()
    const { command, answer } = await room.startAreaAction(BETWEEN)
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    // Every save but the last, whose answer settles the area.
    let settling: ReturnType<typeof room.resolveCommand> | null = null
    while (!settling) {
      const decision = await room.pendingDecision()
      if (decision.pending.kind !== 'AREA_SAVES') throw new Error('Expected the area saves.')
      const [save, ...others] = decision.pending.saves
      if (!save) throw new Error('The area waits on no save.')
      const resolve = room.resolveCommand(decision, {
        kind: 'ENTER_DICE',
        requestId: save.request.requestId,
        rawFaces: [1],
        rollMode: save.request.rollMode
      })
      if (others.length === 0) settling = resolve
      else expect((await room.send(resolve)).type).toBe('COMMAND_COMMITTED')
    }
    const first = await room.send(settling)
    expect(first.type, JSON.stringify(first)).toBe('COMMAND_COMMITTED')
    expect(await offerStates(room, command.commandId)).toEqual(['PENDING', 'QUEUED'])
    const settled = await readRoomHistory(room.room.base.stub)

    // The same command again is answered from its receipt, and writes nothing.
    const replayed = await room.send(settling)
    expect(replayed.type, JSON.stringify(replayed)).toBe('COMMAND_COMMITTED')
    // A retry under a new command id meets a settled area, and is refused.
    const retried = await room.send({ ...settling, commandId: crypto.randomUUID() })
    expect(retried.type, JSON.stringify(retried)).not.toBe('COMMAND_COMMITTED')
    const after = await readRoomHistory(room.room.base.stub)
    expect(after.occurrences).toEqual(settled.occurrences)
    expect(await offerStates(room, command.commandId)).toEqual(['PENDING', 'QUEUED'])
  }, 120000)

  it('offers one reaction to a Character several rays hit, and none when every ray misses', async () => {
    const room = await listRoom({ spell: scorchingRay, label: 'Scorching Ray (2nd level)' })
    const before = await hitPoints(room, FIRST_ID)
    const command = await castAt(room, [FIRST_ACTOR_ID, FIRST_ACTOR_ID])
    await rollRays(room, 0)
    expect(await hitPoints(room, FIRST_ID)).toBeLessThan(before)
    expect(await offerStates(room, command.commandId)).toEqual(['PENDING', null])
    await offerContext(room, command.commandId, FIRST_ACTOR_ID, CASTER_ACTOR_ID)
    await decline(room)
    expect(await waiting(room)).toEqual([])

    const missed = await listRoom({ spell: scorchingRay, label: 'Scorching Ray (2nd level)' })
    const none = await castAt(missed, [FIRST_ACTOR_ID, FIRST_ACTOR_ID])
    await rollRays(missed, -1)
    expect(await hitPoints(missed, FIRST_ID)).toBe(before)
    expect(await offerStates(missed, none.commandId)).toEqual([null, null])
    expect(await waiting(missed)).toEqual([])
  }, 120000)

  it('offers a reaction to an attack that missed once to a Character several rays missed', async () => {
    const room = await listRoom({
      spell: scorchingRay,
      label: 'Scorching Ray (2nd level)',
      held: taunt
    })
    const command = await castAt(room, [FIRST_ACTOR_ID, SECOND_ACTOR_ID, FIRST_ACTOR_ID])
    await rollRays(room, -1)
    expect(await offerStates(room, command.commandId)).toEqual(['PENDING', 'QUEUED'])
    await offerContext(room, command.commandId, FIRST_ACTOR_ID, CASTER_ACTOR_ID)
    await decline(room)
    await offerContext(room, command.commandId, SECOND_ACTOR_ID, CASTER_ACTOR_ID)

    // The rays hit: the reaction answers no hit.
    const hit = await listRoom({
      spell: scorchingRay,
      label: 'Scorching Ray (2nd level)',
      held: taunt
    })
    const none = await castAt(hit, [FIRST_ACTOR_ID, FIRST_ACTOR_ID])
    await rollRays(hit, 0)
    expect(await offerStates(hit, none.commandId)).toEqual([null, null])
  }, 120000)

  it('offers each Character a caster’s chosen list damaged one reaction, however many darts struck it', async () => {
    const room = await listRoom({ spell: magicMissile, label: 'Magic Missile (1st level)' })
    const [firstBefore, secondBefore] = [
      await hitPoints(room, FIRST_ID),
      await hitPoints(room, SECOND_ID)
    ]
    const command = await castAt(room, [FIRST_ACTOR_ID, SECOND_ACTOR_ID, FIRST_ACTOR_ID])
    // 1d4 + 1 a dart, each die showing 1.
    expect(await hitPoints(room, FIRST_ID)).toBe(firstBefore - 4)
    expect(await hitPoints(room, SECOND_ID)).toBe(secondBefore - 2)
    expect(await offerStates(room, command.commandId)).toEqual(['PENDING', 'QUEUED'])
    await offerContext(room, command.commandId, FIRST_ACTOR_ID, CASTER_ACTOR_ID)
    await decline(room)
    await offerContext(room, command.commandId, SECOND_ACTOR_ID, CASTER_ACTOR_ID)
    await decline(room)
    expect(await offerStates(room, command.commandId)).toEqual(['COMPLETED', 'COMPLETED'])
    expect(await waiting(room)).toEqual([])
  }, 120000)
})
