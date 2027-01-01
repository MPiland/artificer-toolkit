import { isPrintedAsDefenses } from '@artificer-toolkit/shared/core'
import { readSpatialEffect } from '@artificer-toolkit/encounter-persistence/spatialEffectStore'
import {
  characterActor,
  creatureFeature,
  srdCreatureActor
} from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdEncounter'
import { SRD, srdByLabel } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import {
  carryingFireShield,
  placedFireShieldZone,
  shields
} from '@artificer-toolkit/rules-runtime/testing/fireShieldZoneFixture'
import { storedRuleExecutionResultDtoSchema } from '@artificer-toolkit/schema/shared/ruleExecutionResults'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import { plannedModifierGrant } from '@artificer-toolkit/rules-runtime/testing/modifierGrantFixture'
import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { deathWard } from '@artificer-toolkit/source-data/srd/spells/death-ward.js'
import { fireShield } from '@artificer-toolkit/source-data/srd/spells/fire-shield.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { testUuid } from '../src/testing/liveCaptureFixture.js'
import { plainWolf, reactionWolf } from '../src/testing/movementPlannerFixture.js'
import { actionRoom } from './actionRoomFixture.js'
import { closeTrackedSockets } from './liveRoomFixture.js'
import { movementRoom } from './movementRoomFixture.js'
import {
  choiceOptionIdOf,
  hitPointsOf,
  readZones,
  revertLastAction
} from './placedZoneRoomReads.js'
import { parseReceiptExecution, readActorHitPoints, readRoomHistory } from './roomHistoryReads.js'

/**
 * SPELLS-20 T6d2a/T6d2b (D153): a melee hit on a creature holding a retaliating zone burns the
 * attacker, through the public RESOLVE_ACTION command and the movement reaction response of the real
 * local room. The zones come from real SRD content: the Balor's Fire Aura and Fire Shield.
 */

/** Every die the room rolls shows this face (zero-based): each d20 a 19, each d6 a 1, each d8 a 3. */
const DIE = 18
const D6 = (DIE % 6) + 1
const D8 = (DIE % 8) + 1

const BALOR_ID = testUuid(0x2250)
const WOLF_ID = testUuid(0x2251)
const CASTER_ACTOR_ID = testUuid(0x2252)
const CASTER_ID = testUuid(0x2253)
const GOBLIN_ID = testUuid(0x2254)
const REACTOR_ID = testUuid(0x2255)
const REMORHAZ_ID = testUuid(0x2256)
const SHIELD_SEED = 0x2260

const balor = srdByLabel(SRD.creatures, 'Balor')
const remorhaz = srdByLabel(SRD.creatures, 'Remorhaz')
const goblin = srdByLabel(SRD.creatures, 'Goblin')

afterEach(() => {
  closeTrackedSockets()
  vi.restoreAllMocks()
})

type Room = Awaited<ReturnType<typeof actionRoom>>

/** The settled action receipt of `commandId`'s retaliation evidence, parsed by the shared contract. */
async function retaliationOf(room: Room, commandId: string) {
  const { receipts } = await readRoomHistory(room.room.base.stub)
  const receipt = receipts.find(
    (candidate) => candidate.commandId === commandId && candidate.commandType === 'RESOLVE_ACTION'
  )
  if (!receipt) throw new Error('The attack left no receipt.')
  const execution = parseReceiptExecution(receipt)
  if (
    execution.status !== 'COMPLETE' ||
    (execution.applicationOutputs.kind !== 'ENCOUNTER_ACTOR_MECHANICS_BATCH' &&
      execution.applicationOutputs.kind !== 'CHARACTER_MECHANICS_BATCH')
  )
    throw new Error('Expected a settled attack.')
  return execution.applicationOutputs.meleeRetaliation
}

