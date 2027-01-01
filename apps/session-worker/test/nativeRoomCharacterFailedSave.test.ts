import { runInDurableObject } from 'cloudflare:test'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { failedSaveSuccessGrant } from '@artificer-toolkit/rules-runtime/testing/failedSaveSuccess'
import { featureChargeUsed } from '@artificer-toolkit/rules-runtime/encounterActorState'
import { halfOrc } from '@artificer-toolkit/source-data/srd/races/half-orc.js'
import { readStoredRunActor } from '@artificer-toolkit/encounter-persistence/actorProjectionFacts'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import {
  SRD_ABILITY_DEFINITION_IDS,
  SRD_DAMAGE_TYPES,
  srdSystemRecord
} from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { legendaryWolf, plainWolf } from '../src/testing/movementPlannerFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import {
  actionRoom,
  biteWolf,
  directedAreaWolf,
  fireballWolf,
  forceOnFailedSave
} from './actionRoomFixture.js'
import { answerAllSaves, areaReceipts } from './areaRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import {
  readPendingActionDecision,
  readPendingFailedSavePin,
  readRoomHistory
} from './roomHistoryReads.js'
import { seededSrdCreature } from './seededSrdCreature.js'

/**
 * RULES-9.T4a: a Character that fails a save is asked whether to spend a use of what it has, and the
 * use comes off its own Sheet, through the public commands of the real local room.
 */

const WOLF_ID = testUuid(0x3b00)
const HERO_ID = testUuid(0x3b01)
const HERO_CHARACTER_ID = testUuid(0x3b02)
const ALLY_ID = testUuid(0x3b03)
const ALLY_CHARACTER_ID = testUuid(0x3b04)
const RESISTER_ID = testUuid(0x3b05)

afterEach(closeTrackedSockets)

/** A homebrew class feature with its own uses that turns a failed save into a success. */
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
const ironWill = willFeature(0x3b10, 'Iron Will', 1)
const oldSoldier = willFeature(0x3b20, 'Old Soldier', 2)

const character = (id: string, characterId: string) => ({
  ...characterActor({ id, characterId }),
  snapshot: { kind: 'CHARACTER' as const, id: characterId, systemId: srdSystemRecord.id }
})

const saveBite = biteWolf('SAVE')

/** A Wolf whose Bite forces a DC 10 Dexterity save on a Character whose class has both features. */
const biteRoom = (classFeatures: readonly ClassFeature[] = [ironWill, oldSoldier]) =>
  actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature: saveBite }),
      character(HERO_ID, HERO_CHARACTER_ID)
    ],
    characterClassFeatures: classFeatures,
    playerControlledActorIds: [HERO_ID],
    ownerFeatureId: creatureFeature(saveBite, 'Bite').id
  })
type Room = Awaited<ReturnType<typeof actionRoom>>

/** The Bite at the Character, whose natural 1 fails the save. */
async function failedBite(room: Room, acknowledged: Parameters<Room['startAction']>[1] = []) {
  const started = (await room.startAction(HERO_ID, acknowledged)).answer
  expect(started.type, JSON.stringify(started)).toBe('COMMAND_COMMITTED')
  const decision = await room.pendingDecision()
  if (decision.pending.kind !== 'D20_EVIDENCE') throw new Error('Expected the save prompt.')
  const { request } = decision.pending
  const answer = await room.resolve(decision, {
    kind: 'ENTER_DICE',
    requestId: request.requestId,
    rawFaces: [1],
    rollMode: request.rollMode
  })
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}

async function offered(room: Room) {
  const decision = await room.pendingDecision()
  const { pending } = decision
  if (pending.kind !== 'FAILED_SAVE_CHOICE')
    throw new Error(`Expected the failed-save choice, got ${pending.kind}.`)
  return {
    decision,
    options: pending.options,
    use: (label: string) => ({
      kind: 'OPTION' as const,
      optionId: pending.options.find((option) => option.label === label)!.optionId
    })
  }
}

