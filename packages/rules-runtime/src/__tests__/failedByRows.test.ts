import { describe, expect, it } from 'vitest'
import type {
  EffectPathAuthored,
  PathFailedByTierRowAuthored
} from '@artificer-toolkit/shared/authored'
import { DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY } from '@artificer-toolkit/schema/systems/dnd5e/schemaExtension'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { prepareNativeActionEffectsPlan } from '../encounterActionEffects.js'
import { resolveEncounterActionPhaseExecution } from '../encounterActionPhaseExecution.js'
import {
  buildCompiledActionCompilerSource,
  compileCastChoicePlans
} from '../encounterActionEntryPointCompiler.js'
import { readEncounterActorConditionState } from '../encounterCharacterMechanicsBatch.js'
import { discoverUncompiledEncounterFeatureActions } from '../encounterFeatureActionCapabilityDiscovery.js'
import { resultTiersOf, saveFailureMargin, selectResultTier } from '../resultTiers.js'
import { DND5E_SAVE_DC_FACT_KEY } from '../systems/dnd5e/effectActionContracts.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import { SRD, srdByLabel } from '../testing/dnd5eSrdCharacter.js'
import {
  creatureFeature,
  srdCondition,
  srdCreatureActor,
  testUuid
} from '../testing/dnd5eSrdEncounter.js'
import {
  prepareCreatureAction,
  settleCreatureAction,
  srdAbilityId,
  srdDamageTypeId,
  type CreatureFeature
} from './encounterCreatureAction.js'

/**
 * RULES-9.5: a failed saving throw's result is picked by how much the save failed by. Exactly one row
 * applies, the highest the save reached, and a row restates what it shares with the one below it.
 */

const FRIGHTENED = srdCondition('Frightened')
const PARALYZED = srdCondition('Paralyzed')
const PETRIFIED = srdCondition('Petrified')
const PRONE = srdCondition('Prone')
const RESTRAINED = srdCondition('Restrained')
const STUNNED = srdCondition('Stunned')
const DC = 13
const FEATURE_ID = testUuid(0x9500)

type Path = EffectPathAuthored
type Outcomes = PathFailedByTierRowAuthored['resultBlocks'][number]['outcomes']

const OGRE = srdByLabel(SRD.creatures, 'Ogre')
const ogre = (conditionIds: readonly string[] = []) => ({
  ...srdCreatureActor({ id: testUuid(0x9501), creature: OGRE }),
  conditions: [...conditionIds]
})
// An Ogre's Wisdom (7) and Dexterity (8) modifiers; it is proficient in no save.
const MODIFIER = { WISDOM: -2, DEXTERITY: -1, CONSTITUTION: 3 } as const
type SaveAbility = keyof typeof MODIFIER
/** The zero-based d20 face that fails a save of `dc` by exactly `margin`. */
const failingBy = (margin: number, ability: SaveAbility, dc = DC) =>
  dc - margin - MODIFIER[ability] - 1

const condition = (id: number, conditionId: string): Outcomes[number] => ({
  id: testUuid(id),
  effectKind: 'CONDITION',
  conditionId
})
const damage = (id: number, diceConfig: string, half = false): Outcomes[number] => ({
  id: testUuid(id),
  effectKind: 'DAMAGE',
  damageTypeId: srdDamageTypeId('COLD'),
  valueKind: 'DICE',
  scalingKind: 'NONE',
  diceConfig,
  ...(half ? { amountKind: 'HALF' as const } : {})
})
/** A row whose one result block holds `outcomes`; the base row is the one at 1. */
const row = (id: number, failedBy: number, outcomes: Outcomes): PathFailedByTierRowAuthored => ({
  id: testUuid(id),
  order: failedBy,
  failedBy,
  resultBlocks: [
    {
      id: testUuid(id + 1),
      order: 1,
      resultKind: outcomes.length > 1 ? 'SEQUENCE' : 'SINGLE',
      outcomes
    }
  ]
})
const failedPath = (results: PathFailedByTierRowAuthored[]): Path => ({
  id: testUuid(0x9510),
  order: 1,
  pathCode: 'ON_SAVE_FAIL',
  groupType: 'SEQUENTIAL',
  originKind: 'SOURCE',
  selectionKind: 'FAILED_BY_TIERS',
  results
})
const savedPath = (outcomes: Outcomes): Path => ({
  id: testUuid(0x9511),
  order: 2,
  pathCode: 'ON_SAVE_SUCCESS',
  groupType: 'SINGLE',
  originKind: 'SOURCE',
  selectionKind: 'FIXED',
  results: [{ id: testUuid(0x9512), order: 1, resultKind: 'SINGLE', outcomes }]
})

