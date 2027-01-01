import { projectNativeConcentrationPending } from '@artificer-toolkit/encounter-persistence/concentrationPending'
import { readPendingSnapshot } from '@artificer-toolkit/encounter-persistence/pendingSnapshots'
import { featureChargeUsed } from '@artificer-toolkit/rules-runtime/encounterActorState'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { projectEncounterSpatialOccurrenceSummary } from '@artificer-toolkit/rules-runtime/encounterSpatialOccurrenceSummary'
import { projectNativeTurnPending } from '@artificer-toolkit/rules-runtime/encounterTurnPending'
import { failedSaveSuccessGrant } from '@artificer-toolkit/rules-runtime/testing/failedSaveSuccess'
import { plannedTimedCondition } from '@artificer-toolkit/rules-runtime/testing/plannedTimedCondition'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import type { EffectFailedSaveChoiceDto } from '@artificer-toolkit/schema/shared/ruleExecutionFailedSaveChoice'
import type {
  CreatureAuthored,
  EquipmentAuthored
} from '@artificer-toolkit/shared/subjects/authored'
import { ancientRedDragon } from '@artificer-toolkit/source-data/srd/creatures/ancient-red-dragon.js'
import { caltropsBagOf20 } from '@artificer-toolkit/source-data/srd/equipment/caltrops-bag-of-20.js'
import { phantasmalKiller } from '@artificer-toolkit/source-data/srd/spells/phantasmal-killer.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { legendaryWolf, plainWolf } from '../src/testing/movementPlannerFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import { actionRoom, biteWolf } from './actionRoomFixture.js'
import { readLegendaryChoice, respondToLegendaryChoice } from './legendaryRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readPendingFailedSavePin, readRoomHistory } from './roomHistoryReads.js'
import { seededSrdCreature } from './seededSrdCreature.js'

/**
 * RULES-9.T11: a save a turn itself asks for, from an effect the creature holds or a zone it stands in,
 * is offered the same choice as an action's save when it fails.
 */

const WOLF = testUuid(0x3e00)
const HERO = testUuid(0x3e01)
const HERO_CHARACTER = testUuid(0x3e02)
const FIRST_EFFECT = testUuid(0x3e03)
const SECOND_EFFECT = testUuid(0x3e04)
const START = { x: 150, y: 150 }

afterEach(closeTrackedSockets)

/** A homebrew class feature whose uses turn failed saves into successes. */
const willFeature = (part: number, label: string, amount: number): ClassFeature => ({
  id: testUuid(part),
  label,
  description: 'When you fail a saving throw, you can succeed instead.',
  availableAtLevel: 1,
  order: part,
  attributes: ['LIMITED_USE'],
  charges: {
    id: testUuid(part + 1),
    limitKind: 'FIXED_AMOUNT',
    scalingKind: 'NONE',
    resetKind: 'LONG_REST',
    amount
  },
  grants: { modifiers: [failedSaveSuccessGrant(testUuid(part + 2))] }
})
const ironWill = willFeature(0x3e10, 'Iron Will', 2)

const hero = () => ({
  ...characterActor({ id: HERO, characterId: HERO_CHARACTER }),
  disposition: 'FRIENDLY' as const,
  snapshot: { kind: 'CHARACTER' as const, id: HERO_CHARACTER, systemId: srdSystemRecord.id }
})
const wolf = () => srdCreatureActor({ id: WOLF, creature: legendaryWolf })

type ActionRoom = Awaited<ReturnType<typeof actionRoom>>

/** The first actor holds `effectIds`, each of whose Wisdom saves at its turn end costs it 4d10 when failed. */
const frightened = (
  actors: Parameters<typeof actionRoom>[0]['actors'],
  effectIds: readonly string[],
  config: Partial<Parameters<typeof actionRoom>[0]> = {}
) =>
  actionRoom({
    actors,
    characterClassFeatures: [ironWill],
    playerControlledActorIds: [HERO],
    ...(actors[0]!.id === WOLF
      ? { ownerFeatureId: creatureFeature(legendaryWolf, 'Bite').id }
      : { characterAction: () => true }),
    fallbackRoll: 0,
    seed: async ({ effects, encounterId, occurredAt }) => {
      for (const id of effectIds) {
        const planned = plannedTimedCondition({
          encounterId,
          sourceActorId: actors[1]!.id,
          holderActorId: actors[0]!.id,
          spell: phantasmalKiller,
          lifetimeScope: 'ENCOUNTER'
        })
        await effects.create({
          id,
          owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: actors[0]!.id },
          definition: planned.definition,
          lifecycle: planned.lifecycle,
          occurredAt
        })
      }
    },
    ...config
  })

function stored({ room }: ActionRoom) {
  return runInDurableObject(room.base.stub, async (_instance, context) => {
    const store = new RoomEncounterStore(context.storage)
    const [run] = store.documents('encounterRuns')
    if (!run) throw new Error('The room holds no Run.')
    const occurrence = store
      .documents('encounterRuleOccurrences')
      .find(({ state }) => state === 'PENDING')
    const play = store
      .documents('characterPlayStates')
      .find(({ characterId }) => characterId === HERO_CHARACTER)
    const creature = store.documents('encounterRunActors').find(({ id }) => id === WOLF)
    return {
      version: run.version,
      currentActorId: (JSON.parse(run.stateJson) as { currentActorId: string }).currentActorId,
      occurrence,
      snapshot: occurrence ? await readPendingSnapshot({ db: store.store }, occurrence) : null,
      sheet: play && {
        version: play.streamVersion,
        hitPoints: readCharacterPlay(play).hitpoints.current,
        deathSaves: readCharacterPlay(play).hitpoints.deathSaves,
        conditions: readCharacterPlay(play).conditions ?? [],
        used: readCharacterPlay(play).resourceUsage.map(({ used }) => used)
      },
      creature:
        creature &&
        (JSON.parse(creature.stateJson) as {
          currentHitPoints: number
          resources: Record<string, unknown>
        }),
      concentrations: store.documents('encounterMaintainedEffectStates').length,
      effectIds: [
        ...store.documents('characterActiveRuleEffects'),
        ...store.documents('encounterActiveRuleEffects')
      ].map(({ id }) => id)
    }
  })
}