/** The use the answer says was gone, as its sender is told. */
function goneUse(answer: Awaited<ReturnType<Room['resolve']>>) {
  if (answer.type !== 'COMMAND_COMMITTED' || answer.delta?.scope !== 'ENCOUNTER')
    throw new Error(`The answer did not commit: ${JSON.stringify(answer)}`)
  return answer.delta.result.failedSaveUseGone
}

async function undo(room: Room) {
  const undone = await room.send({
    type: 'REVERT_LAST_ACTION',
    encounterId: room.room.encounterId,
    commandId: crypto.randomUUID(),
    expectedVersion: await room.version()
  })
  expect(undone.type, JSON.stringify(undone)).toBe('COMMAND_COMMITTED')
}

function sheetOf(room: Room, characterId = HERO_CHARACTER_ID) {
  return runInDurableObject(room.room.base.stub, (_instance, context) => {
    const play = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((row) => row.characterId === characterId)
    if (!play) throw new Error('Missing room Character play state.')
    const state = readCharacterPlay(play)
    return {
      streamVersion: play.streamVersion,
      hitPoints: state.hitpoints.current,
      conditionIds: (state.conditions ?? []).map(({ conditionTypeId }) => conditionTypeId),
      used: Object.fromEntries(
        state.resourceUsage.flatMap(({ owner, used }) => {
          const feature = [ironWill, oldSoldier].find(
            ({ charges }) => owner.kind === 'AUTHORED_SOURCE' && owner.chargeId === charges?.id
          )
          return feature && used > 0 ? [[feature.label, used]] : []
        })
      )
    }
  })
}

/** A change made by hand on the Character's Sheet while the room waits. */
async function onSheet(room: Room, command: Record<string, unknown>) {
  const commandId = crypto.randomUUID()
  const answer = await room.room.send(commandId, {
    scope: 'CHARACTER_SHEET',
    characterId: HERO_CHARACTER_ID,
    encounterId: room.room.encounterId,
    command: { ...command, commandId, expectedVersion: (await sheetOf(room)).streamVersion }
  } as Parameters<Room['room']['send']>[1])
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}

/** The pool of `feature`, which is its resource's id on the Sheet. */
async function poolOf(room: Room, feature: ClassFeature) {
  const pin = await readPendingFailedSavePin(room.room.base.stub)
  const source = pin.options.find(({ label }) => label === feature.label)?.source
  if (source?.kind !== 'CHARACTER_POOL') throw new Error('The feature is not offered.')
  return source.poolId
}

async function outcomes(room: Room) {
  const { children } = areaReceipts(await readRoomHistory(room.room.base.stub))
  return new Map(children.map(({ outputs }) => [outputs.targetActorId, outputs]))
}

const lost = (
  batch: Awaited<ReturnType<typeof outcomes>> extends Map<string, infer T> ? T : never
) => batch.targetTransition.before.currentHitPoints - batch.targetTransition.after.currentHitPoints

