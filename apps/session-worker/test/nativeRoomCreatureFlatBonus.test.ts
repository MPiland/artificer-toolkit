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
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { bless } from '@artificer-toolkit/source-data/srd/spells/bless.js'
import { divineFavor } from '@artificer-toolkit/source-data/srd/spells/divine-favor.js'
import { afterEach, describe, expect, it } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readRoomRollCards } from './roomHistoryReads.js'

/**
 * RULES-7 through the room: a flat bonus a Creature holds from an active effect reaches its own
 * attack, and the action list shows the attack bonus the roll uses. The grants are homebrew, Divine
 * Favor and Bless authored as a flat +2 where the spells roll a d4, so nothing else (a rolled die)
 * could carry them.
 */

const WOLF_ID = testUuid(0x9f70)
const CHARACTER_ACTOR_ID = testUuid(0x9f71)
const CHARACTER_ID = testUuid(0x9f72)
const GRANT_ID = testUuid(0x9f73)
const CHARACTER_HIT_POINTS = 11
const NATURAL = 18
const FLAT_TWO = { modifierKind: 'BONUS', payload: { valueKind: 'FIXED', amount: 2 } } as const
const KEEN_EDGE = withGrantModifiers(spellEffectsAsCast(divineFavor)[0], FLAT_TWO)
const WAR_CHANT = withGrantModifiers(spellEffectsAsCast(bless)[0], FLAT_TWO)

afterEach(() => {
  closeTrackedSockets()
})

/**
 * The SRD Wolf's Bite at a Character on a d20 of 18 with every later die showing 1, the Wolf holding
 * `grant` when one is given: the attack bonus the action list shows, the bonus the roll added, and
 * the damage dealt.
 */
async function bite(grant: typeof KEEN_EDGE | null) {
  const room = await actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf, disposition: 'HOSTILE' }),
      characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID })
    ],
    ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
    autoRoll: 'BOTH',
    rolls: [NATURAL - 1],
    fallbackRoll: 0,
    characterPlay: { currentHitPoints: CHARACTER_HIT_POINTS },
    seed: async ({ effects, encounterId, occurredAt }) => {
      if (!grant) return
      const planned = plannedModifierGrant({
        encounterId,
        sourceActorId: WOLF_ID,
        holderActorId: WOLF_ID,
        lifecycle: {},
        rounds: 10,
        effect: grant,
        sourceLabel: 'Homebrew grant'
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
  const listed = (await room.actionChoices()).actions.find(({ label }) => label.includes('Bite'))
  const { answer } = await room.startAction(CHARACTER_ACTOR_ID, ['TARGET_RANGE_UNCHECKED'])
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  const hitPoints = await runInDurableObject(room.room.base.stub, (_instance, context) => {
    const row = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((candidate) => candidate.characterId === CHARACTER_ID)
    if (!row) throw new Error('Missing room Character play state.')
    return readCharacterPlay(row).hitpoints.current
  })
  const [attackTotal] = (await readRoomRollCards(room.room.base.stub)).flatMap(({ roll }) =>
    roll.source.kind === 'ATTACK' ? [roll.evidence.total] : []
  )
  if (attackTotal === undefined) throw new Error('The Bite rolled no attack.')
  return {
    listedAttackBonus: listed?.attackBonus,
    rolledAttackBonus: attackTotal - NATURAL,
    damage: CHARACTER_HIT_POINTS - hitPoints
  }
}

describe('a flat damage bonus a Creature holds in the room (RULES-7)', () => {
  it('adds the bonus once to the damage of the Creature’s own attack', async () => {
    const plain = (await bite(null)).damage
    expect(plain).toBeGreaterThan(0)
    expect((await bite(KEEN_EDGE)).damage).toBe(plain + 2)
  })

  it('lists the attack bonus the Creature’s roll adds, its held flat bonus included', async () => {
    const plain = await bite(null)
    expect(plain.listedAttackBonus).toBe(plain.rolledAttackBonus)
    const chanted = await bite(WAR_CHANT)
    expect(chanted.rolledAttackBonus).toBe(plain.rolledAttackBonus + 2)
    expect(chanted.listedAttackBonus).toBe(chanted.rolledAttackBonus)
  })
})
