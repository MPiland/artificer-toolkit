import { compileEffect } from '@artificer-toolkit/shared/compilers'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { prepareNativeActionEffectsPlan } from '../encounterActionEffects.js'
import { buildCompiledActionCompilerSource } from '../encounterActionEntryPointCompiler.js'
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
  dreadMace,
  dreadWolf,
  FRIGHTENED_FOR_A_MINUTE,
  type DreadStrikeBlock
} from '../testing/dreadStrike.js'
import { prepareCreatureAction, settleCreatureAction } from './encounterCreatureAction.js'

/**
 * RULES-5.1: a hit deals its damage and leaves conditions and grants for a set time, held by the
 * same timed plan a failed save's are. The Dread Strike is homebrew written from core options.
 */

const ATTACKER_ID = testUuid(0xd700)
const TARGET_ID = testUuid(0xd701)
const OGRE = srdByLabel(SRD.creatures, 'Ogre')
const FRIGHTENED = srdCondition('Frightened')
const POISONED = srdCondition('Poisoned')

/** 0-based d20 faces against the Ogre's AC 11 at +4. */
const HIT = 14
const MISS = 0
const CRIT = 19

const NO_REACTIONS_UNTIL_ITS_TURN: DreadStrikeBlock = {
  grants: ['NO_REACTIONS'],
  duration: { durationKind: 'ROUND', amount: 1 },
  turnAnchor: { actor: 'TARGET', boundary: 'START_OF_TURN' }
}

/** The homebrew Wolf bites the Ogre, and the room plans what the bite leaves on it. */
async function bite(blocks: readonly DreadStrikeBlock[], attackFace: number) {
  const wolf = dreadWolf(blocks)
  const prepared = await prepareCreatureAction({
    actor: srdCreatureActor({ id: ATTACKER_ID, creature: wolf }),
    target: srdCreatureActor({ id: TARGET_ID, creature: OGRE }),
    featureId: creatureFeature(wolf, 'Bite').id,
    overridable: true
  })
  const settled = await settleCreatureAction({ prepared, rolls: [attackFace] })
  const { recurringEffect, riderEffects } = prepareNativeActionEffectsPlan({
    prepared,
    execution: settled.execution,
    occurrenceId: testUuid(0xd702),
    commandId: testUuid(0xd703),
    activeEffectsByActorId: new Map()
  })
  return {
    applied: settled.execution.applications.map((application) =>
      application.kind === 'CONDITION_APPLY' ? application.conditionId : application.kind
    ),
    held: recurringEffect && {
      ticks: recurringEffect.definition.recurrence.expiration,
      contributions: recurringEffect.definition.stateContributions.map((contribution) =>
        contribution.kind === 'CONDITION_OWNERSHIP' ? contribution.conditionId : contribution.kind
      )
    },
    riders: riderEffects.filter(Boolean).length
  }
}

/** The Dread Mace's attack as a Character's action: its two-phase plan and the plans its hit carries. */
function compileMace(blocks: readonly DreadStrikeBlock[]) {
  const [effect] = dreadMace(blocks).effects ?? []
  if (!effect) throw new Error('The Dread Mace has no effect.')
  const action = {
    ...characterActionDescriptor(compileEffect({ ...effect, id: ACTION_EFFECT_ID })),
    conditionDefinitionIds: SRD_CONDITION_TYPES.map(({ id }) => id).sort()
  }
  const executionPlan = adapter.compileExecutionPlan?.({
    action,
    compilerSource: buildCompiledActionCompilerSource(action)
  })
  if (executionPlan?.kind !== 'TEST_OUTCOME') throw new Error('The mace is not a TEST/OUTCOME.')
  return {
    executionPlan,
    plans: adapter.activeEffectPlans?.({ action, published: executionPlan.test.published }) ?? []
  }
}