const committed = (answer: { type: string }) =>
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

/** The decision the Run waits on, as its controller reads it. */
async function waitingDecision(room: ActionRoom) {
  const { version, occurrence, snapshot } = await stored(room)
  if (!occurrence || !snapshot) throw new Error('Nothing waits on a decision.')
  const pending = snapshot.applicationContext.kind.startsWith('ENCOUNTER_TURN_')
    ? projectNativeTurnPending({
        gameSystemId: srdSystemRecord.id,
        snapshot,
        occurrenceId: occurrence.id,
        occurrenceVersion: occurrence.version,
        encounterVersion: version
      })
    : snapshot.applicationContext.kind === 'ENCOUNTER_DAMAGE_SAVE_CHECK'
      ? projectNativeConcentrationPending(occurrence, snapshot)
      : projectEncounterSpatialOccurrenceSummary(
          {
            id: occurrence.id,
            version: occurrence.version,
            state: 'PENDING',
            pendingSnapshot: snapshot
          },
          version,
          { controlledActorIds: new Set([HERO, WOLF]), isOwner: true }
        ).pending
  if (!pending) throw new Error('The decision is nobody’s to answer.')
  return { encounterVersion: version, occurrence, pending }
}

type Decision = Awaited<ReturnType<typeof waitingDecision>>

const answerCommand = (
  { room }: ActionRoom,
  { encounterVersion, occurrence }: Decision,
  resolution: Record<string, unknown>
) => ({
  type: 'RESOLVE_RULE_OCCURRENCE',
  encounterId: room.encounterId,
  commandId: crypto.randomUUID(),
  expectedVersion: encounterVersion,
  correlationId: null,
  occurrenceId: occurrence.id,
  expectedOccurrenceVersion: occurrence.version,
  resolution
})
const answer = (room: ActionRoom, decision: Decision, resolution: Record<string, unknown>) =>
  room.send(answerCommand(room, decision, resolution))

/** Rolls `face` for the die the Run waits on. */
async function roll(room: ActionRoom, face: number) {
  const decision = await waitingDecision(room)
  const { pending } = decision
  if (pending.kind !== 'D20_EVIDENCE') throw new Error(`Expected a save, got ${pending.kind}.`)
  committed(
    await answer(room, decision, {
      kind: 'ENTER_DICE',
      requestId: pending.request.requestId,
      rawFaces: [face],
      rollMode: pending.request.rollMode
    })
  )
}

async function offer(room: ActionRoom) {
  const decision = await waitingDecision(room)
  const { pending } = decision
  if (pending.kind !== 'FAILED_SAVE_CHOICE')
    throw new Error(`Expected the failed-save choice, got ${pending.kind}.`)
  return { decision, pending, use: { kind: 'OPTION', optionId: pending.options[0]!.optionId } }
}

/** The Sheet pool a waiting failed save was offered. */
function offeredPoolId({
  failedSaveChoice
}: {
  failedSaveChoice?: EffectFailedSaveChoiceDto | undefined
}) {
  const source = failedSaveChoice?.pin.options[0]!.source
  if (source?.kind !== 'CHARACTER_POOL') throw new Error('No pool was offered.')
  return source.poolId
}

/** A use spent, or hit points lost, by hand on the Character's Sheet. */
async function onSheet({ room }: ActionRoom, version: number, command: Record<string, unknown>) {
  const commandId = crypto.randomUUID()
  committed(
    await room.send(commandId, {
      scope: 'CHARACTER_SHEET',
      characterId: HERO_CHARACTER,
      encounterId: room.encounterId,
      command: { ...command, commandId, expectedVersion: version }
    })
  )
}

/** Spends by hand every use the waiting save was offered, then answers with it: what the prompt and the answer say. */
async function answerEmptied(room: ActionRoom) {
  const { decision, pending, use } = await offer(room)
  await onSheet(room, (await stored(room)).sheet!.version, {
    type: 'USE_RESOURCE',
    resourceGrantId: offeredPoolId({
      failedSaveChoice: {
        pin: await readPendingFailedSavePin(room.room.base.stub),
        decision: null
      }
    }),
    amount: pending.options[0]!.remaining
  })
  const answered = await answer(room, decision, use)
  committed(answered)
  // A walk's answer sends its Scene change first, then the Encounter result.
  const gone = await vi.waitFor(() => {
    const result = room.room.base.messages

      .find(
        (message) =>
          message.type === 'COMMAND_COMMITTED' &&
          message.commandId === answered.commandId &&
          message.delta?.scope === 'ENCOUNTER'
      )
    if (result?.type !== 'COMMAND_COMMITTED' || result.delta?.scope !== 'ENCOUNTER')
      throw new Error('The room has not sent the Encounter result.')
    return result.delta.result.failedSaveUseGone
  })
  return { saveAbility: pending.saveAbility, gone }
}

