import { compileEffect } from '@artificer-toolkit/shared/compilers'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'

import { prepareNativeActionEffectsPlan } from '../encounterActionEffects.js'
import { compileCastChoicePlans } from '../encounterActionEntryPointCompiler.js'
import { dnd5eCharacterRuleActionSystemAdapter as adapter } from '../systems/dnd5e/effectActionCompiler.js'
import {
  ACTION_EFFECT_ID,
  characterActionDescriptor
} from '../testing/characterActionDescriptor.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import {
  creatureFeature,
  srdCondition,
  srdCreatureActor,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'
import {
  howlingWolf,
  WARDING_HOWL_LABEL,
  wardingHowlEffect,
  type WardingHowlBlock
} from '../testing/wardingHowl.js'
import { prepareCreatureAction, settleCreatureAction } from './encounterCreatureAction.js'
import { solePlan } from '../testing/solePlan.js'

/**
 * RULES-5.2: an ability with no attack or save applies several results at once. Its conditions and
 * grants of one result block are held by one timed effect, as a failed save's or a hit's are, and an
 * instant result (a heal) lands beside them. The Warding Howl is homebrew written from core options.
 */

const HOWLER_ID = testUuid(0xe700)
const TARGET_ID = testUuid(0xe701)
const OGRE = srdByLabel(SRD.creatures, 'Ogre')
const INVISIBLE = srdCondition('Invisible')
const BLINDED = srdCondition('Blinded')
const DEAFENED = srdCondition('Deafened')

const A_MINUTE = { durationKind: 'MINUTE', amount: 1 } as const
const INVISIBLE_AND_RESISTANT: WardingHowlBlock = {
  conditions: ['Invisible'],
  resistances: ['FIRE'],
  duration: A_MINUTE
}
const UNTIL_THE_HOWLERS_NEXT_TURN_ENDS = {
  duration: { durationKind: 'ROUND', amount: 1 },
  turnAnchor: { actor: 'SOURCE', boundary: 'END_OF_TURN' }
} as const

/** How long one effect lasts and what it holds. */
function heldBy({ definition }: { definition: ActiveRuleEffectRecord['definition'] }) {
  return {
    ticks: definition.recurrence.expiration,
    contributions: definition.stateContributions.map((contribution) =>
      contribution.kind === 'CONDITION_OWNERSHIP'
        ? contribution.conditionId
        : contribution.kind === 'MODIFIER_GRANT'
          ? `${contribution.modifiers.length} granted`
          : contribution.kind
    )
  }
}

/** The homebrew Wolf howls at itself or at the Ogre, and the room plans what the howl leaves. */
async function howl(blocks: readonly WardingHowlBlock[], target: 'SELF' | 'ANOTHER') {
  const wolf = howlingWolf(blocks, target)
  const actor = srdCreatureActor({ id: HOWLER_ID, creature: wolf })
  const prepared = await prepareCreatureAction({
    actor,
    target: target === 'SELF' ? actor : srdCreatureActor({ id: TARGET_ID, creature: OGRE }),
    featureId: creatureFeature(wolf, WARDING_HOWL_LABEL).id,
    overridable: true
  })
  const settled = await settleCreatureAction({ prepared, rolls: [] })
  const { recurringEffect, riderEffects } = prepareNativeActionEffectsPlan({
    prepared,
    execution: settled.execution,
    occurrenceId: testUuid(0xe702),
    commandId: testUuid(0xe703),
    activeEffectsByActorId: new Map()
  })
  return {
    applied: settled.execution.applications.map((application) =>
      application.kind === 'CONDITION_APPLY' ? application.conditionId : application.kind
    ),
    held: recurringEffect && heldBy(recurringEffect),
    riders: riderEffects.filter(Boolean).length,
    beside: riderEffects.flatMap((effect) => (effect ? [heldBy(effect)] : []))
  }
}

/** The Warding Howl as a Character's action: its graph and the plans it carries. */
function compileHowl(blocks: readonly WardingHowlBlock[], target: 'SELF' | 'ANOTHER' = 'SELF') {
  const action = {
    ...characterActionDescriptor(
      compileEffect({ ...wardingHowlEffect(blocks, target), id: ACTION_EFFECT_ID })
    ),
    conditionDefinitionIds: SRD_CONDITION_TYPES.map(({ id }) => id).sort()
  }
  return compileCastChoicePlans(adapter, action)
}