describe('a creature’s hit that leaves lasting results (RULES-5.1)', () => {
  it('deals its damage and frightens for 1 minute', async () => {
    expect(await bite([FRIGHTENED_FOR_A_MINUTE], HIT)).toEqual({
      applied: ['DAMAGE', FRIGHTENED],
      held: {
        ticks: { kind: 'TICKS', initialRemaining: 10, decrementStage: 'END_OF_TURN' },
        contributions: [FRIGHTENED]
      },
      riders: 0
    })
  })

  it('leaves nothing on a miss', async () => {
    expect(await bite([FRIGHTENED_FOR_A_MINUTE], MISS)).toEqual({
      applied: [],
      held: null,
      riders: 0
    })
    const withGrant = [{ ...FRIGHTENED_FOR_A_MINUTE, grants: ['NO_REACTIONS'] as const }]
    expect(await bite(withGrant, MISS)).toEqual({ applied: [], held: null, riders: 0 })
  })

  it('holds a critical hit’s conditions as a hit’s', async () => {
    expect((await bite([FRIGHTENED_FOR_A_MINUTE], CRIT)).held?.contributions).toEqual([FRIGHTENED])
  })

  it('holds several conditions of one block in one effect that ends them together', async () => {
    const result = await bite(
      [{ ...FRIGHTENED_FOR_A_MINUTE, conditions: ['Frightened', 'Poisoned'] }],
      HIT
    )
    expect(result.applied).toEqual(['DAMAGE', FRIGHTENED, POISONED])
    expect(result.held?.contributions).toEqual([FRIGHTENED, POISONED])
    expect(result.riders).toBe(0)
  })

  it('holds a grant beside the condition, and several grants as one', async () => {
    const one = await bite([{ ...FRIGHTENED_FOR_A_MINUTE, grants: ['NO_REACTIONS'] }], HIT)
    expect(one.held?.contributions).toEqual(['MODIFIER_GRANT', FRIGHTENED])
    const two = await bite(
      [{ ...FRIGHTENED_FOR_A_MINUTE, grants: ['NO_REACTIONS', 'ATTACKED_WITH_ADVANTAGE'] }],
      HIT
    )
    expect(two.held?.contributions).toEqual(['MODIFIER_GRANT', FRIGHTENED])
    expect(two.held?.ticks).toEqual(one.held?.ticks)
  })

  it('holds a grant that lasts until the target’s next turn, alone or with another', async () => {
    const one = await bite([NO_REACTIONS_UNTIL_ITS_TURN], HIT)
    expect(one).toEqual({
      applied: ['DAMAGE'],
      held: {
        ticks: { kind: 'TICKS', initialRemaining: 1, decrementStage: 'START_OF_TURN' },
        contributions: ['MODIFIER_GRANT']
      },
      riders: 0
    })
    const two = await bite(
      [{ ...NO_REACTIONS_UNTIL_ITS_TURN, grants: ['NO_REACTIONS', 'ATTACKED_WITH_ADVANTAGE'] }],
      HIT
    )
    expect(two.held).toEqual(one.held)
    expect((await bite([NO_REACTIONS_UNTIL_ITS_TURN], MISS)).held).toBeNull()
  })
})

describe('a Character’s hit that leaves lasting results (RULES-5.1)', () => {
  it('compiles the damage and the condition as the hit’s outcomes and one plan that times the condition', () => {
    const { executionPlan, plans } = compileMace([FRIGHTENED_FOR_A_MINUTE])

    expect(executionPlan.outcomes.map(({ pathCode }) => pathCode)).toEqual(['ON_CRIT', 'ON_HIT'])
    expect(plans).toMatchObject([
      {
        frozenGraphNodeId: 'condition-duration',
        recurrenceStage: 'END_OF_TURN',
        initialRemaining: 10,
        conditionContributions: [{ conditionId: FRIGHTENED }]
      }
    ])
  })

  it('gates a plan that holds a grant on the hit', () => {
    const { plans } = compileMace([{ ...FRIGHTENED_FOR_A_MINUTE, grants: ['NO_REACTIONS'] }])

    expect(plans).toMatchObject([
      {
        conditionContributions: [{ conditionId: FRIGHTENED }],
        modifierGrantContribution: { countedByTurnEffects: true },
        resultGate: { paths: ['ON_HIT', 'ON_CRIT'] }
      }
    ])
  })

  it('refuses lasting results of one hit that end at different times, naming why', () => {
    expect(() => compileMace([FRIGHTENED_FOR_A_MINUTE, NO_REACTIONS_UNTIL_ITS_TURN])).toThrow(
      'D&D attack results that last must share one result block, so they end together.'
    )
    expect(() =>
      compileMace([
        NO_REACTIONS_UNTIL_ITS_TURN,
        { ...NO_REACTIONS_UNTIL_ITS_TURN, pathCode: 'ON_CRIT' }
      ])
    ).toThrow('D&D attack results that last must share one result block, so they end together.')
  })
})