describe('a save an effect asks for at its holder’s turn end', () => {
  it('names the save’s ability, and says so when the use it picks is gone', async () => {
    const room = await frightened([hero(), wolf()], [FIRST_EFFECT])
    await room.advanceTurn()
    await roll(room, 1)
    expect(await answerEmptied(room)).toEqual({ saveAbility: 'WISDOM', gone: 'Iron Will' })
  }, 60_000)

  it('is offered to a Character’s player, who succeeds and spends the use', async () => {
    const room = await frightened([hero(), wolf()], [FIRST_EFFECT])
    const before = await stored(room)
    await room.advanceTurn()
    await roll(room, 1)

    const { decision, pending, use } = await offer(room)
    expect(pending).toMatchObject({
      targetActorId: HERO,
      options: [{ label: 'Iron Will', remaining: 2 }]
    })
    expect((await stored(room)).sheet).toEqual(before.sheet)
    committed(await room.sendAsPlayer(answerCommand(room, decision, use)))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.currentActorId).toBe(WOLF)
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [1] })
    // A success ends the spell.
    expect(after.effectIds).not.toContain(FIRST_EFFECT)
  }, 60_000)

  it('goes on as the failure it was, dice and all, when the use is kept', async () => {
    const room = await frightened([hero(), wolf()], [FIRST_EFFECT], {
      autoRoll: 'GAME_MASTER'
    })
    const before = await stored(room)
    await room.advanceTurn()
    if ((await waitingDecision(room)).pending.kind === 'D20_EVIDENCE') await roll(room, 1)
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet!.used).toEqual([])
    expect(before.sheet!.hitPoints - after.sheet!.hitPoints).toBe(4)
    expect(after.effectIds).toContain(FIRST_EFFECT)
  }, 60_000)

  it('asks about each failed save of the turn, counting the uses the earlier ones took', async () => {
    const room = await frightened([hero(), wolf()], [FIRST_EFFECT, SECOND_EFFECT])
    const before = await stored(room)
    await room.advanceTurn()
    await roll(room, 1)
    const first = await offer(room)
    committed(await answer(room, first.decision, first.use))
    await roll(room, 1)
    const second = await offer(room)
    expect(second.pending.options).toMatchObject([{ label: 'Iron Will', remaining: 1 }])
    committed(await answer(room, second.decision, second.use))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [2] })
  }, 60_000)

  it('spends a Creature’s own charge', async () => {
    const room = await frightened([wolf(), hero()], [FIRST_EFFECT])
    const before = await stored(room)
    await room.advanceTurn()
    await roll(room, 1)
    const { decision, pending, use } = await offer(room)
    expect(pending.targetActorId).toBe(WOLF)
    committed(await answer(room, decision, use))

    const after = await stored(room)
    const resistance = creatureFeature(legendaryWolf, 'Legendary Resistance (3/Day)')
    expect(featureChargeUsed(after.creature!, resistance.id)).toBe(1)
    expect(after.creature!.currentHitPoints).toBe(before.creature!.currentHitPoints)
    expect(after.effectIds).not.toContain(FIRST_EFFECT)
  }, 60_000)
})

/** The SRD Caltrops, asking whoever starts or ends its turn in them for the save. */
function turnCaltrops(edge: 'START_TURN_IN_SPACE' | 'END_TURN_IN_SPACE'): EquipmentAuthored {
  const equipment = structuredClone(caltropsBagOf20)
  const path = equipment.effects?.[0]?.paths[0]
  const outcome = path?.selectionKind === 'FIXED' ? path.results[0]!.outcomes[0] : undefined
  const component =
    outcome?.effectKind === 'MANIFEST' && outcome.manifestKind === 'ZONE'
      ? outcome.components?.[0]
      : undefined
  if (!component) throw new Error('Caltrops must author one zone component.')
  component.interactionKinds = [edge]
  return equipment
}

describe('a save a zone asks for at its occupant’s turn end', () => {
  /** The Character stands in the caltrops it spread and fails their save; its held effect may ask first. */
  async function inCaltrops(effectIds: readonly string[] = []) {
    const caltrops = turnCaltrops('END_TURN_IN_SPACE')
    const room = await frightened([hero(), wolf()], effectIds, {
      positions: { [HERO]: START, [WOLF]: START },
      characterEquipment: [caltrops],
      characterAction: ({ label }) => label === caltrops.label
    })
    const { answer: spread } = await room.startAreaAction(START)
    committed(spread)
    await room.advanceTurn()
    await roll(room, 1)
    return room
  }

  it('names the save’s ability, and says so when the use it picks is gone', async () => {
    const room = await inCaltrops()
    expect(await answerEmptied(room)).toEqual({ saveAbility: 'DEXTERITY', gone: 'Iron Will' })
  }, 60_000)

  it('is offered, and a success leaves the occupant unhurt for one use', async () => {
    const room = await inCaltrops()
    const before = await stored(room)
    expect(before.snapshot?.applicationContext.kind).toBe('ENCOUNTER_TURN_ZONE_EFFECTS')
    const { decision, pending, use } = await offer(room)
    expect(pending).toMatchObject({ targetActorId: HERO, options: [{ remaining: 2 }] })
    committed(await room.sendAsPlayer(answerCommand(room, decision, use)))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [1] })
  }, 60_000)

  it('hurts the occupant that keeps its use', async () => {
    const room = await inCaltrops()
    const before = await stored(room)
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet!.used).toEqual([])
    expect(after.sheet!.hitPoints).toBe(before.sheet!.hitPoints - 1)
  }, 60_000)

  it('counts the use an effect’s save took earlier in the same turn', async () => {
    const room = await inCaltrops([FIRST_EFFECT])
    const before = await stored(room)
    const first = await offer(room)
    committed(await answer(room, first.decision, first.use))
    await roll(room, 1)
    const second = await offer(room)
    expect(second.pending.options).toMatchObject([{ label: 'Iron Will', remaining: 1 }])
    committed(await answer(room, second.decision, second.use))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [2] })
  }, 60_000)
})