/** A homebrew Creature's action that makes one creature save. */
function savingFeature(paths: Path[], ability: SaveAbility, baseDc = DC): CreatureFeature {
  return {
    id: FEATURE_ID,
    label: 'Grave Chill',
    description: 'Homebrew.',
    order: 1,
    effects: [
      {
        id: testUuid(0x9502),
        order: 1,
        invocation: {
          kind: 'ACTION',
          triggerCode: 'SAVING_THROW',
          activation: { code: 'ACTION', amount: 1 },
          savingThrow: {
            id: testUuid(0x9503),
            dcMethod: 'FIXED_DC',
            abilityDefinitionId: srdAbilityId(ability),
            baseDc
          },
          range: { id: testUuid(0x9504), rangeKind: 'UNLIMITED' },
          targeting: { selectionKind: 'SINGLE_TARGET', dispositionKind: 'ANY' }
        },
        paths
      }
    ]
  }
}

function actorWith(feature: CreatureFeature) {
  const wolf = srdByLabel(SRD.creatures, 'Wolf')
  return srdCreatureActor({ id: testUuid(0x9505), creature: { ...wolf, features: [feature] } })
}

/** Resolves the feature's save with the given zero-based dice, as the room settles it. */
async function settle(
  feature: CreatureFeature,
  rolls: readonly number[],
  targetConditionIds: readonly string[] = []
) {
  const prepared = await prepareCreatureAction({
    actor: actorWith(feature),
    target: ogre(targetConditionIds),
    featureId: feature.id,
    overridable: true
  })
  const { execution, mechanics } = await settleCreatureAction({ prepared, rolls })
  const target = mechanics.targetPlan.updatedActor
  if (target.kind === 'CHARACTER') throw new Error('Expected the Ogre target.')
  return {
    d20: execution.d20,
    kinds: execution.applications.map(({ kind }) => kind),
    lost: OGRE.hitPoints - target.currentHitPoints,
    conditionIds: [...readEncounterActorConditionState(target.conditions).ids]
      .filter((id) => !targetConditionIds.includes(id))
      .sort(),
    rulings: execution.execution.evidence.trace.filter(
      ({ operation }) => operation.key === DND5E_MANUAL_ADJUDICATION_PROPOSAL_OPERATION_KEY
    ).length,
    effects: prepareNativeActionEffectsPlan({
      prepared,
      execution,
      occurrenceId: testUuid(0x9506),
      commandId: testUuid(0x9507),
      activeEffectsByActorId: new Map()
    })
  }
}

function capabilityOf(feature: CreatureFeature) {
  const discovered = discoverUncompiledEncounterFeatureActions({
    spells: new Map(),
    actor: actorWith(feature),
    conditionDefinitionIds: srdSystemRecord.conditionTypes.map(({ id }) => id),
    abilityDefinitions: (srdSystemRecord.abilities ?? []).map(({ id, code }) => ({ id, code }))
  })
  const [capability] = discovered.available
  if (!capability) throw new Error(JSON.stringify(discovered.unavailable))
  return capability
}
const compile = (feature: CreatureFeature) =>
  compileCastChoicePlans(dnd5eCharacterRuleActionSystemAdapter, capabilityOf(feature))

describe('the row a failed save picks', () => {
  const tiers = resultTiersOf([
    { failedByTier: { failedBy: 10 } },
    { failedByTier: { failedBy: 1 } },
    {},
    { failedByTier: { failedBy: 5 } },
    { failedByTier: { failedBy: 5 } }
  ])

  it('lists each margin once, lowest first', () => {
    expect(tiers).toEqual({ failedByTiers: [1, 5, 10] })
  })

  it.each([
    [1, 1],
    [4, 1],
    [5, 5],
    [9, 5],
    [10, 10],
    [25, 10]
  ])('a save failed by %i picks the row at %i, and no other', (saveFailedBy, failedBy) => {
    expect(selectResultTier(tiers, { saveFailedBy })).toEqual({ failedByTier: { failedBy } })
  })

  it('picks nothing below the lowest row, and refuses a save whose total is unknown', () => {
    expect(selectResultTier({ failedByTiers: [5] }, { saveFailedBy: 4 })).toBeNull()
    expect(() => selectResultTier(tiers, { currentHitPoints: 3 })).toThrow(/total/)
  })

  it('reads an automatic failure as the least failure, since no total fell short', () => {
    expect(saveFailureMargin({ dc: 15, total: 5, automatic: false })).toBe(10)
    expect(saveFailureMargin({ dc: 15, total: 5, automatic: true })).toBe(1)
  })
})