/** A Run begun with the Wolf ahead of `holder` in turn order, the Wolf's bite prepared. */
async function wolfAndHolderRoom(holderId: string, holder: typeof balor) {
  const room = await actionRoom({
    actors: [
      srdCreatureActor({ id: WOLF_ID, creature: plainWolf }),
      srdCreatureActor({ id: holderId, creature: holder })
    ],
    ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
    status: 'PREPARED',
    autoRoll: 'EVERYONE',
    fallbackRoll: DIE
  })
  const start = await room.send({
    type: 'START',
    encounterId: room.room.encounterId,
    commandId: crypto.randomUUID(),
    expectedVersion: await room.version()
  })
  expect(start.type, JSON.stringify(start)).toBe('COMMAND_COMMITTED')
  // A holder of the Wolf's Dexterity ties its initiative, and the GM settles the tie with the Wolf first.
  const tie =
    start.type === 'COMMAND_COMMITTED' && start.delta?.scope === 'ENCOUNTER'
      ? start.delta.result.occurrence?.pending
      : undefined
  if (tie?.kind === 'INITIATIVE_ORDER')
    await room.commit({
      type: 'RESOLVE_RULE_OCCURRENCE',
      encounterId: room.room.encounterId,
      commandId: crypto.randomUUID(),
      expectedVersion: tie.encounterVersion,
      occurrenceId: tie.occurrenceId,
      expectedOccurrenceVersion: tie.occurrenceVersion,
      correlationId: null,
      resolution: { kind: 'INITIATIVE_ENTITY', requestId: tie.requestId, entityId: WOLF_ID }
    })
  return room
}

describe('the SRD Balor’s Fire Aura answers a melee hit (SPELLS-20 T6d2a, D153)', () => {
  it('burns the Wolf that bites the Balor for 3d6 fire', async () => {
    const room = await wolfAndHolderRoom(BALOR_ID, balor)
    const [aura] = (await readZones(room)).map(readSpatialEffect)
    const wolfBefore = (await hitPointsOf(room, WOLF_ID)) ?? 0

    const { command, answer } = await room.startAction(BALOR_ID, [], room.sceneContext(1))
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

    expect(await retaliationOf(room, command.commandId)).toMatchObject({
      executions: [
        {
          ordinal: 0,
          candidate: {
            candidate: { effectId: aura!.id, sourceActorId: BALOR_ID, targetActorId: WOLF_ID }
          },
          applications: [expect.objectContaining({ kind: 'DAMAGE', appliedAmount: 3 * D6 })]
        }
      ]
    })
    expect(await hitPointsOf(room, WOLF_ID)).toBe(wolfBefore - 3 * D6)
  })
})

describe('the SRD Remorhaz’s zone-less Heated Body answers a melee hit (SPELLS-33 T4k2)', () => {
  it('burns the Wolf that bites the Remorhaz for 3d6 fire, with no authored zone', async () => {
    const room = await wolfAndHolderRoom(REMORHAZ_ID, remorhaz)
    const [trait] = (await readZones(room)).map(readSpatialEffect)
    expect(trait).toMatchObject({ placement: { label: 'Heated Body', retaliatesMeleeHits: true } })
    const wolfBefore = (await hitPointsOf(room, WOLF_ID)) ?? 0

    const { command, answer } = await room.startAction(REMORHAZ_ID, [], room.sceneContext(1))
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

    expect(await retaliationOf(room, command.commandId)).toMatchObject({
      executions: [
        {
          ordinal: 0,
          candidate: {
            candidate: { effectId: trait!.id, sourceActorId: REMORHAZ_ID, targetActorId: WOLF_ID }
          },
          applications: [expect.objectContaining({ kind: 'DAMAGE', appliedAmount: 3 * D6 })]
        }
      ]
    })
    expect(await hitPointsOf(room, WOLF_ID)).toBe(wolfBefore - 3 * D6)
  })
})

