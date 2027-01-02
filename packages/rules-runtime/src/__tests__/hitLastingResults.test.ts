import { MAX_ACTION_LASTING_EFFECTS } from '@artificer-toolkit/schema/shared/activeRuleEffectLifecycle'
import { compileEffect } from '@artificer-toolkit/shared/compilers'
import { SRD_CONDITION_TYPES } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { prepareNativeActionEffectsPlan } from '../encounterActionEffects.js'
import { CharacterRuleActionUnsupportedCompilationError } from '../characterRuleActionSystemAdapter.js'
import {
  buildCompiledActionCompilerSource,
  compileCastChoicePlans
} from '../encounterActionEntryPointCompiler.js'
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
  DREAD_GAZE_LABEL,
  dreadGazeEffect,
  dreadGazeWolf,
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
  const { applied, held, riders } = await biteLeaves(blocks, attackFace)
  return { applied, held, riders }
}

/** The same bite, with every effect it leaves. */
function biteLeaves(blocks: readonly DreadStrikeBlock[], attackFace: number) {
  return wolfActs(dreadWolf(blocks), 'Bite', attackFace)
}

/** The homebrew Wolf turns its Dread Gaze on the Ogre, whose Wisdom save rolls `saveFace` against DC 15. */
function gazeLeaves(blocks: readonly DreadStrikeBlock[], saveFace: number) {
  return wolfActs(dreadGazeWolf(blocks), DREAD_GAZE_LABEL, saveFace)
}

async function wolfActs(
  wolf: ReturnType<typeof dreadWolf>,
  featureLabel: string,
  face: number,
  target = srdCreatureActor({ id: TARGET_ID, creature: OGRE })
) {
  const prepared = await prepareCreatureAction({
    actor: srdCreatureActor({ id: ATTACKER_ID, creature: wolf }),
    target,
    featureId: creatureFeature(wolf, featureLabel).id,
    overridable: true
  })
  const settled = await settleCreatureAction({ prepared, rolls: [face] })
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
    riders: riderEffects.filter(Boolean).length,
    /** Every effect the action leaves: whose turns count it, how long, and what it holds. */
    effects: [recurringEffect, ...riderEffects].flatMap((effect) =>
      effect
        ? [
            {
              anchor: effect.definition.recurrence.anchor,
              ticks: effect.definition.recurrence.expiration,
              contributions: effect.definition.stateContributions.map((contribution) =>
                contribution.kind === 'CONDITION_OWNERSHIP'
                  ? contribution.conditionId
                  : contribution.kind
              )
            }
          ]
        : []
    )
  }
}

/** The Dread Mace's attack as a Character's action: its two-phase plan and the plans its hit carries. */
function compileMace(blocks: readonly DreadStrikeBlock[]) {
  const [effect] = dreadMace(blocks).effects ?? []
  if (!effect) throw new Error('The Dread Mace has no effect.')
  return compileTest(effect)
}

/** The Dread Gaze as a Character's action: its two-phase plan and the plans its failed save carries. */
function compileGaze(blocks: readonly DreadStrikeBlock[]) {
  return compileTest(dreadGazeEffect(blocks))
}

function compileTest(effect: Parameters<typeof compileEffect>[0]) {
  const action = {
    ...characterActionDescriptor(compileEffect({ ...effect, id: ACTION_EFFECT_ID })),
    conditionDefinitionIds: SRD_CONDITION_TYPES.map(({ id }) => id).sort()
  }
  const executionPlan = adapter.compileExecutionPlan?.({
    action,
    compilerSource: buildCompiledActionCompilerSource(action)
  })
  if (executionPlan?.kind !== 'TEST_OUTCOME') throw new Error('The action is not a TEST/OUTCOME.')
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
})

