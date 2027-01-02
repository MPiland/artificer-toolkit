import { runInDurableObject } from 'cloudflare:test'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { SRD, srdByLabel } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import { plannedModifierGrant } from '@artificer-toolkit/rules-runtime/testing/modifierGrantFixture'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import type { SpellAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { halfOrc } from '@artificer-toolkit/source-data/srd/races/half-orc.js'
import { deathWard } from '@artificer-toolkit/source-data/srd/spells/death-ward.js'
import { magicMissile } from '@artificer-toolkit/source-data/srd/spells/magic-missile.js'
import { scorchingRay } from '@artificer-toolkit/source-data/srd/spells/scorching-ray.js'
import {
  SRD_ABILITY_DEFINITION_IDS,
  SRD_DAMAGE_TYPES,
  srdSystemRecord
} from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import { actionRoom, directedAreaWolf, forceOnFailedSave } from './actionRoomFixture.js'
import { answerAllSaves, areaReceipts, vitalsOf } from './areaRoomReads.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-9.T4a through the room: one action that damages a creature more than once, when something it
 * holds keeps it up at 1 hit point on an earlier hit. Each later hit meets the hit points and the uses
 * the earlier one left.
 */

const SOURCE_ID = testUuid(0x3c00)
const CASTER_CHARACTER_ID = testUuid(0x3c01)
const TARGET_ID = testUuid(0x3c02)
const TARGET_CHARACTER_ID = testUuid(0x3c03)
const WARD_ID = testUuid(0x3c04)
const UNCONSCIOUS_ID = srdSystemRecord.conditionTypes.find(({ code }) => code === 'UNCONSCIOUS')!.id

/** The SRD Half-Orc's own feature: one use, 1 hit point instead of 0. */
const relentlessEndurance = halfOrc.features!.find(
  ({ label }) => label === 'Relentless Endurance'
)! as ClassFeature
const twoUses: ClassFeature = {
  ...relentlessEndurance,
  charges: {
    id: relentlessEndurance.charges!.id,
    limitKind: 'FIXED_AMOUNT',
    scalingKind: 'NONE',
    resetKind: 'LONG_REST',
    amount: 2
  }
}

afterEach(closeTrackedSockets)

const character = (id: string, characterId: string) => ({
  ...characterActor({ id, characterId }),
  snapshot: { kind: 'CHARACTER' as const, id: characterId, systemId: srdSystemRecord.id }
})

type RoomConfig = Parameters<typeof actionRoom>[0]
type Room = Awaited<ReturnType<typeof actionRoom>>

/** A second Character as the target, holding `features`; every Character starts at 1 hit point. */
const targetCharacter = (features: readonly ClassFeature[]) => ({
  characterPlay: { currentHitPoints: 1 },
  secondCharacter: {
    characterId: TARGET_CHARACTER_ID,
    classFeatures: features,
    play: { currentHitPoints: 1 }
  }
})

/** A cast of `spell` that names the target twice. */
async function castTwice(
  spell: SpellAuthored,
  label: string,
  features: readonly ClassFeature[],
  seed?: RoomConfig['seed']
) {
  const room = await actionRoom({
    ...targetCharacter(features),
    actors: [character(SOURCE_ID, CASTER_CHARACTER_ID), character(TARGET_ID, TARGET_CHARACTER_ID)],
    characterSpellcasting: { spells: [spell], prepared: [spell.id] },
    characterAction: (action) => action.label === label,
    // Every attack roll is a 19.
    fallbackRoll: 18,
    autoRoll: 'BOTH',
    ...(seed && { seed })
  })
  const { answer } = await room.startActorsAction([TARGET_ID, TARGET_ID], [], true)
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  return room
}

/** A line that damages and pushes the target 20 feet, which then takes the collision's own damage. */
async function pushed(features: readonly ClassFeature[]) {
  const line = directedAreaWolf({
    shapeKind: 'LINE',
    length: { amount: 5, unit: 'FEET' },
    width: { amount: 5, unit: 'FEET' }
  })
  const pushing = forceOnFailedSave(line, 'AWAY_FROM_SOURCE', 20, undefined, {
    id: 'repeat-collision',
    damageTypeId: SRD_DAMAGE_TYPES.find(({ code }) => code === 'BLUDGEONING')!.id,
    diceConfig: '1d6',
    savingThrow: {
      id: 'repeat-collision-save',
      dcMethod: 'FIXED_DC',
      abilityDefinitionId: SRD_ABILITY_DEFINITION_IDS.DEXTERITY,
      baseDc: 13
    },
    conditionId: srdSystemRecord.conditionTypes.find(({ code }) => code === 'PRONE')!.id
  })
  const failed = (creature: typeof line) =>
    creatureFeature(creature, 'Bite').effects![0]!.paths.find(
      ({ pathCode }) => pathCode === 'ON_SAVE_FAIL'
    )!
  const damage = failed(line)
  const push = failed(pushing)
  if (damage.selectionKind !== 'FIXED' || push.selectionKind !== 'FIXED')
    throw new Error('The line has no fixed failure.')
  push.results = [
    ...damage.results,
    ...push.results.map((result) => ({ ...result, order: damage.results.length + 1 }))
  ]
  const room = await actionRoom({
    characterPlay: { currentHitPoints: 1 },
    characterClassFeatures: features,
    actors: [
      srdCreatureActor({ id: SOURCE_ID, creature: pushing }),
      character(TARGET_ID, TARGET_CHARACTER_ID)
    ],
    ownerFeatureId: creatureFeature(pushing, 'Bite').id,
    fallbackRoll: 0
  })
  const { answer } = await room.startDirectedAreaAction({ x: 200, y: 150 }, { x: 500, y: 150 })
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  await answerAllSaves(room)
  return room
}

/** The target's Sheet: its hit points, its death saves, its conditions and the uses it spent. */
function sheetOf(room: Room) {
  return runInDurableObject(room.room.base.stub, (_instance, context) => {
    const play = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((row) => row.characterId === TARGET_CHARACTER_ID)
    if (!play) throw new Error('Missing room Character play state.')
    const { hitpoints, conditions, resourceUsage } = readCharacterPlay(play)
    return {
      hitPoints: hitpoints.current,
      deathSaveFailures: hitpoints.deathSaves.failures,
      conditionIds: (conditions ?? []).map(({ conditionTypeId }) => conditionTypeId),
      used: resourceUsage.reduce(
        (sum, { owner, used }) =>
          owner.kind === 'AUTHORED_SOURCE' && owner.chargeId === relentlessEndurance.charges!.id
            ? sum + used
            : sum,
        0
      )
    }
  })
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

/** The hit points each of the target's hits left it at. */
async function hitPointsAfterEachHit(room: Room) {
  return areaReceipts(await readRoomHistory(room.room.base.stub)).children.map(
    ({ outputs }) => outputs.targetTransition.after.currentHitPoints
  )
}

const unhurt = { hitPoints: 1, deathSaveFailures: 0, conditionIds: [], used: 0 }

describe.each([
  {
    action: 'two rays of an attack list',
    act: (features: readonly ClassFeature[]) =>
      castTwice(scorchingRay, 'Scorching Ray (2nd level)', features)
  },
  {
    action: 'two darts that need no roll',
    act: (features: readonly ClassFeature[]) =>
      castTwice(magicMissile, 'Magic Missile (1st level)', features)
  },
  { action: 'an area and the collision of its push', act: pushed }
])('a Character at 1 hit point hit twice by $action', ({ act }) => {
  it('is kept up by its one use, then drops to 0, and the undo gives both back', async () => {
    const room = await act([relentlessEndurance])
    expect(await hitPointsAfterEachHit(room)).toEqual([1, 0])
    expect(await sheetOf(room)).toEqual({
      hitPoints: 0,
      deathSaveFailures: 0,
      conditionIds: [UNCONSCIOUS_ID],
      used: 1
    })
    await undo(room)
    expect(await sheetOf(room)).toEqual(unhurt)
  })

  it('is kept up twice by two uses, and the undo gives both back', async () => {
    const room = await act([twoUses])
    expect(await hitPointsAfterEachHit(room)).toEqual([1, 1])
    expect(await sheetOf(room)).toEqual({ ...unhurt, used: 2 })
    await undo(room)
    expect(await sheetOf(room)).toEqual(unhurt)
  })
})

describe('a creature hit twice by one action, kept up by something else', () => {
  it('spends a Death Ward on the first hit and drops to 0 on the second', async () => {
    const [effect] = spellEffectsAsCast(deathWard)
    const room = await castTwice(
      scorchingRay,
      'Scorching Ray (2nd level)',
      [],
      async ({ effects, encounterId, occurredAt }) => {
        const planned = plannedModifierGrant({
          encounterId,
          sourceActorId: TARGET_ID,
          holderActorId: TARGET_ID,
          lifecycle: {},
          effect: effect!,
          sourceLabel: deathWard.label
        })
        await effects.create({
          id: WARD_ID,
          owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: TARGET_ID },
          definition: planned.definition,
          lifecycle: { ...planned.lifecycle, remainingUses: 1 },
          occurredAt
        })
      }
    )
    const wards = async () =>
      (await readRoomHistory(room.room.base.stub)).characterEffects.filter(
        ({ id }) => id === WARD_ID
      )
    expect(await hitPointsAfterEachHit(room)).toEqual([1, 0])
    expect(await wards()).toEqual([])
    await undo(room)
    expect(await sheetOf(room)).toEqual(unhurt)
    expect(await wards()).toMatchObject([{ lifecycle: { remainingUses: 1 } }])
  })

  it('asks a Zombie for its Undead Fortitude save on each hit', async () => {
    const room = await actionRoom({
      actors: [
        character(SOURCE_ID, CASTER_CHARACTER_ID),
        srdCreatureActor({
          id: TARGET_ID,
          creature: srdByLabel(SRD.creatures, 'Zombie'),
          currentHitPoints: 1
        })
      ],
      characterSpellcasting: { spells: [scorchingRay], prepared: [scorchingRay.id] },
      characterPlay: { currentHitPoints: 1 },
      characterAction: (action) => action.label === 'Scorching Ray (2nd level)',
      fallbackRoll: 18,
      autoRoll: 'BOTH'
    })
    const { answer } = await room.startActorsAction([TARGET_ID, TARGET_ID], [], true)
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    // A 19 and its Constitution modifier pass DC 5 plus each ray's damage.
    expect(await hitPointsAfterEachHit(room)).toEqual([1, 1])
    expect(
      vitalsOf(await readRoomHistory(room.room.base.stub)).find(({ id }) => id === TARGET_ID)
    ).toMatchObject({ currentHitPoints: 1 })
  })
})