describe('a Character’s Fire Shield answers a melee hit (SPELLS-20 T6d2a, D153)', () => {
  const casterActor = {
    ...characterActor({ id: CASTER_ACTOR_ID, characterId: CASTER_ID }),
    snapshot: { kind: 'CHARACTER' as const, id: CASTER_ID, systemId: srdSystemRecord.id }
  }

  /** The Character casts the warm shield, then (unless `endTurn` is false) the Goblin beside it takes its turn. */
  async function shieldedRoom(endTurn = true, attacker = goblin) {
    const room = await actionRoom({
      actors: [casterActor, srdCreatureActor({ id: GOBLIN_ID, creature: attacker })],
      characterSpellcasting: { spells: [fireShield], prepared: [fireShield.id] },
      characterAction: (action) => action.label === 'Fire Shield (4th level)',
      autoRoll: 'EVERYONE',
      fallbackRoll: DIE
    })
    const { answer } = await room.startCasterCenteredAreaAction([], 'GM', {
      choiceOptionId: choiceOptionIdOf(fireShield, 'Warm shield')
    })
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
    if (endTurn) await room.advanceTurn()
    return room
  }

  /** The Goblin's attack with its feature `label` at the caster, from the Goblin's token. */
  async function goblinAttacks(room: Room, label: string, attacker = goblin) {
    const [casterToken, goblinToken] = room.room.scene.tokens
    if (!casterToken || !goblinToken) throw new Error('The Scene holds no tokens.')
    const goblinActor = srdCreatureActor({ id: GOBLIN_ID, creature: attacker })
    return room.startAction(
      CASTER_ACTOR_ID,
      [],
      {
        sceneId: room.room.scene.id,
        expectedSceneVersion: room.room.scene.version,
        sourceTokenId: goblinToken.id,
        targetTokenId: casterToken.id
      },
      null,
      room.featureActionId(goblinActor, creatureFeature(attacker, label).id),
      GOBLIN_ID
    )
  }

  it('grants its caster the shield’s resistance for as long as the shield lasts, undone with the cast', async () => {
    const room = await shieldedRoom(false)
    const [shield, ...others] = (await readZones(room)).map(readSpatialEffect)
    expect(others).toEqual([])
    expect(shield).toMatchObject({
      definition: { origin: { kind: 'ENCOUNTER', sourceActorId: CASTER_ACTOR_ID } },
      placement: { anchorKind: 'TOKEN', retaliatesMeleeHits: true }
    })
    const grant = shields(carryingFireShield())[0]!.zone.sourceGrant
    const { characterEffects } = await readRoomHistory(room.room.base.stub)
    expect(
      characterEffects.map((effect) => ({
        modifiers: JSON.parse(effect.definitionJson).stateContributions.find(
          (contribution: { kind: string }) => contribution.kind === 'MODIFIER_GRANT'
        )?.modifiers,
        remainingTicks: effect.lifecycle.remainingTicks
      }))
    ).toEqual([
      {
        modifiers: grant?.modifierGrantContribution?.modifiers,
        // Cast on the caster's own turn, the duration counts one more turn end (as every grant does).
        remainingTicks: (grant?.initialRemaining ?? 0) + 1
      }
    ])

    await revertLastAction(room)
    expect(await readZones(room)).toEqual([])
    expect((await readRoomHistory(room.room.base.stub)).characterEffects).toEqual([])
  })

  it('burns the Goblin that hits the caster with its Scimitar for 2d8 fire', async () => {
    const room = await shieldedRoom()
    const [shield] = (await readZones(room)).map(readSpatialEffect)
    const goblinBefore = (await hitPointsOf(room, GOBLIN_ID)) ?? 0

    const { command, answer } = await goblinAttacks(room, 'Scimitar')
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

    expect(await retaliationOf(room, command.commandId)).toMatchObject({
      executions: [
        {
          candidate: {
            candidate: {
              effectId: shield!.id,
              sourceActorId: CASTER_ACTOR_ID,
              targetActorId: GOBLIN_ID
            }
          },
          applications: [expect.objectContaining({ kind: 'DAMAGE', appliedAmount: 2 * D8 })]
        }
      ]
    })
    expect(await hitPointsOf(room, GOBLIN_ID)).toBe(goblinBefore - 2 * D8)

    await revertLastAction(room)
    expect(await hitPointsOf(room, GOBLIN_ID)).toBe(goblinBefore)
  })

  describe('an attacker with a passive damage trigger (SPELLS-33.T6e3b)', () => {
    const golem = srdByLabel(SRD.creatures, 'Flesh Golem')
    const goblinEffects = async (room: Room) =>
      (await readRoomHistory(room.room.base.stub)).activeEffects.filter(
        ({ targetActorId }) => targetActorId === GOBLIN_ID
      )

    it('gives the burnt attacker its grant, and an undo takes it back', async () => {
      const room = await shieldedRoom(true, golem)

      const { answer } = await goblinAttacks(room, 'Slam', golem)
      expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')
      expect(await goblinEffects(room)).toHaveLength(1)

      await revertLastAction(room)
      expect(await goblinEffects(room)).toEqual([])
    })

    it('gives back the grant a repeated burn replaced when that burn is undone', async () => {
      const room = await shieldedRoom(true, golem)
      const first = await goblinAttacks(room, 'Slam', golem)
      expect(first.answer.type, JSON.stringify(first.answer)).toBe('COMMAND_COMMITTED')
      const [original] = await goblinEffects(room)
      // The Golem's next turn keeps the first grant until it ends, so a second burn replaces it.
      await room.advanceTurn()
      await room.advanceTurn()
      const second = await goblinAttacks(room, 'Slam', golem)
      expect(second.answer.type, JSON.stringify(second.answer)).toBe('COMMAND_COMMITTED')
      expect((await goblinEffects(room)).map(({ id }) => id)).not.toContain(original!.id)

      await revertLastAction(room)
      expect((await goblinEffects(room)).map(({ id }) => id)).toEqual([original!.id])
    })
  })

  it('leaves the Goblin that hits the caster with its Shortbow unburned', async () => {
    const room = await shieldedRoom()
    const goblinBefore = await hitPointsOf(room, GOBLIN_ID)

    const { command, answer } = await goblinAttacks(room, 'Shortbow')
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

    expect(await retaliationOf(room, command.commandId)).toBeUndefined()
    expect(await hitPointsOf(room, GOBLIN_ID)).toBe(goblinBefore)
  })
})