const A_MINUTE_HELD = {
  anchor: 'HOLDER',
  ticks: { kind: 'TICKS', initialRemaining: 10, decrementStage: 'END_OF_TURN' },
  contributions: [FRIGHTENED]
}
const A_ROUND_WITHOUT_REACTIONS = {
  anchor: 'HOLDER',
  ticks: { kind: 'TICKS', initialRemaining: 1, decrementStage: 'START_OF_TURN' },
  contributions: ['MODIFIER_GRANT']
}
const FAILED = 0
const SAVED = 19
const POISONED_FOR_A_ROUND: DreadStrikeBlock = {
  conditions: ['Poisoned'],
  duration: { durationKind: 'ROUND', amount: 1 }
}
/** Frightened and without reactions, both until the start of the target's next turn. */
const SHAKEN_UNTIL_ITS_TURN: DreadStrikeBlock = {
  ...NO_REACTIONS_UNTIL_ITS_TURN,
  conditions: ['Frightened']
}
const SHAKEN_UNTIL_THE_WOLFS_TURN_ENDS: DreadStrikeBlock = {
  ...SHAKEN_UNTIL_ITS_TURN,
  turnAnchor: { actor: 'SOURCE', boundary: 'END_OF_TURN' }
}

describe('a creature’s hit or failed save whose results end at different times (RULES-6.1)', () => {
  it('holds each result block of a hit in its own effect, with its own end', async () => {
    const result = await biteLeaves([FRIGHTENED_FOR_A_MINUTE, NO_REACTIONS_UNTIL_ITS_TURN], HIT)
    expect(result.applied).toEqual(['DAMAGE', FRIGHTENED])
    expect(result.effects).toHaveLength(2)
    expect(result.effects).toEqual(
      expect.arrayContaining([A_MINUTE_HELD, A_ROUND_WITHOUT_REACTIONS])
    )
  })

  it('holds two conditions of a hit that end at different times', async () => {
    const result = await biteLeaves([FRIGHTENED_FOR_A_MINUTE, POISONED_FOR_A_ROUND], HIT)
    expect(result.applied).toEqual(['DAMAGE', FRIGHTENED, POISONED])
    expect(result.effects).toHaveLength(2)
    expect(result.effects).toEqual(
      expect.arrayContaining([
        A_MINUTE_HELD,
        {
          ...A_MINUTE_HELD,
          ticks: { ...A_MINUTE_HELD.ticks, initialRemaining: 1 },
          contributions: [POISONED]
        }
      ])
    )
  })

  it('leaves none of them on a miss', async () => {
    const result = await biteLeaves([FRIGHTENED_FOR_A_MINUTE, NO_REACTIONS_UNTIL_ITS_TURN], MISS)
    expect(result).toMatchObject({ applied: [], effects: [] })
  })

  it('adds a critical hit’s own lasting result to the hit’s', async () => {
    const blocks = [
      NO_REACTIONS_UNTIL_ITS_TURN,
      {
        grants: ['ATTACKED_WITH_ADVANTAGE'],
        duration: { durationKind: 'MINUTE', amount: 1 },
        pathCode: 'ON_CRIT'
      }
    ] satisfies DreadStrikeBlock[]
    expect((await biteLeaves(blocks, HIT)).effects).toEqual([A_ROUND_WITHOUT_REACTIONS])
    const crit = await biteLeaves(blocks, CRIT)
    expect(crit.effects).toHaveLength(2)
    expect(crit.effects).toEqual(
      expect.arrayContaining([
        A_ROUND_WITHOUT_REACTIONS,
        { ...A_MINUTE_HELD, contributions: ['MODIFIER_GRANT'] }
      ])
    )
  })

  it('holds each result block of a failed save in its own effect, and none on a success', async () => {
    const failed = await gazeLeaves([FRIGHTENED_FOR_A_MINUTE, NO_REACTIONS_UNTIL_ITS_TURN], FAILED)
    expect(failed.applied).toEqual(['DAMAGE', FRIGHTENED])
    expect(failed.effects).toHaveLength(2)
    expect(failed.effects).toEqual(
      expect.arrayContaining([A_MINUTE_HELD, A_ROUND_WITHOUT_REACTIONS])
    )
    const saved = await gazeLeaves([FRIGHTENED_FOR_A_MINUTE, NO_REACTIONS_UNTIL_ITS_TURN], SAVED)
    expect(saved).toMatchObject({ applied: [], effects: [] })
  })

  it('ends a condition and a grant of one block at the one turn boundary the block names', async () => {
    const untilItsTurn = {
      ...A_ROUND_WITHOUT_REACTIONS,
      contributions: ['MODIFIER_GRANT', FRIGHTENED]
    }
    expect((await biteLeaves([SHAKEN_UNTIL_ITS_TURN], HIT)).effects).toEqual([untilItsTurn])
    expect((await gazeLeaves([SHAKEN_UNTIL_ITS_TURN], FAILED)).effects).toEqual([untilItsTurn])
    // Counted on the Wolf's turns: the turn it acts in is counted too, so it ends with its next.
    const untilTheWolfsTurnEnds = {
      anchor: 'SOURCE',
      ticks: { kind: 'TICKS', initialRemaining: 2, decrementStage: 'END_OF_TURN' },
      contributions: ['MODIFIER_GRANT', FRIGHTENED]
    }
    expect((await biteLeaves([SHAKEN_UNTIL_THE_WOLFS_TURN_ENDS], HIT)).effects).toEqual([
      untilTheWolfsTurnEnds
    ])
    expect((await gazeLeaves([SHAKEN_UNTIL_THE_WOLFS_TURN_ENDS], FAILED)).effects).toEqual([
      untilTheWolfsTurnEnds
    ])
  })
})

