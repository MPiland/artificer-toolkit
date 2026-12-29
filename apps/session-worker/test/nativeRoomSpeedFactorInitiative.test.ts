import { evictDurableObject, runInDurableObject } from 'cloudflare:test'
import { freezeEncounterCharacterActor } from '@artificer-toolkit/encounter-persistence/characterStates'
import { readRunActors, readRunState } from '@artificer-toolkit/encounter-persistence/documents'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { SRD, srdByLabel } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import { seededInitiativePolicySnapshot } from '@artificer-toolkit/rules-runtime/testing/initiativePolicySnapshot'
import { fireBolt } from '@artificer-toolkit/source-data/srd/spells/fire-bolt.js'
import { rayOfFrost } from '@artificer-toolkit/source-data/srd/spells/ray-of-frost.js'
import { SRD_DND5E_SPEED_FACTOR_INITIATIVE_POLICY_DEFINITION_ID } from '@artificer-toolkit/source-data/srd/initiativePolicies.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DurableCommandJournal } from '../src/durableCommandJournal.js'
import { RoomEncounterStore } from '../src/roomEncounterStore.js'
import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'

/**
 * ENCOUNTER-4.T1: the seeded DMG Speed Factor initiative variant through the public START command
 * of the real local room. Each actor declares its action, the declared modifiers order the round,
 * and the acting actor may take only the action it declared.
 */

/** Every die the room rolls shows this face (zero-based): each d20 a 19. */
const DIE = 18
const GOBLIN_ID = testUuid(0x4e10)
const WOLF_ID = testUuid(0x4e11)
const LOW_DEXTERITY_WOLF_ID = testUuid(0x4e0f)
const CASTER_ACTOR_ID = testUuid(0x4e13)
const CASTER_ID = testUuid(0x4e14)
const goblin = srdByLabel(SRD.creatures, 'Goblin')
const lowDexterityWolf = {
  ...plainWolf,
  abilityScores: { ...plainWolf.abilityScores, DEXTERITY: plainWolf.abilityScores.DEXTERITY - 1 }
}

afterEach(closeTrackedSockets)

type Room = Awaited<ReturnType<typeof speedFactorRoom>>
type Answer = Awaited<ReturnType<Room['send']>>

function speedFactorRoom(
  ownerFeatureId = creatureFeature(goblin, 'Scimitar').id,
  actors = [
    srdCreatureActor({ id: GOBLIN_ID, creature: goblin }),
    srdCreatureActor({ id: WOLF_ID, creature: plainWolf })
  ]
) {
  return actionRoom({
    actors,
    ownerFeatureId,
    status: 'PREPARED',
    initiativePolicy: seededInitiativePolicySnapshot(
      SRD_DND5E_SPEED_FACTOR_INITIATIVE_POLICY_DEFINITION_ID
    ),
    autoRoll: 'EVERYONE',
    fallbackRoll: DIE
  })
}

function pendingOf(answer: Answer) {
  expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
  return answer.type === 'COMMAND_COMMITTED' && answer.delta?.scope === 'ENCOUNTER'
    ? answer.delta.result.occurrence?.pending
    : undefined
}

type DeclarationOption = Extract<
  NonNullable<ReturnType<typeof pendingOf>>,
  { kind: 'INITIATIVE_DECLARATION' }
>['primaryOptions'][number]

/**
 * The GM starts the Run and answers each initiative prompt with the option `choose` picks for the
 * actor (an actor's first offered action by default). Returns the actors the room asked to declare.
 */
async function startDeclaring(
  room: Room,
  choose: (
    actorId: string,
    options: readonly DeclarationOption[]
  ) => DeclarationOption | undefined = (_actorId, options) => options[0]
) {
  return answerDeclarations(room, await sendTurn(room, 'START'), choose)
}

async function sendTurn(room: Room, type: 'START' | 'ADVANCE_TURN' | 'COMPLETE') {
  return room.send({
    type,
    encounterId: room.room.encounterId,
    commandId: crypto.randomUUID(),
    expectedVersion: await room.version()
  })
}