describe('a homebrew save that does more the more it fails by (RULES-9.5)', () => {
  const chill = savingFeature(
    [
      failedPath([
        row(0x9520, 1, [damage(0x9522, '2d6')]),
        row(0x9530, 5, [damage(0x9532, '4d6'), condition(0x9533, PRONE)]),
        row(0x9540, 10, [condition(0x9542, STUNNED)])
      ]),
      savedPath([damage(0x9513, '2d6', true)])
    ],
    'DEXTERITY'
  )

  it.each([
    { margin: 1, dice: [2, 3], lost: 7, conditionIds: [] },
    { margin: 4, dice: [2, 3], lost: 7, conditionIds: [] },
    { margin: 5, dice: [2, 3, 0, 1], lost: 10, conditionIds: [PRONE] },
    { margin: 9, dice: [2, 3, 0, 1], lost: 10, conditionIds: [PRONE] },
    { margin: 10, dice: [], lost: 0, conditionIds: [STUNNED] }
  ])(
    'failed by $margin: only the row it reached applies, with its own dice',
    async ({ margin, dice, lost, conditionIds }) => {
      const result = await settle(chill, [failingBy(margin, 'DEXTERITY'), ...dice])
      expect(result.d20).toMatchObject({ resultPath: 'ON_SAVE_FAIL' })
      expect(result).toMatchObject({ lost, conditionIds })
    }
  )

  it('deals half of its own damage on a success, whatever the rows deal', async () => {
    const saved = await settle(chill, [19, 2, 3])
    expect(saved.d20).toMatchObject({ resultPath: 'ON_SAVE_SUCCESS' })
    expect(saved).toMatchObject({ lost: 3, conditionIds: [] })
  })

  it('treats a natural 1 as its total says: a save has no critical failure', async () => {
    // A 1 on the die totals 0 against DC 1, a failure by 1.
    const gentle = savingFeature(chill.effects?.[0]?.paths as Path[], 'DEXTERITY', 1)
    expect(await settle(gentle, [0, 2, 3])).toMatchObject({ lost: 7, conditionIds: [] })
  })

  it('gives a creature that fails automatically the row of the least failure', async () => {
    // Stunned creatures automatically fail Strength and Dexterity saves; the die would fail by 13.
    const automatic = await settle(chill, [failingBy(13, 'DEXTERITY'), 2, 3], [STUNNED])
    expect(automatic.d20).toMatchObject({
      resultPath: 'ON_SAVE_FAIL',
      autoFailConditionIds: [STUNNED]
    })
    expect(automatic).toMatchObject({ lost: 7, conditionIds: [] })
  })

  it('applies no row to a failed save that another rule turned into a success', () => {
    const capability = capabilityOf(chill)
    const { executionPlan } = compile(chill)
    if (executionPlan.kind !== 'TEST_OUTCOME') throw new Error('Expected a save and its outcome.')
    const phase = (effectivePath?: string) =>
      resolveEncounterActionPhaseExecution({
        plan: { ...executionPlan, compilerSource: buildCompiledActionCompilerSource(capability) },
        phase: 'TEST',
        execution: {
          status: 'COMPLETED',
          outputs: { resultPath: 'ON_SAVE_FAIL', total: 3 }
        } as unknown as Parameters<typeof resolveEncounterActionPhaseExecution>[0]['execution'],
        adapter: dnd5eCharacterRuleActionSystemAdapter,
        facts: { [DND5E_SAVE_DC_FACT_KEY]: DC },
        testRollMode: 'NORMAL',
        ...(effectivePath ? { effectivePath } : {})
      })
    const nodesOf = (resolution: ReturnType<typeof phase>) =>
      resolution.kind === 'OUTCOME'
        ? resolution.outcome.published.definition.sourceEntryBindings?.map(
            ({ sourceEntryId }) => sourceEntryId
          )
        : null
    expect(nodesOf(phase())).toEqual([testUuid(0x9542)])
    expect(nodesOf(phase('ON_SAVE_SUCCESS'))).toEqual([testUuid(0x9513)])
  })

  it('compiles the margins of every row, and each lasting effect under its own', () => {
    const lasting = savingFeature(
      [
        failedPath(
          [
            row(0x9520, 1, [condition(0x9522, FRIGHTENED)]),
            row(0x9530, 5, [condition(0x9532, FRIGHTENED), condition(0x9533, PARALYZED)]),
            row(0x9540, 10, [damage(0x9542, '1d6')])
          ].map((entry, index) =>
            index === 2
              ? entry
              : {
                  ...entry,
                  resultBlocks: entry.resultBlocks.map((block) => ({
                    ...block,
                    duration: {
                      id: testUuid(0x9550 + index),
                      durationKind: 'ROUND' as const,
                      amount: index + 1
                    }
                  }))
                }
          )
        )
      ],
      'WISDOM'
    )
    const { resultTiers, activeEffectPlans } = compile(lasting)
    expect(resultTiers).toEqual({ failedByTiers: [1, 5, 10] })
    expect(
      activeEffectPlans.map(({ failedByTier, initialRemaining, conditionContributions }) => [
        failedByTier?.failedBy,
        initialRemaining,
        conditionContributions?.length
      ])
    ).toEqual([
      [1, 1, 1],
      [5, 2, 2]
    ])
  })

  it('refuses an action that also tiers on hit points', () => {
    const both = savingFeature(
      [
        failedPath([row(0x9520, 1, [damage(0x9522, '2d6')])]),
        {
          ...savedPath([]),
          selectionKind: 'HIT_POINT_TIERS',
          results: [
            {
              id: testUuid(0x9560),
              order: 1,
              atMost: 20,
              resultBlocks: [
                {
                  id: testUuid(0x9561),
                  order: 1,
                  resultKind: 'SINGLE',
                  outcomes: [damage(0x9562, '1d6')]
                }
              ]
            }
          ]
        } as Path
      ],
      'DEXTERITY'
    )
    expect(() => compile(both)).toThrow(/both hit points and the margin/)
  })
})