describe('a hit’s or failed save’s result that only some targets take (RULES-7, RULES-11.1)', () => {
  type TargetCheck =
    | { predicateCode: 'CREATURE_TYPE'; authoringModeKind: 'SELECTED'; creatureTypeIds: string[] }
    | { predicateCode: 'CREATURE_SIZE'; authoringModeKind: 'SELECTED'; sizes: string[] }
    | { predicateCode: 'TARGET_BELOW_MAXIMUM_HIT_POINTS' }
    | { predicateCode: 'CREATURE_CONDITION'; authoringModeKind: 'SELECTED'; conditionIds: string[] }

  /**
   * The Wolf whose hit or failed save deals its damage to anyone, and frightens for 1 minute only a
   * creature that meets `check`: the fright is a second path of that kind with the restriction.
   */
  function selective(
    wolf: ReturnType<typeof dreadWolf>,
    label: string,
    pathCode: 'ON_HIT' | 'ON_SAVE_FAIL',
    check: TargetCheck,
    damages: boolean
  ) {
    return {
      ...wolf,
      features: wolf.features?.map((feature) => ({
        ...feature,
        ...(feature.label === label && {
          effects: feature.effects?.map((effect) => ({
            ...effect,
            paths: effect.paths?.flatMap((path) => {
              if (path.pathCode !== pathCode || path.selectionKind !== 'FIXED') return [path]
              const [damage, ...fright] = path.results ?? []
              if (!damage) throw new Error(`${label} deals no damage.`)
              return [
                ...(damages ? [{ ...path, results: [damage] }] : []),
                {
                  ...path,
                  id: testUuid(0xd7a0),
                  order: 9,
                  results: fright,
                  restrictions: {
                    id: testUuid(0xd7a1),
                    groups: [
                      {
                        id: testUuid(0xd7a2),
                        order: 0,
                        contexts: [
                          {
                            id: testUuid(0xd7a3),
                            order: 0,
                            subject: 'CREATURE' as const,
                            conditions: [
                              {
                                id: testUuid(0xd7a4),
                                order: 0,
                                kind: 'PREDICATE' as const,
                                constraint: 'INCLUDE' as const,
                                ...check
                              }
                            ]
                          }
                        ]
                      }
                    ]
                  }
                }
              ]
            })
          }))
        })
      }))
    }
  }
  const selectiveGaze = (check: TargetCheck, damages = true) =>
    selective(
      dreadGazeWolf([FRIGHTENED_FOR_A_MINUTE]),
      DREAD_GAZE_LABEL,
      'ON_SAVE_FAIL',
      check,
      damages
    )
  const bitesAt = (check: TargetCheck, conditionIds: readonly string[]) =>
    wolfActs(
      selective(dreadWolf([FRIGHTENED_FOR_A_MINUTE]), 'Bite', 'ON_HIT', check, true),
      'Bite',
      HIT,
      srdCreatureActor({ id: TARGET_ID, creature: OGRE, conditionIds })
    )
  const gazesAt = (
    check: TargetCheck,
    target: Parameters<typeof srdCreatureActor>[0]['creature'],
    saveFace = FAILED,
    currentHitPoints?: number
  ) =>
    wolfActs(
      selectiveGaze(check),
      DREAD_GAZE_LABEL,
      saveFace,
      srdCreatureActor({ id: TARGET_ID, creature: target, currentHitPoints })
    )
  const BOAR = srdByLabel(SRD.creatures, 'Boar')
  const FRIGHTENED_TOO = { applied: ['DAMAGE', FRIGHTENED], effects: [A_MINUTE_HELD] }
  const DAMAGE_ONLY = { applied: ['DAMAGE'], effects: [] }

  it('frightens only a creature of the type it names, and damages either', async () => {
    const giants = {
      predicateCode: 'CREATURE_TYPE' as const,
      authoringModeKind: 'SELECTED' as const,
      creatureTypeIds: [OGRE.creatureTypeId]
    }
    expect(await gazesAt(giants, OGRE)).toMatchObject(FRIGHTENED_TOO)
    expect(await gazesAt(giants, BOAR)).toMatchObject(DAMAGE_ONLY)
  })

  it('frightens only a creature of the size it names', async () => {
    const large = {
      predicateCode: 'CREATURE_SIZE' as const,
      authoringModeKind: 'SELECTED' as const,
      sizes: ['LARGE']
    }
    expect(await gazesAt(large, OGRE)).toMatchObject(FRIGHTENED_TOO)
    expect(await gazesAt(large, BOAR)).toMatchObject(DAMAGE_ONLY)
  })

  it('frightens only a creature already below its hit point maximum', async () => {
    const wounded = { predicateCode: 'TARGET_BELOW_MAXIMUM_HIT_POINTS' as const }
    expect(await gazesAt(wounded, OGRE, FAILED, OGRE.hitPoints - 1)).toMatchObject(FRIGHTENED_TOO)
    expect(await gazesAt(wounded, OGRE)).toMatchObject(DAMAGE_ONLY)
  })

  it('leaves nothing on a creature that fails a save whose only result names another', async () => {
    const large = {
      predicateCode: 'CREATURE_SIZE' as const,
      authoringModeKind: 'SELECTED' as const,
      sizes: ['LARGE']
    }
    const gazeAt = (creature: typeof OGRE) =>
      wolfActs(
        selectiveGaze(large, false),
        DREAD_GAZE_LABEL,
        FAILED,
        srdCreatureActor({ id: TARGET_ID, creature })
      )
    expect(await gazeAt(OGRE)).toMatchObject({ applied: [FRIGHTENED], effects: [A_MINUTE_HELD] })
    expect(await gazeAt(BOAR)).toMatchObject({ applied: [], effects: [] })
  })

  const POISONED_ONLY = {
    predicateCode: 'CREATURE_CONDITION' as const,
    authoringModeKind: 'SELECTED' as const,
    conditionIds: [POISONED]
  }

  it('frightens a bitten creature only if it already holds the condition', async () => {
    expect(await bitesAt(POISONED_ONLY, [POISONED])).toMatchObject(FRIGHTENED_TOO)
    expect(await bitesAt(POISONED_ONLY, [])).toMatchObject(DAMAGE_ONLY)
    expect(await bitesAt(POISONED_ONLY, [FRIGHTENED])).toMatchObject({ applied: ['DAMAGE'] })
  })

  it('frightens a creature that fails its save only if it already holds the condition', async () => {
    const gazeAt = (conditionIds: readonly string[]) =>
      wolfActs(
        selectiveGaze(POISONED_ONLY),
        DREAD_GAZE_LABEL,
        FAILED,
        srdCreatureActor({ id: TARGET_ID, creature: OGRE, conditionIds })
      )
    expect(await gazeAt([POISONED])).toMatchObject(FRIGHTENED_TOO)
    expect(await gazeAt([])).toMatchObject(DAMAGE_ONLY)
  })

  it('leaves nothing on a successful save, whatever the creature', async () => {
    const wounded = { predicateCode: 'TARGET_BELOW_MAXIMUM_HIT_POINTS' as const }
    expect(await gazesAt(wounded, OGRE, SAVED, OGRE.hitPoints - 1)).toMatchObject({
      applied: [],
      effects: []
    })
  })
})

