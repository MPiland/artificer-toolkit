import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import type { EncounterRuleWarningCodeDto } from '@artificer-toolkit/schema/shared/encounterRuleWarnings'
import { telepathicBond } from '@artificer-toolkit/source-data/srd/spells/telepathic-bond.js'
import { transportViaPlants } from '@artificer-toolkit/source-data/srd/spells/transport-via-plants.js'
import type { SpellAuthored } from '@artificer-toolkit/shared/authored'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'

const CHARACTER_ACTOR_ID = testUuid(0x8b0)
const CHARACTER_ID = testUuid(0x8b1)
const WOLF_IDS = [0x8b2, 0x8b3].map(testUuid)
const DULL_ID = testUuid(0x8b4)
const RANGE_UNCHECKED: EncounterRuleWarningCodeDto[] = ['TARGET_RANGE_UNCHECKED']
const TOO_DULL: EncounterRuleWarningCodeDto[] = [
  'TARGET_ABILITY_EXCLUDED',
  'TARGET_RANGE_UNCHECKED'
]

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

const castingRoom = (spell: SpellAuthored) =>
  actionRoom({
    actors: [
      characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID }),
      ...WOLF_IDS.map((id) =>
        srdCreatureActor({ id, creature: plainWolf, disposition: 'FRIENDLY' })
      ),
      srdCreatureActor({
        id: DULL_ID,
        disposition: 'FRIENDLY',
        creature: { ...plainWolf, abilityScores: { ...plainWolf.abilityScores, INTELLIGENCE: 2 } }
      })
    ],
    characterSpellcasting: { spells: [spell], prepared: [spell.id] },
    characterAction: (action) => action.label.startsWith(spell.label),
    rolls: [],
    fallbackRoll: 5
  })

type CastingRoom = Awaited<ReturnType<typeof castingRoom>>

const commit = (answer: { type: string }) =>
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

const undo = async (room: CastingRoom) =>
  commit(
    await room.send({
      type: 'REVERT_LAST_ACTION',
      encounterId: room.room.encounterId,
      commandId: crypto.randomUUID(),
      expectedVersion: await room.version()
    })
  )

/** What each effect held in the room states, and the turns it has left. */
async function heldRulings(room: CastingRoom) {
  const { activeEffects, characterEffects } = await readRoomHistory(room.room.base.stub)
  return [...activeEffects, ...characterEffects].map(({ definitionJson, lifecycle }) => ({
    contributions: JSON.parse(definitionJson).stateContributions,
    remainingTicks: lifecycle.remainingTicks
  }))
}

const ruling = (label: string, text: string) => [
  expect.objectContaining({
    kind: 'GM_RULING',
    label,
    instructions: expect.stringContaining(text)
  })
]

describe('Telepathic Bond leaves the chosen creatures a timed GM ruling (SPELLS-28.1)', () => {
  it('leaves each chosen creature the ruling for an hour, and undoes them together', async () => {
    const room = await castingRoom(telepathicBond)
    const chosen = [CHARACTER_ACTOR_ID, ...WOLF_IDS]

    commit((await room.startActorsAction(chosen, RANGE_UNCHECKED, false)).answer)
    const { activeEffects, characterEffects } = await readRoomHistory(room.room.base.stub)
    expect(activeEffects.map((effect) => effect.targetActorId).sort()).toEqual([...WOLF_IDS].sort())
    expect(characterEffects).toHaveLength(1)
    const held = {
      contributions: ruling('Telepathic Link', 'communicate telepathically through the bond'),
      remainingTicks: 600
    }
    // The caster's own turn is still running, so its end counts one more.
    expect(await heldRulings(room)).toEqual([held, held, { ...held, remainingTicks: 601 }])

    await undo(room)
    expect(await heldRulings(room)).toEqual([])
  }, 120000)

  it('warns, overridably, for a creature too dull for the spell to affect', async () => {
    const room = await castingRoom(telepathicBond)
    const chosen = [CHARACTER_ACTOR_ID, WOLF_IDS[0]!, DULL_ID]

    const refused = await room.startActorsAction(chosen, RANGE_UNCHECKED, false)
    expect(refused.answer).toMatchObject({
      type: 'COMMAND_REJECTED',
      reason: 'RULE_WARNINGS',
      // Both warnings, whichever the room evaluates first.
      warnings: expect.arrayContaining([
        expect.objectContaining({ code: 'TARGET_ABILITY_EXCLUDED' }),
        expect.objectContaining({ code: 'TARGET_RANGE_UNCHECKED' })
      ])
    })
    expect(refused.answer).toMatchObject({ warnings: { length: 2 } })
    commit((await room.startActorsAction(chosen, TOO_DULL, false)).answer)
  }, 120000)
})

describe('Transport via Plants leaves a timed GM ruling (RULES-10.T6)', () => {
  it('holds the ruling for its round, and undoes it', async () => {
    const room = await castingRoom(transportViaPlants)
    commit((await room.startAction(WOLF_IDS[0]!, RANGE_UNCHECKED)).answer)
    expect(await heldRulings(room)).toEqual([
      {
        contributions: ruling('Link Two Plants', 'step into the target plant'),
        remainingTicks: 1
      }
    ])
    await undo(room)
    expect(await heldRulings(room)).toEqual([])
  }, 120000)

  it('warns for its one target when the action excludes a score that low', async () => {
    const [effect] = transportViaPlants.effects!
    const room = await castingRoom({
      ...transportViaPlants,
      effects: [
        {
          ...effect!,
          invocation: {
            ...effect!.invocation,
            targeting: {
              selectionKind: 'SINGLE_TARGET',
              dispositionKind: 'ANY',
              excludesAbilityAtOrBelow: { ability: 'INTELLIGENCE', score: 2 }
            }
          }
        }
      ]
    })
    expect((await room.startAction(DULL_ID, RANGE_UNCHECKED)).answer).toMatchObject({
      type: 'COMMAND_REJECTED',
      reason: 'RULE_WARNINGS',
      warnings: expect.arrayContaining([
        expect.objectContaining({ code: 'TARGET_ABILITY_EXCLUDED' })
      ])
    })
    commit((await room.startAction(DULL_ID, TOO_DULL)).answer)
  }, 120000)
})