describe('a creature’s ability with no attack or save (RULES-5.2)', () => {
  it('makes its user invisible and resistant for 1 minute, held by one effect', async () => {
    expect(await howl([INVISIBLE_AND_RESISTANT], 'SELF')).toEqual({
      applied: [INVISIBLE],
      held: {
        ticks: { kind: 'TICKS', initialRemaining: 10, decrementStage: 'END_OF_TURN' },
        contributions: ['1 granted', INVISIBLE]
      },
      riders: 0,
      beside: []
    })
  })

  it('does the same to another creature', async () => {
    expect(await howl([INVISIBLE_AND_RESISTANT], 'ANOTHER')).toEqual(
      await howl([INVISIBLE_AND_RESISTANT], 'SELF')
    )
  })

  it('applies two conditions of one block and ends them together', async () => {
    const result = await howl(
      [{ conditions: ['Blinded', 'Deafened'], ...UNTIL_THE_HOWLERS_NEXT_TURN_ENDS }],
      'SELF'
    )
    expect(result).toEqual({
      applied: [BLINDED, DEAFENED],
      held: {
        // Howled on its own turn, so that turn's end is counted too: it ends with its next turn.
        ticks: { kind: 'TICKS', initialRemaining: 2, decrementStage: 'END_OF_TURN' },
        contributions: [BLINDED, DEAFENED]
      },
      riders: 0,
      beside: []
    })
  })

  it('holds several grants of one block as one grant', async () => {
    const result = await howl([{ resistances: ['FIRE', 'COLD'], duration: A_MINUTE }], 'ANOTHER')
    expect(result.applied).toEqual([])
    expect(result.held?.contributions).toEqual(['2 granted'])
    const beside = await howl(
      [{ conditions: ['Invisible'], resistances: ['FIRE', 'COLD'], duration: A_MINUTE }],
      'ANOTHER'
    )
    expect(beside.applied).toEqual([INVISIBLE])
    expect(beside.held?.contributions).toEqual(['2 granted', INVISIBLE])
  })

  it('heals at once and leaves a buff, in one block or in two', async () => {
    const oneBlock = await howl([{ heal: 5, resistances: ['FIRE'], duration: A_MINUTE }], 'ANOTHER')
    expect(oneBlock.applied).toEqual(['HEAL'])
    expect(oneBlock.held?.contributions).toEqual(['1 granted'])

    const twoBlocks = await howl([{ heal: 5 }, INVISIBLE_AND_RESISTANT], 'ANOTHER')
    expect(twoBlocks).toEqual({
      applied: ['HEAL', INVISIBLE],
      held: {
        ticks: { kind: 'TICKS', initialRemaining: 10, decrementStage: 'END_OF_TURN' },
        contributions: ['1 granted', INVISIBLE]
      },
      riders: 0,
      beside: []
    })
  })

  it('applies the conditions of a sequence block as it does a single block’s', async () => {
    expect(await howl([{ ...INVISIBLE_AND_RESISTANT, resultKind: 'SEQUENCE' }], 'SELF')).toEqual(
      await howl([INVISIBLE_AND_RESISTANT], 'SELF')
    )
  })
})