describe('a Character’s hit or failed save whose results end at different times (RULES-6.1)', () => {
  it('compiles each lasting result block of a hit as its own plan, made on the hit', () => {
    const { executionPlan, plans } = compileMace([
      FRIGHTENED_FOR_A_MINUTE,
      NO_REACTIONS_UNTIL_ITS_TURN
    ])
    expect(executionPlan.outcomes.map(({ pathCode }) => pathCode)).toEqual(['ON_CRIT', 'ON_HIT'])
    expect(plans).toHaveLength(2)
    expect(plans).toMatchObject([
      {
        recurrenceStage: 'END_OF_TURN',
        initialRemaining: 10,
        conditionContributions: [{ conditionId: FRIGHTENED }],
        resultGate: { paths: ['ON_HIT', 'ON_CRIT'] }
      },
      {
        recurrenceStage: 'START_OF_TURN',
        initialRemaining: 1,
        modifierGrantContribution: {},
        resultGate: { paths: ['ON_HIT', 'ON_CRIT'] }
      }
    ])
    expect(plans[0]?.modifierGrantContribution).toBeUndefined()
    expect(plans[1]?.conditionContributions ?? []).toEqual([])
  })

  it('makes a critical hit’s own lasting result only on a critical hit', () => {
    const { plans } = compileMace([
      NO_REACTIONS_UNTIL_ITS_TURN,
      { ...NO_REACTIONS_UNTIL_ITS_TURN, pathCode: 'ON_CRIT' }
    ])
    expect(plans.map(({ resultGate }) => resultGate)).toEqual([
      { paths: ['ON_HIT', 'ON_CRIT'] },
      { paths: ['ON_CRIT'] }
    ])
  })

  it('compiles each lasting result block of a failed save as its own plan', () => {
    const { plans } = compileGaze([FRIGHTENED_FOR_A_MINUTE, NO_REACTIONS_UNTIL_ITS_TURN])
    expect(plans).toHaveLength(2)
    expect(plans).toMatchObject([
      {
        initialRemaining: 10,
        conditionContributions: [{ conditionId: FRIGHTENED }],
        resultGate: { paths: ['ON_SAVE_FAIL'] }
      },
      {
        initialRemaining: 1,
        modifierGrantContribution: {},
        resultGate: { paths: ['ON_SAVE_FAIL'] }
      }
    ])
  })

  it('holds a condition and a grant of one block in one plan counted on the turns the block names', () => {
    for (const compile of [compileMace, compileGaze]) {
      expect(compile([SHAKEN_UNTIL_ITS_TURN]).plans).toMatchObject([
        {
          recurrenceStage: 'START_OF_TURN',
          tickAnchor: 'HOLDER',
          initialRemaining: 1,
          conditionContributions: [{ conditionId: FRIGHTENED }],
          modifierGrantContribution: { countedByTurnEffects: true }
        }
      ])
      expect(compile([SHAKEN_UNTIL_THE_WOLFS_TURN_ENDS]).plans).toMatchObject([
        {
          recurrenceStage: 'END_OF_TURN',
          tickAnchor: 'SOURCE',
          initialRemaining: 1,
          conditionContributions: [{ conditionId: FRIGHTENED }],
          modifierGrantContribution: { countedByTurnEffects: false }
        }
      ])
    }
  })
})