describe('a save a zone asks for as a creature walks through it', () => {
  /** `walker` walks through a zone whose save (DC 30) it can't make, and fails it. */
  async function walking(walker: 'HERO' | 'WOLF', config: Parameters<typeof frightened>[2] = {}) {
    const room = await frightened(walker === 'HERO' ? [hero(), wolf()] : [wolf(), hero()], [], {
      positions: { [HERO]: START, [WOLF]: { x: 150, y: 950 } },
      spatialEffects: [ZONE(300)],
      ...config
    })
    const { y } = walker === 'HERO' ? START : { y: 950 }
    const moved = await room.room.move([
      { x: 150, y },
      { x: 850, y }
    ])
    committed(moved)
    await roll(room, 1)
    return room
  }
  const ZONE = (x: number) => ({
    center: { x, y: 150 },
    radius: 50,
    save: true as const
  })

  it('names the save’s ability, and says so when the use it picks is gone', async () => {
    const room = await walking('HERO')
    expect(await answerEmptied(room)).toEqual({ saveAbility: 'DEXTERITY', gone: 'Iron Will' })
  }, 60_000)

  it('is offered at each zone, counts the use the first took, and walks on unhurt', async () => {
    const room = await walking('HERO', {
      spatialEffects: [ZONE(300), { ...ZONE(600), variant: 1 }]
    })
    const before = await stored(room)
    const first = await offer(room)
    expect(first.pending).toMatchObject({ targetActorId: HERO, options: [{ remaining: 2 }] })
    committed(await room.sendAsPlayer(answerCommand(room, first.decision, first.use)))
    await roll(room, 1)
    const second = await offer(room)
    expect(second.pending.options).toMatchObject([{ remaining: 1 }])
    committed(await answer(room, second.decision, second.use))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [2] })
  }, 60_000)

  it('goes on as the failure it was when the use is kept', async () => {
    const room = await walking('HERO')
    const before = await stored(room)
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet!.used).toEqual([])
    expect(after.sheet!.hitPoints).toBeLessThan(before.sheet!.hitPoints)
  }, 60_000)

  it('takes the answer after a use went elsewhere on the Sheet', async () => {
    const room = await walking('HERO')
    const { sheet, snapshot } = await stored(room)
    const context = snapshot?.applicationContext
    if (context?.kind !== 'ENCOUNTER_SPATIAL_MOVEMENT') throw new Error('No walk waits.')
    await onSheet(room, sheet!.version, {
      type: 'USE_RESOURCE',
      resourceGrantId: offeredPoolId(context.currentCandidate),
      amount: 1
    })
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: sheet!.hitPoints, used: [2] })
  }, 60_000)

  it('spends a Creature’s own charge', async () => {
    const room = await walking('WOLF', {
      spatialEffects: [{ ...ZONE(300), center: { x: 300, y: 950 } }]
    })
    const before = await stored(room)
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(
      featureChargeUsed(
        after.creature!,
        creatureFeature(legendaryWolf, 'Legendary Resistance (3/Day)').id
      )
    ).toBe(1)
    expect(after.creature!.currentHitPoints).toBe(before.creature!.currentHitPoints)
  }, 60_000)
})

describe('the Concentration save a walk’s damage asks for', () => {
  const burning = (x: number, y: number) => ({ center: { x, y }, radius: 50 })
  /** `walker` walks, concentrating, through a zone that burns it, then one it can save against. */
  async function burned(walker: typeof HERO | typeof WOLF) {
    const y = walker === HERO ? START.y : 950
    const room = await frightened(walker === HERO ? [hero(), wolf()] : [wolf(), hero()], [], {
      positions: { [HERO]: START, [WOLF]: { x: 150, y: 950 } },
      concentration: true,
      concentrationOwnerActorId: walker,
      concentrationDependentActorIds: [walker === HERO ? WOLF : HERO],
      spatialEffects: [burning(300, y), { ...burning(600, y), save: true as const, variant: 1 }]
    })
    const before = await stored(room)
    committed(
      await room.room.move([
        { x: 150, y },
        { x: 850, y }
      ])
    )
    await roll(room, 1)
    return { room, before }
  }

  it('names the save’s ability, and says so when the use it picks is gone', async () => {
    const { room } = await burned(HERO)
    expect(await answerEmptied(room)).toEqual({ saveAbility: 'CONSTITUTION', gone: 'Iron Will' })
  }, 60_000)

  it('is offered, and the saves further on count the use it took', async () => {
    const { room, before } = await burned(HERO)
    const first = await offer(room)
    expect(first.pending).toMatchObject({ targetActorId: HERO, options: [{ remaining: 2 }] })
    committed(await room.sendAsPlayer(answerCommand(room, first.decision, first.use)))
    const between = await stored(room)
    expect(between.concentrations).toBe(1)
    expect(between.sheet!.used).toEqual([1])
    // The second zone's own save, kept as the failure it was, burns the hero into another check.
    await roll(room, 1)
    const zone = await offer(room)
    expect(zone.pending.options).toMatchObject([{ remaining: 1 }])
    committed(await answer(room, zone.decision, { kind: 'DECLINE' }))
    await roll(room, 1)
    const last = await offer(room)
    expect(last.pending.options).toMatchObject([{ remaining: 1 }])
    committed(await answer(room, last.decision, last.use))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.concentrations).toBe(1)
    expect(after.sheet!.used).toEqual([2])
    expect(after.sheet!.hitPoints).toBeLessThan(between.sheet!.hitPoints)
    expect(between.sheet!.hitPoints).toBeLessThan(before.sheet!.hitPoints)
  }, 60_000)

  it('ends the spell when the use is kept, and the walk goes on after a use went elsewhere', async () => {
    const { room } = await burned(HERO)
    const { sheet, snapshot } = await stored(room)
    const held = snapshot?.snapshotKind === 'KERNEL_EVIDENCE' ? snapshot.heldDamageSave : undefined
    await onSheet(room, sheet!.version, {
      type: 'USE_RESOURCE',
      resourceGrantId: offeredPoolId({ failedSaveChoice: held && { ...held, decision: null } }),
      amount: 1
    })
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))
    expect((await stored(room)).concentrations).toBe(0)
    await roll(room, 1)
    const zone = await offer(room)
    expect(zone.pending.options).toMatchObject([{ remaining: 1 }])
    committed(await answer(room, zone.decision, zone.use))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: sheet!.hitPoints, used: [2] })
  }, 60_000)

  it('takes the answer to a later zone’s save after a use went elsewhere while it waited', async () => {
    const { room } = await burned(HERO)
    const first = await stored(room)
    const held =
      first.snapshot?.snapshotKind === 'KERNEL_EVIDENCE' ? first.snapshot.heldDamageSave : undefined
    const poolId = offeredPoolId({ failedSaveChoice: held && { ...held, decision: null } })
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))
    await roll(room, 1)
    const zone = await offer(room)
    await onSheet(room, (await stored(room)).sheet!.version, {
      type: 'USE_RESOURCE',
      resourceGrantId: poolId,
      amount: 1
    })
    committed(await answer(room, zone.decision, zone.use))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: first.sheet!.hitPoints, used: [2] })
  }, 60_000)

  it('refuses the answer once anything else changed', async () => {
    const { room } = await burned(HERO)
    const { sheet } = await stored(room)
    await onSheet(room, sheet!.version, {
      type: 'ADJUST_HIT_POINTS',
      mode: 'DAMAGE',
      amount: 1
    })
    const { decision, use } = await offer(room)
    expect(await answer(room, decision, use)).toMatchObject({ reason: 'DECISION_STALE' })
  }, 60_000)

  it('spends a Creature’s own charge', async () => {
    const { room } = await burned(WOLF)
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    const after = await stored(room)
    expect(after.concentrations).toBe(1)
    expect(
      featureChargeUsed(
        after.creature!,
        creatureFeature(legendaryWolf, 'Legendary Resistance (3/Day)').id
      )
    ).toBe(1)
  }, 60_000)
})

