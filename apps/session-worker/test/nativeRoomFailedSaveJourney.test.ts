import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { failedSaveSuccessGrant } from '@artificer-toolkit/rules-runtime/testing/failedSaveSuccess'
import { plannedTimedCondition } from '@artificer-toolkit/rules-runtime/testing/plannedTimedCondition'
import { phantasmalKiller } from '@artificer-toolkit/source-data/srd/spells/phantasmal-killer.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import type { ClassFeature } from '../src/testing/srdCharacterSource.js'
import { actionRoom, biteWolf } from './actionRoomFixture.js'
import { closeTrackedSockets, ROOM_REPLY_WAIT } from './liveRoomFixture.js'

/**
 * RULES-9.T4a: a player whose Character fails a save, from the prompt to the undo, seen only through
 * what the room sends the player's own socket.
 */

const WOLF = testUuid(0x3f00)
const HERO = testUuid(0x3f01)
const HERO_CHARACTER = testUuid(0x3f02)
const EFFECT = testUuid(0x3f03)
const ironWill: ClassFeature = {
  id: testUuid(0x3f10),
  label: 'Iron Will',
  description: 'You can succeed on a save you failed.',
  availableAtLevel: 1,
  order: 1,
  attributes: ['LIMITED_USE'],
  charges: {
    id: testUuid(0x3f11),
    limitKind: 'FIXED_AMOUNT',
    scalingKind: 'NONE',
    resetKind: 'LONG_REST',
    amount: 2
  },
  grants: { modifiers: [failedSaveSuccessGrant(testUuid(0x3f12))] }
}
const wolf = biteWolf('SAVE', { damage: 5 })

afterEach(() => closeTrackedSockets())

/** A Wolf acts, and then the Character, which an effect asks for a Wisdom save at its turn end. */
const journeyRoom = () =>
  actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF, creature: wolf }),
      {
        ...characterActor({ id: HERO, characterId: HERO_CHARACTER }),
        disposition: 'FRIENDLY' as const,
        snapshot: { kind: 'CHARACTER' as const, id: HERO_CHARACTER, systemId: srdSystemRecord.id }
      }
    ],
    characterClassFeatures: [ironWill],
    playerControlledActorIds: [HERO],
    ownerFeatureId: creatureFeature(wolf, 'Bite').id,
    seed: async ({ effects, encounterId, occurredAt }) => {
      const { definition, lifecycle } = plannedTimedCondition({
        encounterId,
        sourceActorId: WOLF,
        holderActorId: HERO,
        spell: phantasmalKiller,
        lifetimeScope: 'ENCOUNTER'
      })
      await effects.create({
        id: EFFECT,
        owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: HERO },
        definition,
        lifecycle,
        occurredAt
      })
    }
  })
type Room = Awaited<ReturnType<typeof journeyRoom>>

const committed = (answer: { type: string }) =>
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

/** The player's table and Sheet, as their socket last received them. */
async function seat(room: Room) {
  const { messages, send, socket } = await room.room.asPlayer()
  socket.send(JSON.stringify({ type: 'SUBSCRIBE_ENCOUNTER_SESSION', timeline: false }))
  socket.send(JSON.stringify({ type: 'SUBSCRIBE_CHARACTER_SHEET', characterId: HERO_CHARACTER }))
  const sheet = () => {
    const last = messages
      .flatMap((each) => (each.type === 'CHARACTER_SHEET' ? [each.sheet] : []))
      .at(-1)
    const pool = last?.resources.items.find(({ label }) => label === ironWill.label)
    return last && { hitPoints: last.overview.currentHitPoints, used: pool?.used }
  }
  const session = async () => {
    const version = await room.version()
    return vi.waitFor(() => {
      const last = messages
        .flatMap((each) =>
          each.type === 'ENCOUNTER_SESSION' && each.session.held ? [each.session] : []
        )
        .at(-1)
      if (last?.version !== version)
        throw new Error('The player has not received this version yet.')
      return last
    }, ROOM_REPLY_WAIT)
  }
  /** What the table waits for the player to answer. */
  const pending = async () => {
    const { state } = await session()
    if (!state.pending) throw new Error('The player is asked nothing.')
    return state.pending
  }
  const answer = async (resolution: Record<string, unknown>) => {
    const { occurrenceId, occurrenceVersion } = await pending()
    const commandId = crypto.randomUUID()
    committed(
      await send(commandId, {
        scope: 'ENCOUNTER',
        command: {
          type: 'RESOLVE_RULE_OCCURRENCE',
          encounterId: room.room.encounterId,
          commandId,
          expectedVersion: (await session()).version,
          correlationId: null,
          occurrenceId,
          expectedOccurrenceVersion: occurrenceVersion,
          resolution
        }
      })
    )
  }
  return {
    answer,
    session,
    /** The Sheet once it shows `expected`. */
    shows: (expected: { hitPoints: number; used: number }) =>
      vi.waitFor(() => expect(sheet()).toEqual(expected), ROOM_REPLY_WAIT),
    hitPoints: () =>
      vi.waitFor(() => {
        const seen = sheet()
        if (!seen) throw new Error('The player has not received the Sheet.')
        return seen.hitPoints
      }, ROOM_REPLY_WAIT),
    /** Rolls a natural 1, and returns what the failed save offers. */
    fail: async () => {
      const save = await pending()
      if (save.kind !== 'D20_EVIDENCE') throw new Error(`Expected a save, got ${save.kind}.`)
      const { requestId, rollMode } = save.request
      await answer({ kind: 'ENTER_DICE', requestId, rawFaces: [1], rollMode })
      const offer = await pending()
      if (offer.kind !== 'FAILED_SAVE_CHOICE')
        throw new Error(`Expected the failed-save choice, got ${offer.kind}.`)
      return offer
    }
  }
}

it('lets a player answer an action’s and a turn’s failed save, and gives back the use an undo takes', async () => {
  const room = await journeyRoom()
  const player = await seat(room)
  const hitPoints = await player.hitPoints()
  const bite = async () => committed((await room.startAction(HERO, [])).answer)
  const offered = (saveAbility: string, remaining: number) => ({
    saveAbility,
    options: [{ label: 'Iron Will', remaining }]
  })

  await bite()
  const first = await player.fail()
  expect(first).toMatchObject(offered('DEXTERITY', 2))
  await player.answer({ kind: 'OPTION', optionId: first.options[0]!.optionId })
  await player.shows({ hitPoints, used: 1 })

  committed(
    await room.send({
      type: 'REVERT_LAST_ACTION',
      encounterId: room.room.encounterId,
      commandId: crypto.randomUUID(),
      expectedVersion: await room.version()
    })
  )
  await player.shows({ hitPoints, used: 0 })

  await bite()
  expect(await player.fail()).toMatchObject(offered('DEXTERITY', 2))
  await player.answer({ kind: 'DECLINE' })
  await player.shows({ hitPoints: hitPoints - 5, used: 0 })

  await room.advanceTurn()
  await room.advanceTurn()
  const last = await player.fail()
  expect(last).toMatchObject(offered('WISDOM', 2))
  await player.answer({ kind: 'OPTION', optionId: last.options[0]!.optionId })
  await player.shows({ hitPoints: hitPoints - 5, used: 1 })
  const { state } = await player.session()
  expect(state.pending).toBeNull()
  expect(state.encounter?.currentActorId).toBe(WOLF)
}, 60_000)
