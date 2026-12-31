import { spellEffectsAsCast } from '@artificer-toolkit/shared/compilers'
import { powerWordStun } from '@artificer-toolkit/source-data/srd/spells/power-word-stun.js'
import {
  SRD_ABILITIES,
  SRD_CONDITION_TYPES
} from '@artificer-toolkit/source-data/srd/vocabulary.js'
import type { SpellAuthored } from '@artificer-toolkit/shared'

import { executeNativeActionGraphs } from '../encounterActionExecution.js'
import { prepareEncounterActionEffectPlans } from '../encounterActionEffectPlans.js'
import { createPlatformRulesRuntime } from '../platformRulesRuntime.js'
import { dnd5eCharacterRuleActionSystemAdapter } from '../systems/dnd5e/effectActionCompiler.js'
import { testUuid } from './dnd5eSrdEncounter.js'
import { compiledTestSpellCast } from './plannedTimedCondition.js'
import { solePlan } from './solePlan.js'

const SOURCE_ID = testUuid(0xe301)
export const TARGET_ID = testUuid(0xe302)
export const CONSTITUTION = SRD_ABILITIES.find(({ code }) => code === 'CONSTITUTION')!.id
const SAVE_DC = 14

export const PETRIFIED = SRD_CONDITION_TYPES.find(({ code }) => code === 'PETRIFIED')!.id

export type RepeatSaveAttempts = {
  successesToEnd: number
  failuresToResolve: number
  consecutive: boolean
}

/**
 * How a failed tally escalates to the petrified condition. `ENDS` has no duration of its own and
 * leaves the petrified condition in place of the held one (Prismatic Spray's sixth colour). `HELD`
 * keeps the spell's minute, adds the petrified condition while it lasts, and leaves it when that
 * minute runs its full course (Flesh to Stone).
 */
export type RepeatSaveEscalation = 'ENDS' | 'HELD'

const petrifiedOutcomes = (endCurrent: boolean) => ({
  kind: 'OUTCOMES' as const,
  endCurrent,
  resultKind: 'SINGLE' as const,
  outcomes: [{ id: testUuid(0xe308), effectKind: 'CONDITION' as const, conditionId: PETRIFIED }]
})

/** A Power Word Stun whose repeated save counts to thresholds, escalating as `escalation` says. */
function thresholdSpell(
  attempts: RepeatSaveAttempts,
  escalation: RepeatSaveEscalation | undefined
): SpellAuthored {
  const [effect] = spellEffectsAsCast(powerWordStun)
  const [path] = effect!.paths
  if (!path || path.selectionKind !== 'FIXED') throw new Error('Expected a result-block path.')
  const block = path.results[0]
  if (block.resultKind !== 'SEQUENCE') throw new Error('Expected a sequence result block.')
  return {
    ...powerWordStun,
    effects: [
      {
        ...effect!,
        paths: [
          {
            ...path,
            results: [
              {
                ...block,
                ...(escalation === 'ENDS' && { duration: undefined }),
                outcomes: block.outcomes.map((outcome) =>
                  outcome.effectKind === 'FOLLOW_UP_SAVE'
                    ? {
                        ...outcome,
                        attempts: { kind: 'THRESHOLDS' as const, ...attempts },
                        ...(escalation === 'ENDS' && { onFailure: petrifiedOutcomes(true) }),
                        ...(escalation === 'HELD' && {
                          onFailure: petrifiedOutcomes(false),
                          onDurationComplete: petrifiedOutcomes(true)
                        })
                      }
                    : outcome
                )
              }
            ]
          }
        ]
      }
    ]
  }
}

function compiled(attempts: RepeatSaveAttempts, escalation: RepeatSaveEscalation | undefined) {
  const spell = thresholdSpell(attempts, escalation)
  const { entry } = compiledTestSpellCast({
    spell,
    cast: {
      sequence: 0,
      candidateId: `CLASS:class-${spell.id}:${spell.id}:level:8`,
      spellId: spell.id,
      source: { spellId: spell.id, sourceKind: 'CLASS', sourceInstanceId: `class-${spell.id}` },
      spellLevel: 8,
      castMode: 'SPELL_SLOT',
      castLevel: 8,
      baseEntry: true,
      resourceOwnerKey: null,
      slotPoolCode: null
    },
    decision: { status: 'AVAILABLE', reasonCode: 'SPELL_SLOT_REMAINING', slotKey: 'STANDARD:8' }
  })
  return entry.compilation
}

/** The active-effect definition a cast of the threshold spell plans for `targetActorId`. */
export async function plannedThresholdDefinition(
  attempts: RepeatSaveAttempts,
  {
    targetActorId = TARGET_ID,
    escalation
  }: { targetActorId?: string; escalation?: RepeatSaveEscalation } = {}
) {
  const { executionPlan, activeEffectPlans } = compiled(attempts, escalation)
  const activeEffectPlan = solePlan(activeEffectPlans)
  if (executionPlan.kind !== 'SINGLE_GRAPH') throw new Error('Expected one graph.')
  const result = await executeNativeActionGraphs({
    runtime: createPlatformRulesRuntime({
      definitions: {
        async requireCurrent() {
          throw new Error('Definitions are not used by sealed graphs.')
        }
      }
    }),
    adapter: dnd5eCharacterRuleActionSystemAdapter,
    plan: executionPlan,
    occurrenceId: testUuid(0xe303),
    binding: {
      actionMechanic: {
        attackBonus: null,
        attackKind: null,
        attackDomain: null,
        attackAbility: null,
        attackRollMode: 'NORMAL',
        save: { abilityDefinitionId: CONSTITUTION, dc: SAVE_DC },
        outcomes: []
      },
      sourceDerivedFacts: {},
      targetActorId,
      targetDerivedFacts: { statBlock: { armorClass: 12 }, savingThrowDefinitions: [] },
      targetConditionIds: [],
      currentHitPoints: 100,
      temporaryHitPoints: 0,
      maximumHitPoints: 100,
      targetScalarValues: {},
      defenses: []
    },
    afterTest: async () => undefined
  })
  const planned = prepareEncounterActionEffectPlans({
    encounterId: testUuid(0xe304),
    occurrenceId: testUuid(0xe303),
    commandId: testUuid(0xe305),
    sourceActorId: SOURCE_ID,
    sourceLabel: powerWordStun.label,
    sourceHidden: false,
    currentActorId: null,
    target: {
      actorId: targetActorId,
      conditionIds: [],
      effectiveSize: 'MEDIUM',
      lifetimeScope: 'ENCOUNTER',
      activeEffects: []
    },
    activeEffectsByActorId: new Map(),
    activeEffectPlan,
    published: result.published,
    execution: result.execution,
    d20: result.d20,
    applications: result.applications
  })
  if (!planned.recurringEffect) throw new Error('The cast planned no repeating effect.')
  return planned.recurringEffect.definition
}