describe('the death save a dying Character makes as its turn starts', () => {
  const ONE_FAILURE = { successes: 0, failures: 1, stable: false }

  /** The Wolf's turn ends, and the Character at 0 hit points rolls `face` on its death save. */
  async function dying(
    face: number,
    deathSaves = ONE_FAILURE,
    config: Partial<Parameters<typeof actionRoom>[0]> = {}
  ) {
    const room = await frightened([wolf(), hero()], [], {
      characterPlay: { currentHitPoints: 0, deathSaves },
      ...config
    })
    await room.advanceTurn()
    if ((await waitingDecision(room)).pending.kind === 'D20_EVIDENCE') await roll(room, face)
    return room
  }

  it('names the save’s ability, and says so when the use it picks is gone', async () => {
    const room = await dying(5)
    expect(await answerEmptied(room)).toEqual({ saveAbility: null, gone: 'Iron Will' })
  }, 60_000)

  it('is offered to its player, and a natural 1 turned into a success is one success', async () => {
    const room = await dying(1)
    const { decision, pending, use } = await offer(room)
    expect(pending).toMatchObject({
      targetActorId: HERO,
      options: [{ label: 'Iron Will', remaining: 2 }]
    })
    expect((await stored(room)).sheet).toMatchObject({ deathSaves: ONE_FAILURE, used: [] })
    committed(await room.sendAsPlayer(answerCommand(room, decision, use)))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.currentActorId).toBe(HERO)
    expect(after.sheet).toMatchObject({
      hitPoints: 0,
      deathSaves: { successes: 1, failures: 1, stable: false },
      used: [1]
    })
  }, 60_000)

  it('makes the Character stable when the use gives its third success', async () => {
    const room = await dying(9, { successes: 2, failures: 2, stable: false })
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    expect((await stored(room)).sheet).toMatchObject({
      hitPoints: 0,
      deathSaves: { successes: 0, failures: 0, stable: true },
      used: [1]
    })
  }, 60_000)

  it('counts as it rolled when the use is kept, a die the app rolled included', async () => {
    // Every roll of the room is the lowest face: a natural 1.
    const room = await dying(1, ONE_FAILURE, { autoRoll: 'GAME_MASTER' })
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))
    expect((await stored(room)).sheet).toMatchObject({
      deathSaves: { successes: 0, failures: 3, stable: false },
      used: []
    })
  }, 60_000)

  it('asks nothing of a save that succeeded', async () => {
    const room = await dying(10)
    const { occurrence, sheet } = await stored(room)
    expect(occurrence).toBeUndefined()
    expect(sheet).toMatchObject({
      deathSaves: { successes: 1, failures: 1, stable: false },
      used: []
    })
  }, 60_000)

  it.each([
    { left: 'spends what is left', amount: 1, used: 2, successes: 1, failures: 1 },
    { left: 'stands as a failure when none is', amount: 2, used: 2, successes: 0, failures: 2 }
  ])(
    'takes the answer after a use went elsewhere on the Sheet, and $left',
    async (row) => {
      const room = await dying(5)
      const { snapshot, sheet } = await stored(room)
      const context = snapshot?.applicationContext
      if (context?.kind !== 'ENCOUNTER_TURN_DEATH_SAVE' || !context.held)
        throw new Error('No death save waits.')
      await onSheet(room, sheet!.version, {
        type: 'USE_RESOURCE',
        resourceGrantId: offeredPoolId({
          failedSaveChoice: { pin: context.held.pin, decision: null }
        }),
        amount: row.amount
      })
      const { decision, use } = await offer(room)
      committed(await answer(room, decision, use))
      const after = await stored(room)
      expect(after.occurrence).toBeUndefined()
      expect(after.sheet).toMatchObject({
        deathSaves: { successes: row.successes, failures: row.failures, stable: false },
        used: [row.used]
      })
    },
    60_000
  )

  it('leaves one use fewer to the saves after it in the same turn', async () => {
    const caltrops = turnCaltrops('START_TURN_IN_SPACE')
    const room = await frightened([hero(), wolf()], [], {
      positions: { [HERO]: START, [WOLF]: { x: 450, y: 450 } },
      characterEquipment: [caltrops],
      characterAction: ({ label }) => label === caltrops.label
    })
    committed((await room.startAreaAction(START)).answer)
    await room.advanceTurn()
    const { sheet } = await stored(room)
    await onSheet(room, sheet!.version, {
      type: 'ADJUST_HIT_POINTS',
      mode: 'DAMAGE',
      amount: sheet!.hitPoints
    })
    await room.advanceTurn()
    await roll(room, 2)
    const first = await offer(room)
    committed(await answer(room, first.decision, first.use))
    if ((await waitingDecision(room)).pending.kind === 'D20_EVIDENCE') await roll(room, 1)
    const second = await offer(room)
    expect(second.pending.options).toMatchObject([{ label: 'Iron Will', remaining: 1 }])
    committed(await answer(room, second.decision, second.use))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({
      deathSaves: { successes: 1, failures: 0, stable: false },
      used: [2]
    })
  }, 60_000)
})

