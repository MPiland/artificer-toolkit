import type { AutomationModeDto } from '@artificer-toolkit/schema/api/campaignSettings'
import type { CharacterRestPreviewRequestDto } from '@artificer-toolkit/schema/api/characterSheetCommands'
import { turnCoordinatorRootDtoSchema } from '@artificer-toolkit/schema/shared/ruleExecutionTurnPending'
import { toCharacterResourceOwnerKey } from '@artificer-toolkit/shared/character'
import { hellishRebuke } from '@artificer-toolkit/source-data/srd/spells/hellish-rebuke.js'
import { describe, expect, it, vi } from 'vitest'

import { prepareEncounterTurnRecharge } from '../encounterTurnRecharge.js'
import { refreshIncomingTurnActors } from '../encounterTurnLegendaryAction.js'
import {
  fixtureSheetPools,
  prepareFixtureSheet,
  previewFixtureRest,
  readyFighterFixture
} from '../testing/characterContextFixtures.js'
import {
  characterActor,
  createSrdRulesRuntime,
  srdCreatureActor,
  srdDefinitions,
  srdEncounterState
} from '../testing/dnd5eSrdEncounter.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'

/**
 * RULES-9.T9 (D245): the two turn resets an author can pick on a limited use work for a Character
 * in an Encounter as they do for a Creature. The pool is the Character's own, read as its Sheet
 * holds it; the same recharge candidate and start-of-turn reset stages plan it.
 */

const ACTOR_ID = '00000000-0000-4000-8000-00000000b001'
const WOLF_ID = '00000000-0000-4000-8000-00000000b002'
const OCCURRENCE_ID = '00000000-0000-4000-8000-00000000b003'
const wolf = srdByLabel(SRD.creatures, 'Wolf')
const ankheg = srdByLabel(SRD.creatures, 'Ankheg')

type TurnReset = NonNullable<Parameters<typeof readyFighterFixture>[0]>['resourceReset']

type Fixture = Pick<Parameters<typeof prepareFixtureSheet>[0], 'character' | 'documents'>

/**
 * The fixture Fighter, whose class pool of two uses comes back under `reset`, with `used` spent.
 * Passing an earlier `fixture` reads the same Character again, as after a change on its Sheet, and
 * `ownerKind` picks another of its pools than the first.
 */
async function fighter(
  reset: TurnReset,
  used: number,
  fixture: Fixture = readyFighterFixture({ resourceReset: reset }),
  ownerKind?: 'COMPANION_FEATURE' | 'SPELL_SOURCE'
) {
  const { documents } = fixture
  const fresh = await prepareFixtureSheet({ character: fixture.character, documents })
  const resource = fresh.sheet.resources.items.find(
    ({ owner }) => !ownerKind || owner.kind === ownerKind
  )
  if (!resource) throw new Error('The Fighter must show the pool.')
  const prepared = await prepareFixtureSheet({
    character: fixture.character,
    documents,
    resourceUsage: used > 0 ? [{ owner: toCharacterResourceOwnerKey(resource.owner), used }] : []
  })
  const pool = prepared.ruleEvaluation.output.resources.find(({ poolId }) => poolId === resource.id)
  const shown = prepared.sheet.resources.items.find(({ id }) => id === resource.id)
  if (!pool || !shown) throw new Error('The Fighter must hold the pool.')
  return {
    fixture,
    prepared,
    pool,
    shown,
    actor: characterActor({ id: ACTOR_ID, characterId: fixture.character.id })
  }
}

function root(currentActorId: string) {
  return turnCoordinatorRootDtoSchema.parse({
    rootCommandId: '00000000-0000-4000-8000-00000000b010',
    commandFingerprint: 'b'.repeat(64),
    commandType: 'ADVANCE_TURN',
    initiatorUserId: '00000000-0000-4000-8000-00000000b011',
    requestedByUserId: '00000000-0000-4000-8000-00000000b011',
    correlationId: null,
    expectedEncounterVersion: 7,
    proposedTerminalTransition: { status: 'ACTIVE', round: 2, currentActorId }
  })
}