describe('a Character that fails a single-target save', () => {
  it('is offered each source with its uses, and nothing is applied or spent yet', async () => {
    const room = await biteRoom()
    const before = await sheetOf(room)
    await failedBite(room)
    const { decision, options } = await offered(room)
    expect(decision.pending).toMatchObject({ saveAbility: 'DEXTERITY' })
    expect(options.map(({ label, remaining }) => ({ label, remaining }))).toEqual([
      { label: 'Iron Will', remaining: 1 },
      { label: 'Old Soldier', remaining: 2 }
    ])
    expect(await sheetOf(room)).toEqual(before)
  })

  it('spends the source its player picks, succeeds, and gives the use back on undo', async () => {
    const room = await biteRoom()
    const before = await sheetOf(room)
    await failedBite(room)
    const choice = await offered(room)
    const answer = await room.sendAsPlayer(
      room.resolveCommand(choice.decision, choice.use('Old Soldier'))
    )
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()

    const batch = (await outcomes(room)).get(HERO_ID)!
    expect(lost(batch)).toBe(0)
    expect(batch).toMatchObject({
      kind: 'CHARACTER_MECHANICS_BATCH',
      failedSaveChoice: { selection: 'USE', spent: true, chosen: { label: 'Old Soldier' } },
      targetPoolConsumption: { cost: 1, beforeUsed: 0, afterUsed: 1, afterRemaining: 1 }
    })
    expect((await sheetOf(room)).used).toEqual({ 'Old Soldier': 1 })

    await undo(room)
    expect(await sheetOf(room)).toMatchObject({ used: {}, hitPoints: before.hitPoints })
  })

  it('keeps the failure and the uses when the GM answers no for the player', async () => {
    const room = await biteRoom()
    await failedBite(room)
    const { decision } = await offered(room)
    const answer = await room.resolve(decision, { kind: 'DECLINE' })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    const batch = (await outcomes(room)).get(HERO_ID)!
    expect(lost(batch)).toBe(1)
    expect(batch.failedSaveChoice).toMatchObject({ selection: 'DECLINE', spent: false })
    expect((await sheetOf(room)).used).toEqual({})
  })

  it('is not asked when it has no use left', async () => {
    const room = await biteRoom([ironWill])
    await failedBite(room)
    const first = await offered(room)
    await room.resolve(first.decision, first.use('Iron Will'))
    expect((await sheetOf(room)).used).toEqual({ 'Iron Will': 1 })
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
    await failedBite(room, ['ACTION_ECONOMY_UNAVAILABLE'])
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
    expect((await sheetOf(room)).used).toEqual({ 'Iron Will': 1 })
  })
})

describe('a Character’s Sheet changed while it decides', () => {
  it('completes with the failure when the use it picks is gone', async () => {
    const room = await biteRoom()
    await failedBite(room)
    await onSheet(room, {
      type: 'USE_RESOURCE',
      resourceGrantId: await poolOf(room, ironWill),
      amount: 1
    })
    const choice = await offered(room)
    const answer = await room.resolve(choice.decision, choice.use('Iron Will'))
    expect(goneUse(answer)).toBe('Iron Will')
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
    const batch = (await outcomes(room)).get(HERO_ID)!
    expect(lost(batch)).toBe(1)
    expect(batch).toMatchObject({
      failedSaveChoice: { selection: 'UNAVAILABLE', spent: false, chosen: { label: 'Iron Will' } },
      targetPoolConsumption: null
    })
    expect((await sheetOf(room)).used).toEqual({ 'Iron Will': 1 })
  })

  it('spends from what is left when one of several uses went', async () => {
    const room = await biteRoom()
    await failedBite(room)
    await onSheet(room, {
      type: 'USE_RESOURCE',
      resourceGrantId: await poolOf(room, oldSoldier),
      amount: 1
    })
    const choice = await offered(room)
    const answer = await room.resolve(choice.decision, choice.use('Old Soldier'))
    expect(goneUse(answer)).toBeNull()
    expect((await outcomes(room)).get(HERO_ID)).toMatchObject({
      failedSaveChoice: { selection: 'USE', spent: true },
      targetPoolConsumption: { beforeUsed: 1, afterUsed: 2 }
    })
    expect((await sheetOf(room)).used).toEqual({ 'Old Soldier': 2 })
  })

  it('refuses an answer made on other hit points, and the GM can still close the action', async () => {
    const room = await biteRoom()
    await failedBite(room)
    await onSheet(room, { type: 'ADJUST_HIT_POINTS', mode: 'DAMAGE', amount: 1 })
    const choice = await offered(room)
    const refused = await room.resolve(choice.decision, choice.use('Iron Will'))
    expect(refused.type).toBe('COMMAND_REJECTED')
    expect((await sheetOf(room)).used).toEqual({})
    const closed = await room.send({
      type: 'VOID_RULE_OCCURRENCE',
      encounterId: room.room.encounterId,
      commandId: crypto.randomUUID(),
      expectedVersion: choice.decision.encounterVersion,
      occurrenceId: choice.decision.occurrence.id,
      expectedOccurrenceVersion: choice.decision.occurrence.version
    })
    expect(closed.type, JSON.stringify(closed)).toBe('COMMAND_COMMITTED')
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
  })
})

