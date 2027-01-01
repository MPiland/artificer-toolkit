import { runInDurableObject } from 'cloudflare:test'
import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { readCharacterPlay } from '@artificer-toolkit/schema/projections/characterStoredState'
import { monk } from '@artificer-toolkit/source-data/srd/classes/monk.js'
import { warlock } from '@artificer-toolkit/source-data/srd/classes/warlock.js'
import { wayOfTheOpenHand } from '@artificer-toolkit/source-data/srd/classes/way-of-the-open-hand.js'
import { conditionTypeId } from '@artificer-toolkit/source-data/srd/spells/shared.js'
import { SRD_DAMAGE_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-6.1: the SRD's Empty Body and Gaze of Two Minds each leave their user several lasting
 * results from one use. RULES-7: a result its user starts on its own turn is counted from its next
 * end of turn, so Empty Body lasts its full minute; Gaze counts its user's turn ends by authoring.
 */

const HERO_ACTOR_ID = testUuid(0xd730)
const HERO_ID = testUuid(0xd731)
const WOLF_ID = testUuid(0xd732)
const KI_COST = 4

const invocation = warlock.features
  ?.flatMap((feature) => feature.options ?? [])
  .find(({ label }) => label === 'Gaze of Two Minds')
if (!invocation?.id || !invocation.label)
  throw new Error('The SRD Warlock has no Gaze of Two Minds.')
// The room's Character is a first-level Fighter; the effect is the SRD invocation's own.
const gazeOfTwoMinds = {
  ...invocation,
  id: invocation.id,
  label: invocation.label,
  restrictions: undefined,
  availableAtLevel: 1
}

// The room's Class carries only the features a test names.
const emptyBody = monk.features?.find(({ label }) => label === 'Empty Body')
if (!emptyBody) throw new Error('The SRD Monk has no Empty Body.')

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

/** The Character uses the action labelled `label` on itself; a Wolf acts after it. */
async function selfActionRoom(
  label: string,
  config: Pick<Parameters<typeof actionRoom>[0], 'characterPlay' | 'characterClassFeatures'>
) {
  const fixture = await actionRoom({
    ...config,
    actors: [
      characterActor({ id: HERO_ACTOR_ID, characterId: HERO_ID }),
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf })
    ],
    characterAction: (action) => action.label.startsWith(label),
    rolls: []
  })
  const { answer } = await fixture.startAction(
    HERO_ACTOR_ID,
    [],
    null,
    null,
    fixture.actionId,
    HERO_ACTOR_ID
  )
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  return fixture
}

type Room = Awaited<ReturnType<typeof selfActionRoom>>

/** What the Character holds: its conditions, its spent uses, and each held effect's modifier domains. */
async function held(fixture: Room) {
  const { characterEffects } = await readRoomHistory(fixture.room.base.stub)
  const play = await runInDurableObject(fixture.room.base.stub, (_instance, context) => {
    const row = new RoomEncounterStore(context.storage)
      .documents('characterPlayStates')
      .find((candidate) => candidate.characterId === HERO_ID)
    if (!row) throw new Error('Missing room Character play state.')
    return readCharacterPlay(row)
  })
  return {
    conditions: (play.conditions ?? []).map(({ conditionTypeId: id }) => id).sort(),
    used: play.resourceUsage.reduce((total, { used }) => total + used, 0),
    grants: characterEffects.map(({ definitionJson }) =>
      (
        JSON.parse(definitionJson) as {
          stateContributions: {
            modifiers?: { valueDomainCode: string; payload?: { damageTypeIds?: string[] } }[]
          }[]
        }
      ).stateContributions.flatMap(({ modifiers = [] }) =>
        modifiers.map(({ valueDomainCode, payload }) => ({
          valueDomainCode,
          damageTypeIds: payload?.damageTypeIds
        }))
      )
    )
  }
}

describe('a self action that leaves several lasting results (RULES-6.1)', () => {
  it('Empty Body spends 4 ki for invisibility and its resistances, which last past the round', async () => {
    const fixture = await selfActionRoom('Empty Body', {
      characterClassFeatures: [emptyBody],
      characterPlay: { characterClass: monk, characterSubclass: wayOfTheOpenHand, classLevel: 18 }
    })
    // One effect holds the condition and one resistance, to every damage type but force.
    const invisibleAndResistant = {
      conditions: [conditionTypeId('INVISIBLE')],
      used: KI_COST,
      grants: [
        [
          {
            valueDomainCode: 'DAMAGE_RESISTANCE',
            damageTypeIds: SRD_DAMAGE_TYPES.filter(({ code }) => code !== 'FORCE').map(
              ({ id }) => id
            )
          }
        ]
      ]
    }
    expect(await held(fixture)).toEqual(invisibleAndResistant)

    // The Monk's turn ends, then the Wolf's: the minute has barely begun.
    await fixture.advanceTurn()
    await fixture.advanceTurn()

    expect(await held(fixture)).toEqual(invisibleAndResistant)

    // RULES-7: the turn it was used on takes none of the minute. It is held through the Monk's
    // tenth following turn and ends with that turn.
    for (let turn = 2; turn < 20; turn += 1) await fixture.advanceTurn()
    expect(await held(fixture)).toEqual(invisibleAndResistant)
    await fixture.advanceTurn()
    expect(await held(fixture)).toEqual({ conditions: [], used: KI_COST, grants: [] })
  }, 240000)

  it('Gaze of Two Minds blinds and deafens its user, and both end together', async () => {
    const fixture = await selfActionRoom('Gaze of Two Minds', {
      characterClassFeatures: [gazeOfTwoMinds]
    })
    const blindAndDeaf = await held(fixture)
    expect(blindAndDeaf).toEqual({
      conditions: [conditionTypeId('BLINDED'), conditionTypeId('DEAFENED')].sort(),
      used: 0,
      grants: [[]]
    })

    // The turn it was used on ends, then the Wolf's: it lasts until the end of the Warlock's next turn.
    await fixture.advanceTurn()
    await fixture.advanceTurn()
    expect(await held(fixture)).toEqual(blindAndDeaf)
    await fixture.advanceTurn()
    expect(await held(fixture)).toEqual({ conditions: [], used: 0, grants: [] })
  }, 120000)
})