/** Answers every declaration and tie `answer` and its follow-ups ask for; returns the actors asked. */
async function answerDeclarations(
  room: Room,
  answer: Answer,
  choose: (
    actorId: string,
    options: readonly DeclarationOption[]
  ) => DeclarationOption | undefined = (_actorId, options) => options[0]
) {
  let pending = pendingOf(answer)
  const declared: string[] = []
  for (let prompt = 0; pending && prompt < 10; prompt += 1) {
    if (pending.kind === 'INITIATIVE_ORDER') {
      const [entityId] = pending.optionIds
      pending = pendingOf(
        await room.send({
          type: 'RESOLVE_RULE_OCCURRENCE',
          encounterId: room.room.encounterId,
          commandId: crypto.randomUUID(),
          expectedVersion: pending.encounterVersion,
          occurrenceId: pending.occurrenceId,
          expectedOccurrenceVersion: pending.occurrenceVersion,
          correlationId: null,
          resolution: { kind: 'INITIATIVE_ENTITY', requestId: pending.requestId, entityId }
        })
      )
      continue
    }
    if (pending.kind !== 'INITIATIVE_DECLARATION')
      throw new Error(`Unexpected initiative prompt ${pending.kind}.`)
    const actorId = pending.actorId
    const option = choose(actorId, pending.primaryOptions)
    if (!option) throw new Error('The room offers no action to declare.')
    declared.push(actorId)
    pending = pendingOf(
      await room.send({
        type: 'RESOLVE_RULE_OCCURRENCE',
        encounterId: room.room.encounterId,
        commandId: crypto.randomUUID(),
        expectedVersion: pending.encounterVersion,
        occurrenceId: pending.occurrenceId,
        expectedOccurrenceVersion: pending.occurrenceVersion,
        correlationId: null,
        resolution: {
          kind: 'INITIATIVE_DECLARATION',
          requestId: pending.requestId,
          primary: { kind: option.kind, optionId: option.optionId },
          bonus: null
        }
      })
    )
  }
  return declared
}

const startDeclaringScimitar = (room: Room) =>
  startDeclaring(room, (actorId, options) =>
    actorId === GOBLIN_ID ? options.find(({ label }) => label === 'Scimitar') : options[0]
  )

/** The current actor and each actor's settled initiative, as the room stores the Run. */
function readTurnOrder(room: Room, actorIds: readonly string[]) {
  return runInDurableObject(room.room.base.stub, (_instance, context) => {
    const store = new RoomEncounterStore(context.storage)
    const [run] = store.documents('encounterRuns')
    if (!run) throw new Error('The room holds no Run.')
    const scoreOf = (actorId: string): unknown => {
      const row = store
        .documents('encounterInitiativeParticipants')
        .find((participant) => participant.actorId === actorId)
      if (!row) throw new Error('The Run holds no such participant.')
      return row.initiativeScore
    }
    return {
      currentActorId: JSON.parse(run.stateJson).currentActorId,
      initiatives: Object.fromEntries(actorIds.map((id) => [id, scoreOf(id)]))
    }
  })
}

