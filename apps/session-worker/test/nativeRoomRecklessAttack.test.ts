import {
  characterActor,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { barbarian } from '@artificer-toolkit/source-data/srd/classes/barbarian.js'
import { berserker } from '@artificer-toolkit/source-data/srd/creatures/berserker.js'
import { minotaur } from '@artificer-toolkit/source-data/srd/creatures/minotaur.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { readRoomHistory } from './roomHistoryReads.js'

/**
 * RULES-6.1: one use applies two lasting effects that end at different times. The SRD's reckless
 * attacks give advantage on the holder's melee weapon attack rolls until the end of the turn they
 * are used on, and advantage on attack rolls against the holder until the start of its next turn.
 */

const CHARACTER_ACTOR_ID = testUuid(0xd6a0)
const CHARACTER_ID = testUuid(0xd6a1)
const CREATURE_ID = testUuid(0xd6a2)

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

function reckless(record: { features?: readonly { id: string; label: string }[] }, label: string) {
  const feature = record.features?.find((candidate) => candidate.label === label)
  if (!feature) throw new Error(`The SRD record authors ${label}.`)
  return feature
}

/** The Character (acting first) faces `creature`; both know their SRD reckless attack. */
async function recklessRoom(creature: CreatureAuthored) {
  const recklessAttack = barbarian.features?.find(({ label }) => label === 'Reckless Attack')
  if (!recklessAttack) throw new Error('The SRD Barbarian authors Reckless Attack.')
  const foe = srdCreatureActor({ id: CREATURE_ID, creature })
  const room = await actionRoom({
    autoRoll: 'BOTH',
    rolls: [],
    actors: [
      {
        ...characterActor({ id: CHARACTER_ACTOR_ID, characterId: CHARACTER_ID }),
        // Initiative reads the Character's frozen identity, which a turn change checks.
        snapshot: { kind: 'CHARACTER', id: CHARACTER_ID, systemId: srdSystemRecord.id }
      },
      foe
    ],
    // The room's Character is 1st level; the Barbarian gains the feature at 2nd.
    characterClassFeatures: [{ ...recklessAttack, availableAtLevel: 1 }],
    characterAction: (action) => action.label === 'Reckless Attack'
  })
  return {
    characterAttacksRecklessly: () => room.startAction(CHARACTER_ACTOR_ID),
    creatureAttacksRecklessly: () =>
      room.startAction(
        CREATURE_ID,
        [],
        null,
        null,
        room.featureActionId(foe, reckless(creature, 'Reckless').id),
        CREATURE_ID
      ),
    advanceTurn: () => room.advanceTurn(),
    /** The modifier grants each actor holds, one entry per held effect. */
    async held() {
      const stored = await readRoomHistory(room.room.base.stub)
      const grants = ({ definitionJson }: { definitionJson: string }) =>
        (
          JSON.parse(definitionJson) as {
            stateContributions: {
              kind: string
              modifiers?: { valueDomainCode: string; domain: Record<string, unknown> }[]
            }[]
          }
        ).stateContributions.flatMap(({ modifiers = [] }) =>
          modifiers.map(({ valueDomainCode, domain }) => [valueDomainCode, domain])
        )
      return {
        [CHARACTER_ACTOR_ID]: stored.characterEffects.map(grants),
        [CREATURE_ID]: stored.activeEffects
          .filter(({ targetActorId }) => targetActorId === CREATURE_ID)
          .map(grants)
      }
    }
  }
}

const ATTACKS_AGAINST_IT = ['MELEE', 'RANGED', 'SPELL', 'UNARMED'].map((attackDomain) => [
  'ATTACKS_AGAINST',
  { attackDomain, requiresHolderSeesAttacker: false }
])

describe('a reckless attack, whose two grants end at different times (RULES-6.1)', () => {
  it("a Barbarian's advantage ends with its turn, and its foes' at the start of its next", async () => {
    const room = await recklessRoom(berserker)

    const { answer } = await room.characterAttacksRecklessly()
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

    // Only melee weapon attacks using Strength gain advantage.
    const own = [['ATTACK_ROLL', { attackDomain: 'MELEE', ability: 'STRENGTH' }]]
    expect(await room.held()).toEqual({
      [CHARACTER_ACTOR_ID]: [own, ATTACKS_AGAINST_IT],
      [CREATURE_ID]: []
    })
    // The Character's turn ends.
    await room.advanceTurn()
    expect((await room.held())[CHARACTER_ACTOR_ID]).toEqual([ATTACKS_AGAINST_IT])
    // The Creature's turn ends and the Character's next turn starts.
    await room.advanceTurn()
    expect((await room.held())[CHARACTER_ACTOR_ID]).toEqual([])
  }, 120000)

  it.each([
    ['Berserker', berserker],
    ['Minotaur', minotaur]
  ] as const)(
    "a %s's advantage ends with its turn, and its foes' at the start of its next",
    async (_label, creature) => {
      const room = await recklessRoom(creature)
      await room.advanceTurn()

      const { answer } = await room.creatureAttacksRecklessly()
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

      // Every melee weapon attack gains advantage: no ability narrows it.
      expect(await room.held()).toEqual({
        [CHARACTER_ACTOR_ID]: [],
        [CREATURE_ID]: [[['ATTACK_ROLL', { attackDomain: 'MELEE' }]], ATTACKS_AGAINST_IT]
      })
      // The Creature's turn ends.
      await room.advanceTurn()
      expect((await room.held())[CREATURE_ID]).toEqual([ATTACKS_AGAINST_IT])
      // The Character's turn ends and the Creature's next turn starts.
      await room.advanceTurn()
      expect((await room.held())[CREATURE_ID]).toEqual([])
    },
    120000
  )

  it('is refused outside the holder’s own turn', async () => {
    const room = await recklessRoom(berserker)

    const { answer } = await room.creatureAttacksRecklessly()

    expect(answer).toMatchObject({ type: 'COMMAND_REJECTED', reason: 'NOT_CURRENT_ACTOR' })
    expect(await room.held()).toEqual({ [CHARACTER_ACTOR_ID]: [], [CREATURE_ID]: [] })
  }, 120000)
})
