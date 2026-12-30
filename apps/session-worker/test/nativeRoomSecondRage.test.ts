import { runInDurableObject } from 'cloudflare:test'
import { readCharacterEffect } from '@artificer-toolkit/encounter-persistence/effectReads'
import { srdByLabel } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { plannedModifierGrant } from '@artificer-toolkit/rules-runtime/testing/modifierGrantFixture'
import { barbarian, RAGE_EFFECT_ID } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { afterEach, describe, expect, it } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readActorHitPoints, readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-7 through the room: a Barbarian who rages again while raging holds two Rage rows, and the
 * damage roll still adds the Rage bonus once. Ending the newer row leaves the older one counting.
 */

const CHARACTER_ACTOR_ID = testUuid(0x9f60)
const CHARACTER_ID = testUuid(0x9f61)
const WOLF_ID = testUuid(0x9f62)
const RAGE_ID = testUuid(0x9f63)

const rageFeature = srdByLabel(barbarian.features ?? [], 'Rage')
const rage = rageFeature.effects?.[0]

afterEach(() => {
  closeTrackedSockets()
})

/**
 * A room on a level 3 Barbarian's turn, already raging when `raging`. Its attack d20 shows 15 (a
 * hit) and its d4 shows 2.
 */
async function barbarianRoom(raging: boolean) {
  if (!rage || rage.id !== RAGE_EFFECT_ID) throw new Error('The SRD Rage has no Rage effect.')
  return actionRoom({
    autoRoll: 'BOTH',
    rolls: Array.from({ length: 12 }, (_, index) => (index % 2 === 0 ? 14 : 1)),
    actors: [
      characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID }),
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf, disposition: 'HOSTILE' })
    ],
    characterAction: (action) => action.label.includes('Club'),
    characterClassFeatures: [rageFeature],
    characterPlay: { equipped: true, characterClass: barbarian, classLevel: 3 },
    seed: async ({ effects, encounterId, occurredAt }) => {
      if (!raging) return
      const planned = plannedModifierGrant({
        encounterId,
        sourceActorId: CHARACTER_ACTOR_ID,
        holderActorId: CHARACTER_ACTOR_ID,
        lifecycle: {},
        rounds: 10,
        effect: rage,
        sourceLabel: 'Rage',
        keepAuthoredEffectId: true
      })
      await effects.create({
        id: RAGE_ID,
        // The room fixture moves a Character actor's effects onto the Character, as a live Run holds them.
        owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: CHARACTER_ACTOR_ID },
        definition: planned.definition,
        lifecycle: planned.lifecycle,
        occurredAt
      })
    }
  })
}

type Room = Awaited<ReturnType<typeof barbarianRoom>>

/** The ids of the Rage rows the Character holds, as the room keeps them on the Character. */
async function heldRageIds(room: Room) {
  const { characterEffects } = await readRoomHistory(room.room.base.stub)
  return characterEffects
    .filter((row) => readCharacterEffect(row).definition.authoredEffectId === RAGE_EFFECT_ID)
    .map(({ id }) => id)
}

/** Enters a rage through the room's own Rage action. */
async function enterRage(room: Room) {
  const rageId = (await room.actionChoices()).actions.find(({ label }) => label === 'Rage')?.id
  if (!rageId) throw new Error('The room offers no Rage.')
  const { answer } = await room.startAction(CHARACTER_ACTOR_ID, [], null, null, rageId)
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
}

/** The damage the Club attack deals the Wolf, read from the hit points the room stores. */
async function clubDamage(room: Room) {
  const before = readActorHitPoints(await readRoomHistory(room.room.base.stub), WOLF_ID)
  const { answer } = await room.startAction(WOLF_ID, ['TARGET_RANGE_UNCHECKED'])
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  return before - readActorHitPoints(await readRoomHistory(room.room.base.stub), WOLF_ID)
}

describe('a second Rage while raging in the room (RULES-7)', () => {
  it('adds the Rage damage bonus once to the real roll', async () => {
    const unraged = await clubDamage(await barbarianRoom(false))
    const raging = await clubDamage(await barbarianRoom(true))
    expect(raging).toBe(unraged + 2)

    const room = await barbarianRoom(true)
    await enterRage(room)
    expect(await heldRageIds(room)).toHaveLength(2)
    expect(await clubDamage(room)).toBe(raging)
  })

  it('leaves the older Rage counting when the newer one ends', async () => {
    const room = await barbarianRoom(true)
    await enterRage(room)
    const newer = (await heldRageIds(room)).find((id) => id !== RAGE_ID)
    if (!newer) throw new Error('The second Rage left no row.')
    const streamVersion = await runInDurableObject(room.room.base.stub, (_instance, context) => {
      const row = new RoomEncounterStore(context.storage)
        .documents('characterPlayStates')
        .find((candidate) => candidate.characterId === CHARACTER_ID)
      if (!row) throw new Error('Missing room Character play state.')
      return row.streamVersion
    })
    const commandId = crypto.randomUUID()
    const answer = await room.room.send(commandId, {
      scope: 'CHARACTER_SHEET',
      characterId: CHARACTER_ID,
      encounterId: room.room.encounterId,
      command: {
        type: 'END_ACTIVE_EFFECT',
        commandId,
        expectedVersion: streamVersion,
        effectId: newer
      }
    })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    expect(await heldRageIds(room)).toEqual([RAGE_ID])

    const unraged = await clubDamage(await barbarianRoom(false))
    expect(await clubDamage(room)).toBe(unraged + 2)
  })
})