describe('the Speed Factor initiative variant (ENCOUNTER-4.T1)', () => {
  it('orders the round by the declared modifiers and holds the Goblin to its declared Scimitar', async () => {
    const room = await speedFactorRoom()

    expect(new Set(await startDeclaringScimitar(room))).toEqual(new Set([GOBLIN_ID, WOLF_ID]))

    // Both roll a 19 with a +2 Dexterity modifier; the Small Goblin's +2 size modifier puts it first.
    expect(await readTurnOrder(room, [GOBLIN_ID, WOLF_ID])).toEqual({
      currentActorId: GOBLIN_ID,
      initiatives: { [GOBLIN_ID]: 19 + 2 + 2, [WOLF_ID]: 19 + 2 }
    })

    const shortbow = room.featureActionId(
      srdCreatureActor({ id: GOBLIN_ID, creature: goblin }),
      creatureFeature(goblin, 'Shortbow').id
    )
    const refused = await room.startAction(WOLF_ID, [], room.sceneContext(1), null, shortbow)
    expect(refused.answer).toMatchObject({ type: 'COMMAND_REJECTED', reason: 'UNDECLARED_ACTION' })

    const declared = await room.startAction(WOLF_ID, [], room.sceneContext(1))
    expect(declared.answer.type, JSON.stringify(declared.answer)).toBe('COMMAND_COMMITTED')
  }, 120000)

  it('settles a tied score by the higher Dexterity score, whatever the actor identities', async () => {
    // Both Medium Wolves roll a 19 and declare the same action, and Dexterity 14 and 15 both give +2.
    // The lower-Dexterity Wolf holds the lower identity, so only the authored tie rule puts the other first.
    const room = await speedFactorRoom(creatureFeature(plainWolf, 'Bite').id, [
      srdCreatureActor({ id: LOW_DEXTERITY_WOLF_ID, creature: lowDexterityWolf }),
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf })
    ])

    await startDeclaringScimitar(room)

    expect(await readTurnOrder(room, [LOW_DEXTERITY_WOLF_ID, WOLF_ID])).toEqual({
      currentActorId: WOLF_ID,
      initiatives: { [LOW_DEXTERITY_WOLF_ID]: 19 + 2, [WOLF_ID]: 19 + 2 }
    })
  }, 120000)

  it('holds a spellcaster to the spell it declared and refuses another cast', async () => {
    const room = await actionRoom({
      actors: [
        characterActor({ id: CASTER_ACTOR_ID, characterId: CASTER_ID }),
        srdCreatureActor({ id: WOLF_ID, creature: plainWolf })
      ],
      characterSpellcasting: {
        spells: [fireBolt, rayOfFrost],
        prepared: [fireBolt.id, rayOfFrost.id]
      },
      status: 'PREPARED',
      initiativePolicy: seededInitiativePolicySnapshot(
        SRD_DND5E_SPEED_FACTOR_INITIATIVE_POLICY_DEFINITION_ID
      ),
      autoRoll: 'EVERYONE',
      fallbackRoll: DIE
    })

    await startDeclaring(room, (actorId, options) =>
      actorId === CASTER_ACTOR_ID
        ? options.find(({ label }) => label === rayOfFrost.label)
        : options[0]
    )
    for (
      let turn = 0;
      turn < 2 && (await readTurnOrder(room, [])).currentActorId !== CASTER_ACTOR_ID;
      turn += 1
    )
      await room.advanceTurn()

    const choices = (await room.actionChoices(CASTER_ACTOR_ID)).actions
    const choiceId = (label: string) => {
      const id = choices.find((action) => action.label === label)?.id
      if (!id) throw new Error(`The room offers the caster no ${label}.`)
      return id
    }
    const refused = await room.startAction(
      WOLF_ID,
      [],
      room.sceneContext(1),
      null,
      choiceId(fireBolt.label),
      CASTER_ACTOR_ID
    )
    expect(refused.answer).toMatchObject({ type: 'COMMAND_REJECTED', reason: 'UNDECLARED_ACTION' })

    const declared = await room.startAction(
      WOLF_ID,
      [],
      room.sceneContext(1),
      null,
      choiceId(rayOfFrost.label),
      CASTER_ACTOR_ID
    )
    expect(declared.answer.type, JSON.stringify(declared.answer)).toBe('COMMAND_COMMITTED')
  }, 120000)
})