describe('the save a Legendary Action asks for at the end of another’s turn', () => {
  const [DRAGON, SECOND_DRAGON] = [testUuid(0x3e40), testUuid(0x3e41)]
  const tail = creatureFeature(ancientRedDragon, 'Tail')
  const legendary = creatureFeature(ancientRedDragon, 'Legendary Actions')

  /** A Medium Creature with the dragon's Legendary Actions, whose Tail does what `source`'s Bite does. */
  function tailed(source: CreatureAuthored): CreatureAuthored {
    const bite = creatureFeature(source, 'Bite')
    return {
      ...plainWolf,
      id: testUuid(0x3e42),
      features: [
        ...(plainWolf.features ?? []),
        {
          ...tail,
          rollDefinitions: bite.rollDefinitions,
          effects: bite.effects?.map((effect, index) => ({
            ...effect,
            id: tail.effects?.[index]?.id ?? effect.id,
            invocation: {
              ...effect.invocation,
              range: { id: effect.invocation.range.id, rangeKind: 'UNLIMITED' as const }
            }
          }))
        },
        { ...legendary, options: legendary.options?.filter((option) => option.actionReference) }
      ]
    }
  }
  const sweeping = tailed(biteWolf('SAVE', { damage: 5 }))

  /** `target`'s turn ends, and the first dragon aims its Tail at it. */
  async function struck(
    target: ReturnType<typeof hero> | ReturnType<typeof wolf>,
    {
      creature = sweeping,
      dragons = [DRAGON],
      effectIds = []
    }: { creature?: CreatureAuthored; dragons?: string[]; effectIds?: string[] } = {}
  ) {
    const room = await frightened(
      [target, ...dragons.map((id) => srdCreatureActor({ id, creature }))],
      effectIds
    )
    const before = await stored(room)
    await room.advanceTurn()
    return { room, before }
  }
  async function aim(room: ActionRoom, targetActorId: string) {
    const held = await readLegendaryChoice(room.room.base.stub)
    committed(
      (
        await respondToLegendaryChoice(room.room, {
          kind: 'LEGENDARY_OPTION',
          optionId: held!.options[0]!.optionId,
          targetActorId
        })
      ).answer
    )
  }

  it('is offered to a Character’s player, who succeeds and spends the use', async () => {
    const { room, before } = await struck(hero())
    await aim(room, HERO)
    await roll(room, 1)
    const { decision, pending, use } = await offer(room)
    expect(pending).toMatchObject({ targetActorId: HERO, options: [{ remaining: 2 }] })
    committed(await room.sendAsPlayer(answerCommand(room, decision, use)))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.currentActorId).toBe(DRAGON)
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [1] })
  }, 60_000)

  it('names the save’s ability, and says so when the use it picks is gone', async () => {
    const { room } = await struck(hero())
    await aim(room, HERO)
    await roll(room, 1)
    expect(await answerEmptied(room)).toEqual({ saveAbility: 'DEXTERITY', gone: 'Iron Will' })
  }, 60_000)

  it('hurts the Character that keeps its use', async () => {
    const { room, before } = await struck(hero())
    await aim(room, HERO)
    await roll(room, 1)
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints - 5, used: [] })
  }, 60_000)

  it('spends a Creature’s own charge', async () => {
    const { room, before } = await struck(wolf())
    await aim(room, WOLF)
    await roll(room, 1)
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))

    const after = await stored(room)
    const resistance = creatureFeature(legendaryWolf, 'Legendary Resistance (3/Day)')
    expect(featureChargeUsed(after.creature!, resistance.id)).toBe(1)
    expect(after.creature!.currentHitPoints).toBe(before.creature!.currentHitPoints)
  }, 60_000)

  it('spends a Creature’s next charge for each save of the turn', async () => {
    const { room, before } = await struck(wolf(), {
      dragons: [DRAGON, SECOND_DRAGON],
      effectIds: [FIRST_EFFECT]
    })
    const use = async (remaining: number) => {
      await roll(room, 1)
      const held = await offer(room)
      expect(held.pending.options).toMatchObject([{ remaining }])
      committed(await answer(room, held.decision, held.use))
    }
    await use(3)
    await aim(room, WOLF)
    await use(2)
    await aim(room, WOLF)
    await use(1)

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    const resistance = creatureFeature(legendaryWolf, 'Legendary Resistance (3/Day)')
    expect(featureChargeUsed(after.creature!, resistance.id)).toBe(3)
    expect(after.creature!.currentHitPoints).toBe(before.creature!.currentHitPoints)
    const { receipts } = await readRoomHistory(room.room.base.stub)
    expect(
      receipts
        .flatMap(
          ({ resultJson }) =>
            resultJson.match(/"targetFeatureResourceConsumption":\{[^}]*\}/g) ?? []
        )
        .map((receipt) => receipt.match(/"beforeUsed":(\d)/)?.[1])
    ).toEqual(['1', '2'])
  }, 60_000)

  it('counts the use an effect took, and stands while a later window waits', async () => {
    const { room, before } = await struck(hero(), {
      dragons: [DRAGON, SECOND_DRAGON],
      effectIds: [FIRST_EFFECT]
    })
    await roll(room, 1)
    const first = await offer(room)
    committed(await answer(room, first.decision, first.use))
    await aim(room, HERO)
    await roll(room, 1)
    const second = await offer(room)
    expect(second.pending.options).toMatchObject([{ label: 'Iron Will', remaining: 1 }])
    committed(await answer(room, second.decision, second.use))

    expect((await readLegendaryChoice(room.room.base.stub))?.ownerActorId).toBe(SECOND_DRAGON)
    committed((await respondToLegendaryChoice(room.room, { kind: 'DECLINE' })).answer)
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [2] })
  }, 60_000)

  it('keeps the answer after a use went elsewhere on the Sheet', async () => {
    const { room, before } = await struck(hero(), { dragons: [DRAGON, SECOND_DRAGON] })
    await aim(room, HERO)
    await roll(room, 1)
    const { snapshot, sheet } = await stored(room)
    const context = snapshot?.applicationContext
    if (context?.kind !== 'ENCOUNTER_TURN_LEGENDARY_ACTION_EVIDENCE' || !context.failedSave)
      throw new Error('No Legendary Action waits.')
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    await onSheet(room, sheet!.version, {
      type: 'USE_RESOURCE',
      resourceGrantId: offeredPoolId({
        failedSaveChoice: { pin: context.failedSave.offer.pin, decision: null }
      }),
      amount: 1
    })
    committed((await respondToLegendaryChoice(room.room, { kind: 'DECLINE' })).answer)
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ hitPoints: before.sheet!.hitPoints, used: [2] })
  }, 60_000)

  it('is the follow-up save of a hit too, which still hurts', async () => {
    const { room, before } = await struck(hero(), {
      creature: tailed(seededSrdCreature('Wolf')),
      dragons: [DRAGON, SECOND_DRAGON]
    })
    await aim(room, HERO)
    await roll(room, 19)
    for (;;) {
      const decision = await waitingDecision(room)
      const { pending } = decision
      if (pending.kind === 'FAILED_SAVE_CHOICE') break
      if (pending.kind === 'D20_EVIDENCE') await roll(room, 1)
      else if (pending.kind === 'ACTION_OUTCOME_EVIDENCE')
        committed(
          await answer(room, decision, {
            kind: 'ENTER_INTEGER',
            requestId: pending.request.requestId,
            value: 1
          })
        )
      else throw new Error(`Expected a roll, got ${pending.kind}.`)
    }
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    committed((await respondToLegendaryChoice(room.room, { kind: 'DECLINE' })).answer)
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet).toMatchObject({ used: [1], conditions: [] })
    expect(after.sheet!.hitPoints).toBe(before.sheet!.hitPoints - 4)
  }, 60_000)
})