describe('a creature hit by an attack whose follow-up save it fails', () => {
  /** An attack (a Wolf's Bite) that hits with a 15, rolls its lowest damage, and is failed with a natural 1. */
  async function bitten(
    attacker = 'Wolf',
    attack = 'Bite',
    target: ReturnType<typeof character> | ReturnType<typeof srdCreatureActor> = character(
      HERO_ID,
      HERO_CHARACTER_ID
    )
  ) {
    const wolf = seededSrdCreature(attacker)
    const room = await actionRoom({
      actors: [srdCreatureActor({ id: WOLF_ID, creature: wolf }), target],
      characterClassFeatures: [ironWill, oldSoldier],
      playerControlledActorIds: [HERO_ID],
      ownerFeatureId: creatureFeature(wolf, attack).id
    })
    const before = target.id === HERO_ID ? await sheetOf(room) : null
    const started = (await room.startAction(target.id, ['TARGET_RANGE_UNCHECKED'])).answer
    expect(started.type, JSON.stringify(started)).toBe('COMMAND_COMMITTED')
    const faces = [15, 1]
    for (;;) {
      const decision = await room.pendingDecision()
      const { pending } = decision
      if (pending.kind === 'FAILED_SAVE_CHOICE') return { room, before }
      if (pending.kind !== 'D20_EVIDENCE' && pending.kind !== 'ACTION_OUTCOME_EVIDENCE')
        throw new Error(`Expected a roll of the Bite, got ${pending.kind}.`)
      const { request } = pending
      const answer = await room.resolve(
        decision,
        pending.kind === 'D20_EVIDENCE'
          ? {
              kind: 'ENTER_DICE',
              requestId: pending.request.requestId,
              rawFaces: [faces.shift()!],
              rollMode: pending.request.rollMode
            }
          : { kind: 'ENTER_INTEGER', requestId: request.requestId, value: 1 }
      )
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    }
  }

  it('takes the hit but not what the failure does, and spends the use', async () => {
    const { room, before } = await bitten()
    expect(await sheetOf(room)).toEqual(before)
    const choice = await offered(room)
    const answer = await room.sendAsPlayer(
      room.resolveCommand(choice.decision, choice.use('Iron Will'))
    )
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    const batch = (await outcomes(room)).get(HERO_ID)!
    expect(lost(batch)).toBe(4)
    expect(batch.targetTransition.after.conditionIds).toEqual([])
    expect(batch).toMatchObject({
      d20: { resultPath: 'ON_HIT' },
      nestedD20: { selectedNatural: 1, resultPath: 'ON_SAVE_SUCCESS' },
      failedSaveChoice: { selection: 'USE', spent: true },
      targetPoolConsumption: { beforeUsed: 0, afterUsed: 1 }
    })
    expect(await sheetOf(room)).toMatchObject({
      used: { 'Iron Will': 1 },
      hitPoints: before!.hitPoints - 4
    })
  })

  it('suffers what the failure does when it keeps its uses', async () => {
    const { room } = await bitten()
    const { decision } = await offered(room)
    const answer = await room.resolve(decision, { kind: 'DECLINE' })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    const batch = (await outcomes(room)).get(HERO_ID)!
    expect(lost(batch)).toBe(4)
    expect(batch.targetTransition.after.conditionIds).toHaveLength(1)
    expect((await sheetOf(room)).used).toEqual({})
  })

  /** Poison that lasts an hour, and knocks out a creature that fails by 5 or more. */
  const shot = async (target?: ReturnType<typeof srdCreatureActor>) =>
    (await bitten('Drow', 'Hand Crossbow', target)).room
  const settledShot = async (room: Room, targetId: string, label: string | null) => {
    const { decision, use } = await offered(room)
    const answer = await room.resolve(decision, label ? use(label) : { kind: 'DECLINE' })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    const { activeEffects, characterEffects } = await readRoomHistory(room.room.base.stub)
    return {
      conditionIds: [
        ...(await outcomes(room)).get(targetId)!.targetTransition.after.conditionIds
      ].sort(),
      effects: activeEffects.length + characterEffects.length
    }
  }
  const conditionId = (code: string) =>
    srdSystemRecord.conditionTypes.find((condition) => condition.code === code)!.id

  it('takes no row of a save failed by a margin once it succeeds, and the row it reached when not', async () => {
    expect(await settledShot(await shot(), HERO_ID, 'Iron Will')).toEqual({
      conditionIds: [],
      effects: 0
    })
    const kept = await settledShot(await shot(), HERO_ID, null)
    expect(kept.conditionIds).toEqual([conditionId('POISONED'), conditionId('UNCONSCIOUS')].sort())
    expect(kept.effects).toBeGreaterThan(0)
  })

  it('offers the same to a Creature', async () => {
    const room = await shot(srdCreatureActor({ id: RESISTER_ID, creature: legendaryWolf }))
    const { options } = await offered(room)
    expect(await settledShot(room, RESISTER_ID, options[0]!.label)).toEqual({
      conditionIds: [],
      effects: 0
    })
  })
})