async function recharge(
  subject: Awaited<ReturnType<typeof fighter>>,
  input: {
    autoRoll: boolean
    rollD6: () => number
    automationMode?: AutomationModeDto
    currentActorId?: string
    pending?: Parameters<typeof prepareEncounterTurnRecharge>[0]['pending']
    rawDie?: number
  }
) {
  const actors = [subject.actor, srdCreatureActor({ id: WOLF_ID, creature: wolf })]
  return prepareEncounterTurnRecharge({
    state: srdEncounterState({
      actors,
      currentActorId: WOLF_ID,
      ...(input.automationMode ? { automationMode: input.automationMode } : {})
    }),
    root: root(input.currentActorId ?? ACTOR_ID),
    occurrenceId: OCCURRENCE_ID,
    actors,
    autoRoll: input.autoRoll,
    definitions: srdDefinitions,
    readCharacterPools: async () => fixtureSheetPools(subject.prepared),
    createRuntime: async () => createSrdRulesRuntime(),
    rollD6: input.rollD6,
    ...(input.pending ? { pending: input.pending } : {}),
    ...(input.rawDie === undefined ? {} : { rawDie: input.rawDie })
  })
}

async function refresh(
  subject: Awaited<ReturnType<typeof fighter>>,
  input: {
    automationMode?: AutomationModeDto
    currentActorId?: string
    /** The turn root an earlier refresh left, when the turn resumes. */
    staged?: ReturnType<typeof root>
  } = {}
) {
  const actors = [subject.actor, srdCreatureActor({ id: WOLF_ID, creature: wolf })]
  return refreshIncomingTurnActors({
    state: srdEncounterState({
      actors,
      currentActorId: WOLF_ID,
      ...(input.automationMode ? { automationMode: input.automationMode } : {})
    }),
    root: input.staged ?? root(input.currentActorId ?? ACTOR_ID),
    actors,
    definitions: srdDefinitions,
    readCharacterPools: async () => fixtureSheetPools(subject.prepared)
  })
}

const longRest = {
  restKind: 'LONG',
  expectedVersion: 1,
  selectedHitDice: [],
  resetMaximumHitPointModifier: false,
  healingMode: 'AUTOMATIC',
  manualHealingAccepted: false,
  selectedCompanionInstanceIds: [],
  requestRoll: false
} satisfies CharacterRestPreviewRequestDto