describe('a Character’s Sheet changed while its turn waits on the choice', () => {
  async function waiting() {
    const room = await frightened([hero(), wolf()], [FIRST_EFFECT])
    await room.advanceTurn()
    await roll(room, 1)
    const { snapshot, sheet } = await stored(room)
    const context = snapshot?.applicationContext
    if (context?.kind !== 'ENCOUNTER_TURN_ACTIVE_EFFECTS') throw new Error('No effect waits.')
    return { room, version: sheet!.version, poolId: offeredPoolId(context.currentCandidate) }
  }

  it('takes the answer after a use went elsewhere, and spends what is left', async () => {
    const { room, version, poolId } = await waiting()
    await onSheet(room, version, { type: 'USE_RESOURCE', resourceGrantId: poolId, amount: 1 })
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet!.used).toEqual([2])
    expect(after.effectIds).not.toContain(FIRST_EFFECT)
  }, 60_000)

  it('lets the failure stand when the last use is gone', async () => {
    const { room, version, poolId } = await waiting()
    await onSheet(room, version, { type: 'USE_RESOURCE', resourceGrantId: poolId, amount: 2 })
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    const { snapshot } = await stored(room)
    // The failure asks for its damage dice now.
    expect(snapshot?.applicationContext).toMatchObject({
      currentCandidate: {
        failedSaveChoice: { decision: { selection: 'UNAVAILABLE', spend: null } }
      }
    })
  }, 60_000)

  it('refuses the answer once anything else changed, and the GM can cancel', async () => {
    const { room, version } = await waiting()
    await onSheet(room, version, { type: 'ADJUST_HIT_POINTS', mode: 'DAMAGE', amount: 1 })
    const { decision, use } = await offer(room)
    expect(await room.sendAsPlayer(answerCommand(room, decision, use))).toMatchObject({
      reason: 'DECISION_STALE'
    })
    expect(await answer(room, decision, use)).toMatchObject({ reason: 'DECISION_STALE' })
    const { version: runVersion, occurrence } = await stored(room)
    committed(
      await room.send({
        type: 'VOID_RULE_OCCURRENCE',
        encounterId: room.room.encounterId,
        commandId: crypto.randomUUID(),
        expectedVersion: runVersion,
        occurrenceId: occurrence!.id,
        expectedOccurrenceVersion: occurrence!.version
      })
    )
    expect((await stored(room)).occurrence).toBeUndefined()
  }, 60_000)
})