/** Answers `actorId`'s offer with the source named `label`, or declines it. */
async function decide(room: Room, actorId: string, label: string | null) {
  const decision = await room.pendingDecision()
  if (decision.pending.kind !== 'AREA_SAVES') throw new Error('Expected the area saves.')
  const offer = decision.pending.failedSaveChoice.find((entry) => entry.actorId === actorId)
  if (!offer) throw new Error('The creature has no pending choice.')
  const option = offer.options.find((entry) => entry.label.includes(label ?? ''))!
  const answer = await room.send(
    room.resolveCommand(decision, {
      kind: 'AREA_FAILED_SAVE_CHOICE',
      actorId,
      decision: label === null ? { kind: 'DECLINE' } : { kind: 'USE', optionId: option.optionId }
    })
  )
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  return answer
}

describe('an area that catches two Characters and a Creature that may each succeed instead', () => {
  async function caughtRoom() {
    const caster = fireballWolf()
    const room = await actionRoom({
      actors: [
        srdCreatureActor({ id: WOLF_ID, creature: caster }),
        character(HERO_ID, HERO_CHARACTER_ID),
        character(ALLY_ID, ALLY_CHARACTER_ID),
        srdCreatureActor({ id: RESISTER_ID, creature: legendaryWolf })
      ],
      characterClassFeatures: [ironWill, oldSoldier],
      secondCharacter: { characterId: ALLY_CHARACTER_ID, classFeatures: [ironWill] },
      playerControlledActorIds: [HERO_ID],
      otherPlayerControlledActorIds: [ALLY_ID],
      ownerFeatureId: creatureFeature(caster, 'Bite').id
    })
    expect((await room.startAreaAction({ x: 50, y: 150 })).answer.type).toBe('COMMAND_COMMITTED')
    await answerAllSaves(room)
    return room
  }

  it('settles each on its own answer and spends each from its own pool', async () => {
    const room = await caughtRoom()
    await decide(room, HERO_ID, 'Old Soldier')
    await decide(room, RESISTER_ID, 'Legendary Resistance')
    await decide(room, ALLY_ID, null)
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()

    const settled = await outcomes(room)
    expect(settled.get(HERO_ID)).toMatchObject({
      failedSaveChoice: { selection: 'USE', spent: true },
      targetPoolConsumption: { afterUsed: 1 }
    })
    expect(settled.get(ALLY_ID)).toMatchObject({
      failedSaveChoice: { selection: 'DECLINE' },
      targetPoolConsumption: null
    })
    expect(settled.get(RESISTER_ID)).toMatchObject({
      failedSaveChoice: { selection: 'USE', spent: true },
      targetFeatureResourceConsumption: { afterUsed: 1 }
    })
    expect(lost(settled.get(HERO_ID)!)).toBeLessThan(lost(settled.get(ALLY_ID)!))
    expect((await sheetOf(room)).used).toEqual({ 'Old Soldier': 1 })
    expect((await sheetOf(room, ALLY_CHARACTER_ID)).used).toEqual({})
  })

  it('tells who answered for a creature that its use is gone, and its save stays failed', async () => {
    const room = await caughtRoom()
    const waiting = await room.pendingDecision()
    if (waiting.pending.kind !== 'AREA_SAVES') throw new Error('Expected the area saves.')
    expect(waiting.pending.failedSaveChoice.map(({ saveAbility }) => saveAbility)).toEqual([
      'DEXTERITY',
      'DEXTERITY',
      'DEXTERITY'
    ])
    await onSheet(room, {
      type: 'USE_RESOURCE',
      resourceGrantId: await poolOf(room, ironWill),
      amount: 1
    })
    expect(goneUse(await decide(room, HERO_ID, 'Iron Will'))).toBe('Iron Will')
    expect(goneUse(await decide(room, ALLY_ID, 'Iron Will'))).toBeNull()
    await decide(room, RESISTER_ID, null)
    const settled = await outcomes(room)
    expect(settled.get(HERO_ID)).toMatchObject({
      failedSaveChoice: { selection: 'UNAVAILABLE', spent: false }
    })
    expect(settled.get(ALLY_ID)).toMatchObject({ failedSaveChoice: { selection: 'USE' } })
  })

  it('gives both Characters their use and hit points back when the action is undone', async () => {
    const room = await caughtRoom()
    const before = [await sheetOf(room), await sheetOf(room, ALLY_CHARACTER_ID)]
    await decide(room, HERO_ID, 'Old Soldier')
    await decide(room, ALLY_ID, 'Iron Will')
    await decide(room, RESISTER_ID, null)
    expect((await sheetOf(room)).used).toEqual({ 'Old Soldier': 1 })
    expect((await sheetOf(room, ALLY_CHARACTER_ID)).used).toEqual({ 'Iron Will': 1 })

    await undo(room)
    for (const [index, id] of [HERO_CHARACTER_ID, ALLY_CHARACTER_ID].entries())
      expect(await sheetOf(room, id)).toMatchObject({
        used: {},
        hitPoints: before[index]!.hitPoints
      })
  })
})