describe('a Character’s uses that recharge on a roll', () => {
  const reset = { resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 } as const

  it('carries the reset and its roll on the Character’s pool', async () => {
    const { pool } = await fighter(reset, 1)
    expect(pool).toMatchObject({ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5, rawUsed: 1 })
  })

  it('rolls at the start of the Character’s turn and plans the pool restored on the roll or higher', async () => {
    const subject = await fighter(reset, 2)
    for (const [die, recharged] of [
      [4, false],
      [5, true]
    ] as const) {
      const rollD6 = vi.fn(() => die)
      const result = await recharge(subject, { autoRoll: true, rollD6 })
      if (result.kind !== 'COMPLETE' || !result.plan) throw new Error('Expected a completed plan.')
      expect(rollD6).toHaveBeenCalledTimes(1)
      expect(result.plan.executions).toMatchObject([
        {
          ordinal: 0,
          candidate: {
            actorId: ACTOR_ID,
            poolId: subject.pool.poolId,
            chargeId: subject.pool.chargeId,
            label: 'Short Resource',
            beforeUsed: 2,
            maximum: 2,
            policy: { minimumRoll: 5 }
          },
          recharged,
          beforeUsed: 2,
          afterUsed: recharged ? 0 : 2,
          rawDie: die
        }
      ])
      // The pool is the Character's, so the Encounter actor is left as it was for the commit to write.
      expect(result.actors).toEqual([subject.actor, expect.objectContaining({ id: WOLF_ID })])
    }
  })

  it('asks the Character’s roller for the d6 when they roll their own dice', async () => {
    const subject = await fighter(reset, 1)
    const rollD6 = vi.fn(() => 6)
    const pending = await recharge(subject, { autoRoll: false, rollD6 })
    if (pending.kind !== 'PENDING') throw new Error('A prompting roller must be asked for the d6.')
    expect(pending.snapshot.applicationContext).toMatchObject({
      kind: 'ENCOUNTER_TURN_RECHARGE',
      currentCandidate: { actorId: ACTOR_ID, poolId: subject.pool.poolId }
    })
    const settled = await recharge(subject, {
      autoRoll: false,
      rollD6,
      pending: pending.snapshot,
      rawDie: 5
    })
    expect(rollD6).not.toHaveBeenCalled()
    if (settled.kind !== 'COMPLETE' || !settled.plan) throw new Error('Expected a completed plan.')
    expect(settled.plan.executions).toMatchObject([{ recharged: true, afterUsed: 0, rawDie: 5 }])
  })

  it('names each roll after the pool it is for', async () => {
    const fixture = readyFighterFixture({ resourceReset: reset, resourceLabel: 'Stone Skin' })
    const result = await recharge(await fighter(reset, 1, fixture), {
      autoRoll: true,
      rollD6: () => 1
    })
    if (result.kind !== 'COMPLETE' || !result.plan) throw new Error('Expected a completed plan.')
    expect(result.plan.executions[0]?.candidate).toMatchObject({ label: 'Stone Skin' })
  })

  it.each([
    ['restored it by hand', 0],
    ['spent more of it', 2]
  ] as const)(
    'settles the roll it asked for after the player %s on the Sheet',
    async (_change, usedNow) => {
      const asked = await fighter(reset, 1)
      const pending = await recharge(asked, { autoRoll: false, rollD6: () => 1 })
      if (pending.kind !== 'PENDING') throw new Error('A prompting roller must be asked.')
      const changed = await fighter(reset, usedNow, asked.fixture)
      const settled = await recharge(changed, {
        autoRoll: false,
        rollD6: () => 1,
        pending: pending.snapshot,
        rawDie: 6
      })
      if (settled.kind !== 'COMPLETE' || !settled.plan)
        throw new Error('The answered roll must complete the plan.')
      // The plan is the one the roll was offered for; the commit restores from the current value.
      expect(settled.plan.executions).toMatchObject([
        { candidate: { poolId: asked.pool.poolId, beforeUsed: 1 }, recharged: true, rawDie: 6 }
      ])
    }
  )

  it('rolls nothing for an unspent pool, at another actor’s turn, or in a Manual Encounter', async () => {
    const spent = await fighter(reset, 1)
    for (const [subject, input] of [
      [await fighter(reset, 0), {}],
      [spent, { currentActorId: WOLF_ID }],
      [spent, { automationMode: 'MANUAL' as const }]
    ] as const) {
      const rollD6 = vi.fn(() => 6)
      const result = await recharge(subject, { ...input, autoRoll: true, rollD6 })
      expect(result).toMatchObject({ kind: 'COMPLETE', plan: null })
      expect(rollD6).not.toHaveBeenCalled()
    }
  })
})

describe('a Character’s uses that come back at the start of its turn', () => {
  const reset = { resetKind: 'TURN_START' } as const

  it('stages the spent pool full when the Character’s turn starts', async () => {
    const subject = await fighter(reset, 2)
    const { root: staged } = await refresh(subject)
    expect(staged.stagedTurnStartChargeResets).toEqual([
      {
        ordinal: 0,
        actorId: ACTOR_ID,
        poolId: subject.pool.poolId,
        chargeId: subject.pool.chargeId,
        beforeUsed: 2,
        afterUsed: 0
      }
    ])
  })

  it('keeps the staged reset when the Sheet changes before the turn resumes', async () => {
    const spent = await fighter(reset, 2)
    const { root: staged } = await refresh(spent)
    for (const usedNow of [0, 1]) {
      const resumed = await refresh(await fighter(reset, usedNow, spent.fixture), { staged })
      expect(resumed.root.stagedTurnStartChargeResets).toEqual(staged.stagedTurnStartChargeResets)
    }
  })

  it('stages nothing for an unspent pool, at another actor’s turn, or in a Manual Encounter', async () => {
    const spent = await fighter(reset, 1)
    for (const [subject, input] of [
      [await fighter(reset, 0), {}],
      [spent, { currentActorId: WOLF_ID }],
      [spent, { automationMode: 'MANUAL' as const }]
    ] as const) {
      const { root: staged } = await refresh(subject, input)
      expect(staged.stagedTurnStartChargeResets ?? []).toEqual([])
    }
  })

  it('never offers the pool a recharge roll', async () => {
    const rollD6 = vi.fn(() => 6)
    const result = await recharge(await fighter(reset, 1), { autoRoll: true, rollD6 })
    expect(result).toMatchObject({ kind: 'COMPLETE', plan: null })
    expect(rollD6).not.toHaveBeenCalled()
  })
})