describe('a creature’s ability whose results end at different times (RULES-6.1)', () => {
  it('holds each result block in its own effect, with its own end', async () => {
    const result = await howl(
      [INVISIBLE_AND_RESISTANT, { conditions: ['Blinded'], ...UNTIL_THE_HOWLERS_NEXT_TURN_ENDS }],
      'SELF'
    )
    expect(result).toEqual({
      applied: [INVISIBLE, BLINDED],
      held: {
        ticks: { kind: 'TICKS', initialRemaining: 10, decrementStage: 'END_OF_TURN' },
        contributions: ['1 granted', INVISIBLE]
      },
      riders: 1,
      beside: [
        {
          ticks: { kind: 'TICKS', initialRemaining: 2, decrementStage: 'END_OF_TURN' },
          contributions: [BLINDED]
        }
      ]
    })
  })

  it('holds two grants that end at different times', async () => {
    const result = await howl(
      [
        { resistances: ['FIRE'], duration: A_MINUTE },
        { resistances: ['COLD'], duration: { durationKind: 'ROUND', amount: 1 } }
      ],
      'ANOTHER'
    )
    expect(result.applied).toEqual([])
    expect(result.held).toMatchObject({
      ticks: { initialRemaining: 10 },
      contributions: ['1 granted']
    })
    expect(result.beside).toMatchObject([
      { ticks: { initialRemaining: 1 }, contributions: ['1 granted'] }
    ])
  })
})
describe('a Character’s ability with no attack or save (RULES-5.2)', () => {
  it('compiles each condition as its own proposal and one plan that holds the block', () => {
    const { executionPlan, activeEffectPlans } = compileHowl([
      { conditions: ['Blinded', 'Deafened'], resistances: ['FIRE'], duration: A_MINUTE }
    ])

    if (executionPlan.kind !== 'SINGLE_GRAPH') throw new Error('The howl is one graph.')
    expect(executionPlan.published.definition.nodes.map(({ id }) => id)).toEqual([
      'outcome1-proposal-on_use',
      'outcome2-proposal-on_use'
    ])
    expect(solePlan(activeEffectPlans)).toMatchObject({
      frozenGraphNodeId: 'condition-duration',
      recurrenceStage: 'END_OF_TURN',
      initialRemaining: 10,
      conditionContributions: [{ conditionId: BLINDED }, { conditionId: DEAFENED }],
      modifierGrantContribution: { countedByTurnEffects: true }
    })
  })

  it('compiles an instant heal beside the block its plan holds', () => {
    const { executionPlan, activeEffectPlans } = compileHowl(
      [{ heal: 5 }, INVISIBLE_AND_RESISTANT],
      'ANOTHER'
    )

    if (executionPlan.kind !== 'SINGLE_GRAPH') throw new Error('The howl is one graph.')
    expect(executionPlan.published.definition.nodes.map(({ id }) => id)).toEqual([
      'heal',
      'proposal-on_use'
    ])
    expect(solePlan(activeEffectPlans)).toMatchObject({
      conditionContributions: [{ conditionId: INVISIBLE }],
      modifierGrantContribution: { countedByTurnEffects: true }
    })
  })

  it('compiles lasting results that end at different times as one plan each', () => {
    const { activeEffectPlans } = compileHowl([
      INVISIBLE_AND_RESISTANT,
      { conditions: ['Blinded'], ...UNTIL_THE_HOWLERS_NEXT_TURN_ENDS }
    ])
    expect(activeEffectPlans).toHaveLength(2)
    expect(activeEffectPlans).toMatchObject([
      { initialRemaining: 10, conditionContributions: [{ conditionId: INVISIBLE }] },
      { initialRemaining: 1, conditionContributions: [{ conditionId: BLINDED }] }
    ])

    const grants = compileHowl([
      { resistances: ['FIRE'], duration: A_MINUTE },
      { resistances: ['COLD'], duration: { durationKind: 'ROUND', amount: 1 } }
    ])
    expect(grants.activeEffectPlans).toHaveLength(2)
    expect(grants.activeEffectPlans.map((plan) => plan.initialRemaining)).toEqual([10, 1])
  })
  it('refuses a grant beside conditions counted on another creature’s turns, naming why', () => {
    expect(() =>
      compileHowl([
        { conditions: ['Blinded'], resistances: ['FIRE'], ...UNTIL_THE_HOWLERS_NEXT_TURN_ENDS }
      ])
    ).toThrow(
      'D&D conditions and grants of one result block need one effect that holds them all until they end.'
    )
  })

  it('compiles conditions of several result blocks, each held by its own plan', () => {
    const { executionPlan, activeEffectPlans } = compileHowl([
      { conditions: ['Blinded', 'Deafened'], duration: A_MINUTE },
      { conditions: ['Invisible'], duration: { durationKind: 'ROUND', amount: 1 } }
    ])
    if (executionPlan.kind !== 'SINGLE_GRAPH') throw new Error('The howl is one graph.')
    expect(activeEffectPlans).toHaveLength(2)
    expect(activeEffectPlans).toMatchObject([
      {
        initialRemaining: 10,
        conditionContributions: [{ conditionId: BLINDED }, { conditionId: DEAFENED }]
      },
      { initialRemaining: 1, conditionContributions: [{ conditionId: INVISIBLE }] }
    ])
  })

  it('refuses one condition held by two lasting effects of one use, naming why', () => {
    expect(() =>
      compileHowl([
        { conditions: ['Blinded'], duration: A_MINUTE },
        { conditions: ['Blinded'], duration: { durationKind: 'ROUND', amount: 1 } }
      ])
    ).toThrow(
      'Two lasting effects of one outcome cannot hold the same condition: put it in one result block.'
    )
  })
})