describe('a creature one area action makes save twice', () => {
  const MOVER_ID = testUuid(0x3b06)
  /**
   * A 20-foot line that pushes whoever fails away. The creature behind turns its failure into a success
   * and stands, so the one pushed from in front strikes it, and it fails that save too.
   */
  async function struckTwice(
    behind: ReturnType<typeof character> | ReturnType<typeof srdCreatureActor>,
    label: string,
    hero: Pick<Parameters<typeof actionRoom>[0], 'characterClassFeatures' | 'characterPlay'> = {
      characterClassFeatures: [ironWill, oldSoldier]
    }
  ) {
    const creature = forceOnFailedSave(
      directedAreaWolf({
        shapeKind: 'LINE',
        length: { amount: 20, unit: 'FEET' },
        width: { amount: 5, unit: 'FEET' }
      }),
      'AWAY_FROM_SOURCE',
      20,
      undefined,
      {
        id: 'strike',
        damageTypeId: SRD_DAMAGE_TYPES.find(({ code }) => code === 'BLUDGEONING')!.id,
        diceConfig: '1d6',
        savingThrow: {
          id: 'strike-save',
          dcMethod: 'FIXED_DC',
          abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.DEXTERITY,
          baseDc: 13
        },
        conditionId: srdSystemRecord.conditionTypes.find(({ code }) => code === 'PRONE')!.id
      }
    )
    const room = await actionRoom({
      fallbackRoll: 0,
      actors: [
        srdCreatureActor({ id: WOLF_ID, creature }),
        srdCreatureActor({ id: MOVER_ID, creature: plainWolf }),
        behind
      ],
      positions: {
        [WOLF_ID]: { x: 150, y: 150 },
        [MOVER_ID]: { x: 250, y: 150 },
        [behind.id]: { x: 550, y: 150 }
      },
      ...hero,
      playerControlledActorIds: [HERO_ID],
      ownerFeatureId: creatureFeature(creature, 'Bite').id
    })
    const started = await room.startDirectedAreaAction({ x: 200, y: 150 }, { x: 600, y: 150 })
    expect(started.answer.type, JSON.stringify(started.answer)).toBe('COMMAND_COMMITTED')
    await answerAllSaves(room)
    await decide(room, behind.id, label)
    await answerAllSaves(room)
    return room
  }
  const resistance = creatureFeature(legendaryWolf, 'Legendary Resistance (3/Day)')
  const chargeUsed = async (room: Room) => {
    const row = (await readRoomHistory(room.room.base.stub)).actors.find(
      ({ id }) => id === RESISTER_ID
    )
    return featureChargeUsed(readStoredRunActor(row!), resistance.id)
  }

  it.each([
    { second: 'uses another', label: 'Legendary Resistance', used: 2 },
    { second: 'keeps the rest', label: null, used: 1 }
  ])('spends a Creature’s charge for each success when it $second', async ({ label, used }) => {
    const room = await struckTwice(
      srdCreatureActor({ id: RESISTER_ID, creature: legendaryWolf }),
      'Legendary Resistance'
    )
    await decide(room, RESISTER_ID, label)
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
    expect(await chargeUsed(room)).toBe(used)
    await undo(room)
    expect(await chargeUsed(room)).toBe(0)
  })

  it.each([
    { second: 'uses another', label: 'Old Soldier', used: 2 },
    { second: 'keeps the rest', label: null, used: 1 }
  ])('spends a Character’s use for each success when it $second', async ({ label, used }) => {
    const room = await struckTwice(character(HERO_ID, HERO_CHARACTER_ID), 'Old Soldier')
    const { hitPoints } = await sheetOf(room)
    await decide(room, HERO_ID, label)
    expect(await readPendingActionDecision(room.room.base.stub)).toBeNull()
    const struck = await sheetOf(room)
    expect(struck.used).toEqual({ 'Old Soldier': used })
    expect(struck.conditionIds).toHaveLength(label ? 0 : 1)
    await undo(room)
    expect(await sheetOf(room)).toMatchObject({ used: {}, hitPoints, conditionIds: [] })
  })

  it('gives back the use that kept it up after the one that turned its first save', async () => {
    const room = await struckTwice(character(HERO_ID, HERO_CHARACTER_ID), 'Old Soldier', {
      characterClassFeatures: [
        {
          ...oldSoldier,
          grants: {
            modifiers: [
              ...oldSoldier.grants!.modifiers!,
              ...halfOrc.features!.find(({ label }) => label === 'Relentless Endurance')!.grants!
                .modifiers!
            ]
          }
        }
      ],
      characterPlay: { currentHitPoints: 1 }
    })
    await decide(room, HERO_ID, null)
    expect(await sheetOf(room)).toMatchObject({ hitPoints: 1, used: { 'Old Soldier': 2 } })
    await undo(room)
    expect(await sheetOf(room)).toMatchObject({ hitPoints: 1, used: {}, conditionIds: [] })
  })

  it('does not offer a use its first save took', async () => {
    const room = await struckTwice(character(HERO_ID, HERO_CHARACTER_ID), 'Iron Will')
    const { pending } = await room.pendingDecision()
    if (pending.kind !== 'AREA_SAVES') throw new Error('Expected the area saves.')
    expect(pending.failedSaveChoice).toMatchObject([
      { actorId: HERO_ID, options: [{ label: 'Old Soldier', remaining: 2 }] }
    ])
    expect(pending.failedSaveChoice[0]!.options).toHaveLength(1)
  })
})