describe('the SRD failed-by-5 saves', () => {
  it('the Ghost’s Visage ages only a creature that fails by 5 or more, and every failure repeats the save', async () => {
    const ghost = srdByLabel(SRD.creatures, 'Ghost')
    const visage = creatureFeature(ghost, 'Horrifying Visage')
    const near = await settle(visage, [failingBy(4, 'WISDOM')])
    expect(near).toMatchObject({ conditionIds: [FRIGHTENED], rulings: 0 })
    const far = await settle(visage, [failingBy(5, 'WISDOM')])
    expect(far).toMatchObject({ conditionIds: [FRIGHTENED], rulings: 1 })
    const rows = (visage.effects?.[0]?.paths ?? []).flatMap((path) =>
      path.selectionKind === 'FAILED_BY_TIERS' ? path.results : []
    )
    for (const [index, { effects }] of [near, far].entries()) {
      expect(effects.recurringEffect?.definition).toMatchObject({
        frozenGraphNodeId: 'repeat-save-test',
        compiledEntryId: rows[index]?.resultBlocks[0]?.id,
        recurrence: { expiration: { initialRemaining: 10 } }
      })
      expect(effects.riderEffects.filter(Boolean)).toEqual([])
    }
    const saved = await settle(visage, [19])
    expect(saved).toMatchObject({ conditionIds: [], rulings: 0 })
    expect(saved.effects.riderEffects[0]?.definition.stateContributions).toMatchObject([
      { kind: 'SOURCE_IMMUNITY', immuneToId: visage.effects?.[0]?.id }
    ])
  })

  it('the Medusa’s gaze petrifies at once from 5, and otherwise restrains until a second save', async () => {
    const medusa = srdByLabel(SRD.creatures, 'Medusa')
    const paths = creatureFeature(medusa, 'Petrifying Gaze').effects?.[0]?.paths ?? []
    // The room starts no passive gaze, so its results are proved as an action that makes the same save.
    const gaze = savingFeature(paths as Path[], 'CONSTITUTION', 14)
    const near = await settle(gaze, [failingBy(4, 'CONSTITUTION', 14)])
    expect(near).toMatchObject({ conditionIds: [RESTRAINED], rulings: 0 })
    expect(near.effects.recurringEffect?.definition).toMatchObject({
      frozenGraphNodeId: 'repeat-save-test'
    })
    const far = await settle(gaze, [failingBy(5, 'CONSTITUTION', 14)])
    expect(far).toMatchObject({ conditionIds: [PETRIFIED], rulings: 0 })
    expect(far.effects.recurringEffect).toBeNull()
    const saved = await settle(gaze, [19])
    expect(saved).toMatchObject({ conditionIds: [], rulings: 0 })
    expect(saved.effects.recurringEffect).toBeNull()
  })
})