describe('the Concentration save damage asks for', () => {
  const OTHER = testUuid(0x3e05)
  /** The wolf bites `target`, whose Concentration save rolls a 1. */
  async function bitten(target: typeof HERO | typeof OTHER) {
    const room = await frightened(
      [wolf(), target === HERO ? hero() : srdCreatureActor({ id: OTHER, creature: legendaryWolf })],
      [],
      {
        concentration: true,
        concentrationOwnerActorId: target,
        concentrationDependentActorIds: [WOLF],
        autoRoll: 'GAME_MASTER',
        rolls: [18]
      }
    )
    const before = await stored(room)
    committed((await room.startAction(target, ['TARGET_RANGE_UNCHECKED'])).answer)
    if (target === HERO) await roll(room, 1)
    return { room, before }
  }

  it('is offered to its player, keeps the spell, and undo gives back the use', async () => {
    const { room, before } = await bitten(HERO)
    expect(before.concentrations).toBe(1)
    const held = await offer(room)
    expect(held.pending).toMatchObject({ targetActorId: HERO, options: [{ remaining: 2 }] })
    expect((await stored(room)).concentrations).toBe(1)
    committed(await room.sendAsPlayer(answerCommand(room, held.decision, held.use)))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.concentrations).toBe(1)
    expect(after.sheet!.used).toEqual([1])
    expect(after.sheet!.hitPoints).toBeLessThan(before.sheet!.hitPoints)

    committed(
      await room.send({
        type: 'REVERT_LAST_ACTION',
        encounterId: room.room.encounterId,
        commandId: crypto.randomUUID(),
        expectedVersion: after.version
      })
    )
    const undone = await stored(room)
    expect(undone.sheet!.hitPoints).toBe(before.sheet!.hitPoints)
    expect(undone.sheet!.used.filter((used) => used > 0)).toEqual([])
  }, 60_000)

  it('names the save’s ability, and says so when the use it picks is gone', async () => {
    const { room } = await bitten(HERO)
    expect(await answerEmptied(room)).toEqual({ saveAbility: 'CONSTITUTION', gone: 'Iron Will' })
  }, 60_000)

  it('is offered for the damage a turn itself deals', async () => {
    const room = await frightened([hero(), wolf()], [FIRST_EFFECT], {
      concentration: true,
      concentrationOwnerActorId: HERO,
      concentrationDependentActorIds: [WOLF],
      autoRoll: 'GAME_MASTER'
    })
    const before = await stored(room)
    await room.advanceTurn()
    if ((await waitingDecision(room)).pending.kind === 'D20_EVIDENCE') await roll(room, 1)
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))
    if ((await waitingDecision(room)).pending.kind === 'D20_EVIDENCE') await roll(room, 1)
    const save = await offer(room)
    expect(save.pending.options).toMatchObject([{ remaining: 2 }])
    committed(await room.sendAsPlayer(answerCommand(room, save.decision, save.use)))

    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.concentrations).toBe(1)
    expect(after.sheet!.used).toEqual([1])
    expect(after.sheet!.hitPoints).toBeLessThan(before.sheet!.hitPoints)
  }, 60_000)

  it('loses the spell when the use is kept', async () => {
    const { room } = await bitten(HERO)
    committed(await answer(room, (await offer(room)).decision, { kind: 'DECLINE' }))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.concentrations).toBe(0)
    expect(after.sheet!.used).toEqual([])
  }, 60_000)

  it('is offered to a Creature, which spends its own charge', async () => {
    const { room } = await bitten(OTHER)
    const held = await offer(room)
    expect(held.pending.targetActorId).toBe(OTHER)
    const charges = () =>
      runInDurableObject(room.room.base.stub, (_instance, context) => {
        const actor = new RoomEncounterStore(context.storage)
          .documents('encounterRunActors')
          .find(({ id }) => id === OTHER)!
        return featureChargeUsed(
          JSON.parse(actor.stateJson),
          creatureFeature(legendaryWolf, 'Legendary Resistance (3/Day)').id
        )
      })
    expect(await charges()).toBe(0)
    committed(await answer(room, held.decision, held.use))
    expect(await charges()).toBe(1)
    expect((await stored(room)).concentrations).toBe(1)
  }, 60_000)

  /** The hero's failed save, with what its Sheet stood at and the pool it was offered. */
  async function waiting() {
    const { room } = await bitten(HERO)
    const { sheet, snapshot } = await stored(room)
    const held = snapshot?.snapshotKind === 'KERNEL_EVIDENCE' ? snapshot.heldDamageSave : undefined
    return {
      room,
      version: sheet!.version,
      poolId: offeredPoolId({ failedSaveChoice: held && { ...held, decision: null } })
    }
  }

  it('takes the answer after a use went elsewhere on the Sheet', async () => {
    const { room, version, poolId } = await waiting()
    await onSheet(room, version, { type: 'USE_RESOURCE', resourceGrantId: poolId, amount: 1 })
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.sheet!.used).toEqual([2])
    expect(after.concentrations).toBe(1)
  }, 60_000)

  it('stands as a failure when the uses ran out meanwhile', async () => {
    const { room, version, poolId } = await waiting()
    await onSheet(room, version, { type: 'USE_RESOURCE', resourceGrantId: poolId, amount: 2 })
    const { decision, use } = await offer(room)
    committed(await answer(room, decision, use))
    const after = await stored(room)
    expect(after.occurrence).toBeUndefined()
    expect(after.concentrations).toBe(0)
  }, 60_000)

  it('refuses the answer once anything else changed', async () => {
    const { room, version } = await waiting()
    await onSheet(room, version, { type: 'ADJUST_HIT_POINTS', mode: 'DAMAGE', amount: 1 })
    const { decision, use } = await offer(room)
    expect(await answer(room, decision, use)).toMatchObject({ reason: 'DECISION_STALE' })
  }, 60_000)
})