describe('a warm Fire Shield answers an opportunity attack’s melee hit (SPELLS-20 T6d2b, D153)', () => {
  it('burns the reacting Wolf that bites the shielded mover for 2d8 fire', async () => {
    const room = await movementRoom({
      actors: [
        srdCreatureActor({ id: REACTOR_ID, creature: reactionWolf, disposition: 'FRIENDLY' }),
        srdCreatureActor({ id: WOLF_ID, creature: plainWolf })
      ],
      moverActorId: WOLF_ID,
      positions: { [REACTOR_ID]: { x: 50, y: 150 }, [WOLF_ID]: { x: 150, y: 150 } },
      autoRoll: 'GAME_MASTER',
      fallbackRoll: DIE,
      seed: async ({ spatial, encounterId, tokenIdOf }) => {
        const { id, maintainedEffectStateId, definition, lifecycle, placement, spatialState } =
          placedFireShieldZone({
            seed: SHIELD_SEED,
            sourceActorId: WOLF_ID,
            sourceTokenId: tokenIdOf(WOLF_ID),
            encounterId
          })
        await spatial.create({
          id,
          maintainedEffectStateId,
          definition,
          lifecycle,
          placement,
          spatialState
        })
      }
    })
    const before = await readRoomHistory(room.base.stub)

    const moved = await room.move([
      { x: 150, y: 150 },
      { x: 450, y: 150 }
    ])
    expect(moved.type, JSON.stringify(moved)).toBe('COMMAND_COMMITTED')
    const used = await room.useReaction()
    expect(used.answer.type, JSON.stringify(used.answer)).toBe('COMMAND_COMMITTED')

    // Restated (QUALITY-18.T2b3): the bite settles as the reactor's own action (D219), so the
    // shield's answer is in that action's receipt, where it was in a reaction execution of the
    // move's terminal.
    const receipt = (await room.receipts()).find((entry) => entry.commandId === used.childCommandId)
    if (!receipt) throw new Error('The reaction left no receipt.')
    const result = storedRuleExecutionResultDtoSchema.parse(receipt.result)
    if (
      result.status !== 'COMPLETE' ||
      result.applicationOutputs.kind !== 'ENCOUNTER_ACTOR_MECHANICS_BATCH'
    )
      throw new Error('Expected a Creature movement reaction.')
    expect(result.applicationOutputs.meleeRetaliation).toMatchObject({
      executions: [
        {
          candidate: {
            candidate: {
              effectId: testUuid(SHIELD_SEED),
              sourceActorId: WOLF_ID,
              targetActorId: REACTOR_ID
            }
          },
          applications: [expect.objectContaining({ kind: 'DAMAGE', appliedAmount: 2 * D8 })]
        }
      ]
    })
    const after = await readRoomHistory(room.base.stub)
    expect(readActorHitPoints(after, REACTOR_ID)).toBe(
      readActorHitPoints(before, REACTOR_ID) - 2 * D8
    )
    expect(readActorHitPoints(after, WOLF_ID)).toBeLessThan(readActorHitPoints(before, WOLF_ID))
  })
})

/** A Wolf with the SRD Ancient Red Dragon's immunity to fire. */
const fireImmuneWolf: CreatureAuthored = {
  ...plainWolf,
  id: testUuid(0x2257),
  features: [
    ...plainWolf.features,
    ...srdByLabel(SRD.creatures, 'Ancient Red Dragon').features.filter(isPrintedAsDefenses)
  ]
}
const OGRE_ID = testUuid(0x2258)
const ogre = srdByLabel(SRD.creatures, 'Ogre')

