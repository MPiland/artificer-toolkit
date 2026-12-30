import { runInDurableObject } from 'cloudflare:test'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import {
  plannedModifierGrant,
  withGrantModifiers
} from '@artificer-toolkit/rules-runtime/testing/modifierGrantFixture'
import { divineFavor } from '@artificer-toolkit/source-data/srd/spells/divine-favor.js'
import { afterEach, describe, expect, it } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'

/**
 * RULES-7 through the room: a flat damage bonus a Creature holds from an active effect reaches the
 * damage its own attack deals. The grant is homebrew, Divine Favor authored as a flat +2 where the
 * spell rolls a d4, so nothing else (a rolled die) could carry it.
 */

const WOLF_ID = testUuid(0x9f70)
const CHARACTER_ACTOR_ID = testUuid(0x9f71)
const CHARACTER_ID = testUuid(0x9f72)
const GRANT_ID = testUuid(0x9f73)
const CHARACTER_HIT_POINTS = 11

afterEach(() => {
  closeTrackedSockets()
})

/**
 * The damage the SRD Wolf's Bite deals a Character on a d20 of 18 with every later die showing 1,
 * with the Wolf holding the flat +2 damage grant when `holdsGrant`.
 */
async function biteDamage(holdsGrant: boolean) {
  const room = await actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf, disposition: 'HOSTILE' }),
      characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID })
    ],
    ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
    autoRoll: 'BOTH',
    rolls: [17],
    fallbackRoll: 0,
    characterPlay: { currentHitPoints: CHARACTER_HIT_POINTS },
    seed: async ({ effects, encounterId, occurredAt }) => {
      if (!holdsGrant) return
      const planned = plannedModifierGrant({
        encounterId,
        sourceActorId: WOLF_ID,
        holderActorId: WOLF_ID,
        lifecycle: {},
        rounds: 10,
        effect: withGrantModifiers(divineFavor.effects?.[0], {
          modifierKind: 'BONUS',
          payload: { valueKind: 'FIXED', amount: 2 }
        }),
        sourceLabel: 'Keen Edge'
      })
      await effects.create({
        id: GRANT_ID,
        owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: WOLF_ID },
        definition: planned.definition,
        lifecycle: planned.lifecycle,
        occurredAt
      })
    }
  })
  const { answer } = await room.startAction(CHARACTER_ACTOR_ID, ['TARGET_RANGE_UNCHECKED'])
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  const hitPoints = await runInDurableObject(room.room.base.stub, (_instance, context) => {
    const row = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((candidate) => candidate.characterId === CHARACTER_ID)
    if (!row) throw new Error('Missing room Character play state.')
    return readCharacterPlay(row).hitpoints.current
  })
  return CHARACTER_HIT_POINTS - hitPoints
}

describe('a flat damage bonus a Creature holds in the room (RULES-7)', () => {
  it('adds the bonus once to the damage of the Creature’s own attack', async () => {
    const plain = await biteDamage(false)
    expect(plain).toBeGreaterThan(0)
    expect(await biteDamage(true)).toBe(plain + 2)
  })
})