describe('turn resets on a Character’s companion and spell pools', () => {
  it('rolls for a companion’s recharging feature at the start of the Character’s turn', async () => {
    const base = readyFighterFixture()
    const subject = await fighter(
      undefined,
      1,
      {
        documents: { ...base.documents, CREATURE: [ankheg] },
        character: {
          ...base.character,
          state: {
            ...base.character.state,
            creatures: [
              {
                id: '00000000-0000-4000-8000-00000000b020',
                creatureId: ankheg.id,
                relationshipKind: 'COMPANION',
                originKind: 'WORLD',
                isActive: true,
                currentHitPoints: 39,
                hitDice: [{ die: 10, total: 6, used: 0 }]
              }
            ]
          }
        }
      },
      'COMPANION_FEATURE'
    )
    expect(subject.pool).toMatchObject({
      ownerKind: 'COMPANION_FEATURE',
      resetKind: 'RECHARGE_ROLL',
      rechargeMinimumRoll: 6
    })
    const result = await recharge(subject, { autoRoll: true, rollD6: () => 6 })
    if (result.kind !== 'COMPLETE' || !result.plan) throw new Error('Expected a completed plan.')
    expect(result.plan.executions).toMatchObject([
      {
        candidate: { poolId: subject.pool.poolId, label: subject.shown.label, beforeUsed: 1 },
        recharged: true,
        afterUsed: 0
      }
    ])
  })

  it('stages a spell’s limited use that comes back at the start of the Character’s turn', async () => {
    const base = readyFighterFixture()
    const [race] = base.documents.RACE
    const subject = await fighter(
      undefined,
      1,
      {
        character: base.character,
        documents: {
          ...base.documents,
          SPELL: [hellishRebuke],
          RACE: [
            {
              ...race,
              features: [
                {
                  id: '00000000-0000-4000-8000-00000000b021',
                  label: 'Rebuke',
                  description: 'Casts hellish rebuke once each turn.',
                  availableAtLevel: 1,
                  order: 0,
                  grants: {
                    spells: [
                      {
                        id: '00000000-0000-4000-8000-00000000b022',
                        grantKind: 'SPELL_GRANT',
                        selectionKind: 'GRANTED',
                        scalingKind: 'NONE',
                        authoringModeKind: 'SELECTED',
                        spellIds: [hellishRebuke.id],
                        attributes: ['LIMITED_USE'],
                        castingAbility: 'CHARISMA',
                        charges: {
                          id: '00000000-0000-4000-8000-00000000b023',
                          limitKind: 'FIXED_AMOUNT',
                          scalingKind: 'NONE',
                          resetKind: 'TURN_START',
                          amount: 1
                        },
                        order: 0
                      }
                    ]
                  }
                }
              ]
            }
          ]
        }
      },
      'SPELL_SOURCE'
    )
    const { root: staged } = await refresh(subject)
    expect(staged.stagedTurnStartChargeResets).toEqual([
      {
        ordinal: 0,
        actorId: ACTOR_ID,
        poolId: subject.pool.poolId,
        chargeId: '00000000-0000-4000-8000-00000000b023',
        beforeUsed: 1,
        afterUsed: 0
      }
    ])
  })
})

describe('turn resets on the Sheet', () => {
  it.each([
    [{ resetKind: 'RECHARGE_ROLL', rechargeMinimumRoll: 5 }],
    [{ resetKind: 'TURN_START' }]
  ] as const)(
    'leaves a %o pool spent through a long rest, to be restored by hand',
    async (reset) => {
      const { prepared, shown } = await fighter(reset, 1)
      // Outside an Encounter nothing restores the pool but the player.
      expect(shown).toMatchObject({ used: 1, recoveries: [{ trigger: 'MANUAL' }] })
      const preview = await previewFixtureRest(prepared, longRest)
      expect(preview.automaticRecoveries.resources).toEqual([])
      // The Sheet shows the restored uses once the pool's usage is cleared.
      expect((await fighter(reset, 0)).shown).toMatchObject({ used: 0 })
    }
  )
})