/** The `attacker` Wolf's bite against an Ogre that holds a warm Fire Shield. */
async function wolfBitesShieldedOgre(attacker: ReturnType<typeof srdCreatureActor>) {
  return actionRoom({
    actors: [attacker, srdCreatureActor({ id: OGRE_ID, creature: ogre })],
    ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
    autoRoll: 'EVERYONE',
    fallbackRoll: DIE,
    seed: async ({ spatial, encounterId, tokenIdOf }) => {
      const { id, maintainedEffectStateId, definition, lifecycle, placement, spatialState } =
        placedFireShieldZone({
          seed: SHIELD_SEED,
          sourceActorId: OGRE_ID,
          sourceTokenId: tokenIdOf(OGRE_ID),
          encounterId
        })
      await spatial.create({
        id,
        maintainedEffectStateId,
        definition,
        lifecycle,
        placement,
        spatialState
      })
    }
  })
}

describe('a warm Fire Shield’s burn the attacker takes none of (QUALITY-14.T2e2f2, D132, D220)', () => {
  it('commits the fire-immune Wolf’s bite, which leaves it unharmed and owes it no save', async () => {
    const room = await wolfBitesShieldedOgre(
      srdCreatureActor({ id: WOLF_ID, creature: fireImmuneWolf })
    )
    const wolfBefore = await hitPointsOf(room, WOLF_ID)

    const { command, answer } = await room.startAction(OGRE_ID, [], room.sceneContext(1))
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

    expect(await retaliationOf(room, command.commandId)).toMatchObject({
      executions: [
        {
          candidate: { candidate: { sourceActorId: OGRE_ID, targetActorId: WOLF_ID } },
          applications: [expect.objectContaining({ kind: 'DAMAGE', resolvedAmount: 0 })]
        }
      ]
    })
    expect(await hitPointsOf(room, WOLF_ID)).toBe(wolfBefore)
  })
})
describe('a warm Fire Shield’s burn a Death Ward holds off the attacker’s hit points (QUALITY-14.T2e2f2, D132, D220)', () => {
  it('commits the warded Wolf’s bite, which keeps it at 1 hit point and spends the ward', async () => {
    const [deathWardEffect] = spellEffectsAsCast(deathWard)
    if (!deathWardEffect) throw new Error('The SRD Death Ward has no effect.')
    const wardId = testUuid(0x2259)
    const room = await actionRoom({
      actors: [
        srdCreatureActor({ id: WOLF_ID, creature: plainWolf, currentHitPoints: 1 }),
        srdCreatureActor({ id: OGRE_ID, creature: ogre })
      ],
      ownerFeatureId: creatureFeature(plainWolf, 'Bite').id,
      autoRoll: 'EVERYONE',
      fallbackRoll: DIE,
      seed: async ({ spatial, effects, encounterId, tokenIdOf, occurredAt }) => {
        const { id, maintainedEffectStateId, definition, lifecycle, placement, spatialState } =
          placedFireShieldZone({
            seed: SHIELD_SEED,
            sourceActorId: OGRE_ID,
            sourceTokenId: tokenIdOf(OGRE_ID),
            encounterId
          })
        await spatial.create({
          id,
          maintainedEffectStateId,
          definition,
          lifecycle,
          placement,
          spatialState
        })
        const ward = plannedModifierGrant({
          encounterId,
          sourceActorId: WOLF_ID,
          holderActorId: WOLF_ID,
          lifecycle: {},
          effect: deathWardEffect,
          sourceLabel: deathWard.label
        })
        await effects.create({
          id: wardId,
          owner: { kind: 'ENCOUNTER_ACTOR', encounterId, targetActorId: WOLF_ID },
          definition: ward.definition,
          lifecycle: { ...ward.lifecycle, remainingUses: 1 },
          occurredAt
        })
      }
    })

    const { command, answer } = await room.startAction(OGRE_ID, [], room.sceneContext(1))
    expect(answer.type, JSON.stringify(answer)).toBe('COMMAND_COMMITTED')

    expect(await retaliationOf(room, command.commandId)).toMatchObject({
      executions: [
        {
          candidate: { candidate: { sourceActorId: OGRE_ID, targetActorId: WOLF_ID } },
          applications: [expect.objectContaining({ kind: 'DAMAGE', resolvedAmount: 2 * D8 })]
        }
      ]
    })
    expect(await hitPointsOf(room, WOLF_ID)).toBe(1)
    const { activeEffects } = await readRoomHistory(room.room.base.stub)
    expect(activeEffects.map(({ id }) => id)).not.toContain(wardId)
  })
})