describe('the lasting effects one outcome may leave (RULES-6.1)', () => {
  /** Lasting result blocks that each end on their own: the nth lasts n rounds. */
  const lastingBlocks = (count: number, pathCode?: DreadStrikeBlock['pathCode']) =>
    Array.from({ length: count }, (_, index): DreadStrikeBlock => ({
      ...NO_REACTIONS_UNTIL_ITS_TURN,
      duration: { durationKind: 'ROUND', amount: index + 1 },
      ...(pathCode && { pathCode })
    }))

  /** The Dread Mace's attack compiled as the product compiles a Character's action. */
  function compileMaceAction(blocks: readonly DreadStrikeBlock[]) {
    const [effect] = dreadMace(blocks).effects ?? []
    if (!effect) throw new Error('The Dread Mace has no effect.')
    return compileCastChoicePlans(adapter, {
      ...characterActionDescriptor(compileEffect({ ...effect, id: ACTION_EFFECT_ID })),
      conditionDefinitionIds: SRD_CONDITION_TYPES.map(({ id }) => id).sort()
    })
  }

  it('compiles as many lasting result blocks of a hit as an outcome may hold', () => {
    const { activeEffectPlans } = compileMaceAction(lastingBlocks(MAX_ACTION_LASTING_EFFECTS))
    expect(activeEffectPlans.map(({ initialRemaining }) => initialRemaining)).toEqual([1, 2, 3, 4])
  })

  it('refuses one more, with the reason', () => {
    expect(() => compileMaceAction(lastingBlocks(MAX_ACTION_LASTING_EFFECTS + 1))).toThrow(
      new CharacterRuleActionUnsupportedCompilationError(
        'One outcome leaves at most 4 lasting effects.'
      )
    )
  })

  it('counts each outcome on its own: a hit and a miss never leave their results together', () => {
    const { activeEffectPlans } = compileMaceAction([
      ...lastingBlocks(MAX_ACTION_LASTING_EFFECTS),
      ...lastingBlocks(MAX_ACTION_LASTING_EFFECTS, 'ON_MISS')
    ])
    expect(activeEffectPlans).toHaveLength(2 * MAX_ACTION_LASTING_EFFECTS)
  })

  it('counts a critical hit’s own results with the hit’s, which it also leaves', () => {
    expect(() =>
      compileMaceAction([
        ...lastingBlocks(MAX_ACTION_LASTING_EFFECTS),
        ...lastingBlocks(1, 'ON_CRIT')
      ])
    ).toThrow('One outcome leaves at most 4 lasting effects.')
  })

  it('leaves a creature’s hit that many effects, each with its own end, and refuses one more', async () => {
    const result = await biteLeaves(lastingBlocks(MAX_ACTION_LASTING_EFFECTS), HIT)
    expect(
      result.effects
        .map(({ ticks }) => (ticks.kind === 'TICKS' ? ticks.initialRemaining : null))
        .sort()
    ).toEqual([1, 2, 3, 4])
    await expect(biteLeaves(lastingBlocks(MAX_ACTION_LASTING_EFFECTS + 1), HIT)).rejects.toThrow(
      'One outcome leaves at most 4 lasting effects.'
    )
  })

  // One block is one effect, whatever it holds, so the limit counts blocks, not what they leave.
  it('holds every condition and grant of one block in one effect', async () => {
    const result = await biteLeaves(
      [
        {
          ...FRIGHTENED_FOR_A_MINUTE,
          conditions: ['Frightened', 'Poisoned', 'Blinded', 'Deafened'],
          grants: ['NO_REACTIONS', 'ATTACKED_WITH_ADVANTAGE']
        }
      ],
      HIT
    )
    expect(result.effects).toHaveLength(1)
    // Its grants are one contribution, and each condition one more.
    expect(result.effects[0]?.contributions).toHaveLength(5)
  })
})
