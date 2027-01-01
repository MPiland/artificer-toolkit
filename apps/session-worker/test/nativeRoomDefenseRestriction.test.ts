import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import type { FeatureAuthored } from '@artificer-toolkit/shared/authored'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { magicWeaponsGrants } from '@artificer-toolkit/source-data/srd/creatures/shared.js'
import { defenseGrants } from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { runInDurableObject } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'

/**
 * RULES-9.T10: a homebrew Character's immunity to piercing "from nonmagical attacks" is a modifier
 * with a restriction. At the live table a Wolf's bite does nothing to it, and the same bite made
 * magical by a feature of the Wolf's hurts it.
 */
const WOLF_ID = testUuid(0xe600)
const CHARACTER_ACTOR_ID = testUuid(0xe601)
const CHARACTER_ID = testUuid(0xe602)
const piercing = srdSystemRecord.damageTypes.find(({ code }) => code === 'PIERCING')!.id

const barkSkin: FeatureAuthored = {
  id: testUuid(0xe603),
  label: 'Bark Skin',
  description: 'You are immune to piercing damage from nonmagical attacks.',
  availableAtLevel: 1,
  order: 0,
  grants: {
    modifiers: defenseGrants(testUuid(0xe603), {
      damageDefenses: [{ kind: 'IMMUNITY', damageTypeIds: [piercing], bypassedBy: ['MAGICAL'] }]
    })
  }
}
const moonWolf: CreatureAuthored = {
  ...plainWolf,
  id: testUuid(0xe604),
  features: [
    ...plainWolf.features,
    {
      id: testUuid(0xe605),
      label: 'Moonlit Fangs',
      description: 'Its bite is magical.',
      order: 50,
      grants: magicWeaponsGrants(900, 1)
    }
  ]
}

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** The hit points the Character loses to one bite that hits. */
async function hitPointsLostToBite(creature: CreatureAuthored) {
  const room = await actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature }),
      characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID })
    ],
    characterClassFeatures: [barkSkin],
    ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
    autoRoll: 'EVERYONE',
    // Every die shows its second-highest d20 face: the bite hits.
    fallbackRoll: 18
  })
  const hitPoints = () =>
    runInDurableObject(room.room.base.stub, (_instance, context) => {
      const row = new RoomEncounterStore(context.storage)
        .documents('characterPlayStates')
        .find((candidate) => candidate.characterId === CHARACTER_ID)
      if (!row) throw new Error('The room holds no play state for the Character.')
      return readCharacterPlay(row).hitpoints.current
    })
  const before = await hitPoints()
  const { answer } = await room.startAction(CHARACTER_ACTOR_ID, [], room.sceneContext(1))
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  return before - (await hitPoints())
}

describe('a homebrew Character immune to piercing from nonmagical attacks', () => {
  it('takes nothing from a Wolf’s bite, and is hurt by the same bite made magical', async () => {
    expect(await hitPointsLostToBite(plainWolf)).toBe(0)
    expect(await hitPointsLostToBite(moonWolf)).toBeGreaterThan(0)
  }, 120000)
})