describe('a Character whose player leaves the Campaign (D74, D81)', () => {
  const biteOf = (creature: typeof goblin) => creatureFeature(creature, 'Bite').id
  const partyRoom = () =>
    speedFactorRoom(biteOf(plainWolf), [
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf }),
      srdCreatureActor({ id: GOBLIN_ID, creature: goblin }),
      characterActor({ id: CASTER_ACTOR_ID, characterId: CASTER_ID })
    ])

  /** The decision the room waits on and whether the Character's actor is frozen. */
  const readTable = (room: Room) =>
    runInDurableObject(room.room.base.stub, async (_instance, context) => {
      const store = new RoomEncounterStore(context.storage)
      const actors = await readRunActors(
        { db: store.store },
        readRunState(store.documents('encounterRuns')[0]!)
      )
      const character = actors.find((actor) => actor.id === CASTER_ACTOR_ID)
      return {
        waiting: store
          .documents('encounterRuleOccurrences')
          .some((occurrence) => occurrence.state === 'PENDING'),
        frozen: character?.kind === 'CHARACTER' && character.frozenState !== null
      }
    })

  /** The room records the departure, waits on nothing and admits the GM again. */
  async function settleDeparture(room: Room) {
    await vi.waitFor(
      async () => expect(await readTable(room)).toEqual({ waiting: false, frozen: true }),
      { timeout: 20_000 }
    )
    await room.room.readmitGm()
  }

  /** Ends turns until the round is ordered again; returns every actor asked to declare. */
  async function playToNextRound(room: Room, turns: number) {
    const declared: string[] = []
    for (let turn = 0; turn < turns; turn += 1)
      declared.push(...(await answerDeclarations(room, await sendTurn(room, 'ADVANCE_TURN'))))
    return declared
  }

  it('drops a declaration the room already waits on and starts the round without the Character', async () => {
    const room = await partyRoom()
    expect(pendingOf(await sendTurn(room, 'START'))?.kind).toBe('INITIATIVE_DECLARATION')

    await room.room.leaveCampaign()
    await settleDeparture(room)

    expect(new Set(await startDeclaring(room))).toEqual(new Set([WOLF_ID, GOBLIN_ID]))
    expect((await readTurnOrder(room, [])).currentActorId).not.toBe(CASTER_ACTOR_ID)
  }, 120000)

  it('asks a departed Character for no declaration in the next round and skips its turn', async () => {
    const room = await partyRoom()
    expect(new Set(await startDeclaring(room))).toEqual(
      new Set([WOLF_ID, GOBLIN_ID, CASTER_ACTOR_ID])
    )

    await room.room.leaveCampaign()
    await vi.waitFor(async () => expect((await readTable(room)).frozen).toBe(true), {
      timeout: 20_000
    })
    await room.room.readmitGm()

    // Two rounds of the two remaining combatants, whoever held the turn at the departure.
    const declared = await playToNextRound(room, 4)
    expect(new Set(declared)).toEqual(new Set([WOLF_ID, GOBLIN_ID]))
    expect((await readTurnOrder(room, [])).currentActorId).not.toBe(CASTER_ACTOR_ID)
  }, 120000)

  /** The Wolf declares its Bite, gets the turn and bites the Goblin. */
  async function biteTheGoblin(room: Room) {
    const declared = await startDeclaring(room, (actorId, options) =>
      actorId === WOLF_ID ? options.find(({ label }) => label === 'Bite') : options[0]
    )
    expect(new Set(declared)).toEqual(new Set([WOLF_ID, GOBLIN_ID]))
    if ((await readTurnOrder(room, [])).currentActorId !== WOLF_ID)
      await answerDeclarations(room, await sendTurn(room, 'ADVANCE_TURN'))
    expect((await readTurnOrder(room, [])).currentActorId).toBe(WOLF_ID)

    const bite = await room.startAction(GOBLIN_ID, [], room.sceneContext(1))
    expect(bite.answer.type, JSON.stringify(bite.answer)).toBe('COMMAND_COMMITTED')
  }

  it('lets the others attack beside a departed Character', async () => {
    const room = await partyRoom()
    await room.room.leaveCampaign()
    await settleDeparture(room)

    await biteTheGoblin(room)
  }, 120000)

  it('completes the Encounter after a Character left', async () => {
    const room = await partyRoom()
    await startDeclaring(room)
    await room.room.leaveCampaign()
    await settleDeparture(room)

    const completed = await sendTurn(room, 'COMPLETE')
    expect(completed.type, JSON.stringify(completed)).toBe('COMMAND_COMMITTED')
  }, 120000)

  it('frees a table that froze the Character before and still waits on its round', async () => {
    const room = await partyRoom()
    expect(pendingOf(await sendTurn(room, 'START'))?.kind).toBe('INITIATIVE_DECLARATION')
    // The stored state of a Run whose Character left before a departure dropped the decision. The
    // player has since rejoined with the Character, whose actor stays frozen.
    await runInDurableObject(room.room.base.stub, async (_instance, context) => {
      const store = new RoomEncounterStore(context.storage)
      const journal = new DurableCommandJournal(context.storage)
      const head = journal.readCurrent()
      if (!head) throw new Error('The room holds no authority.')
      const actors = await readRunActors(
        { db: store.store },
        readRunState(store.documents('encounterRuns')[0]!)
      )
      const character = actors.find((actor) => actor.id === CASTER_ACTOR_ID)
      if (character?.kind !== 'CHARACTER') throw new Error('The Run holds no Character.')
      await store.transact(
        () =>
          freezeEncounterCharacterActor({ db: store.store }, character, {
            current: 1,
            maximum: 1,
            temporary: 0,
            conditions: [],
            consequences: [],
            deathSaves: { successes: 0, failures: 0, stable: false }
          }),
        (entry) => {
          journal.commitInTransaction({
            actorId: room.room.base.userId,
            authorityEpoch: head.authorityEpoch,
            commandId: crypto.randomUUID(),
            expectedSequence: head.sequence,
            expectedStateChecksum: head.stateChecksum,
            fingerprint: 'departure',
            nextStateChecksum: entry.chainChecksum,
            nextStateJson: head.stateJson,
            outboxPayloadJson: JSON.stringify({ sequence: entry.sequence }),
            receiptJson: JSON.stringify({ accepted: true })
          })
          return undefined
        }
      )
    })
    expect(await readTable(room)).toEqual({ waiting: true, frozen: true })
    await evictDurableObject(room.room.base.stub)

    await room.room.noticeCampaign()
    await settleDeparture(room)

    await biteTheGoblin(room)
  }, 120000)
})
